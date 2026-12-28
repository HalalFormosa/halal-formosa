import { describe, it, expect, vi, beforeEach } from 'vitest'

// --- supabase mock shared by the helper module and the activity log flow --------------------------
const getSession = vi.fn()
const insert = vi.fn()
// user_profiles row returned by loadUserProfile's select (a member whose profile is complete)
const profileRow = vi.fn()
vi.mock('@/plugins/supabaseClient', () => ({
    supabase: {
        auth: { getSession: () => getSession() },
        from: () => ({
            insert: (row: unknown) => insert(row),
            select: () => ({ eq: () => ({ maybeSingle: async () => profileRow() }) }),
        }),
    },
}))
vi.mock('@/services/PrivateProfileService', () => ({
    getMyPrivateProfile: async () => null,
}))
vi.mock('@/services/SessionService', () => ({
    default: { getSessionId: () => 'session-1', getInstallId: () => 'install-1' },
}))
const fetchProgress = vi.fn()
vi.mock('@/composables/useDailyMissions', () => ({
    useDailyMissions: () => ({ fetchProgress }),
}))

import {
    authSetupFor,
    guestBlockedFromRoute,
    isMemberSession,
    needsProfileSetup,
    profileLoadOnMemberSignIn,
    pushExternalId,
    redirectToLoginOnSignOut,
    revenueCatAppUserId,
    shouldFetchGuestScanStatus, guestScanUsedUp
} from '@/utils/guestAwareness'
import { ActivityLogService } from '@/services/ActivityLogService'

const member = { id: 'u1', is_anonymous: false }
const guest = { id: 'g1', is_anonymous: true }

beforeEach(() => {
    getSession.mockReset()
    insert.mockReset()
    insert.mockResolvedValue({ error: null })
    fetchProgress.mockReset()
})

describe('profile setup redirect', () => {
    const incomplete = { profileLoaded: true, profileComplete: false, profileSkipped: false }

    it('a guest is not sent to profile setup', () => {
        expect(needsProfileSetup({ user: guest, ...incomplete })).toBe(false)
    })

    it('a guest session counts as loaded, with no member in currentUser', async () => {
        const profile = await import('@/composables/userProfile')
        profile.profileLoaded.value = false
        profile.applyGuestProfileState(guest)
        expect(profile.profileLoaded.value).toBe(true)
        expect(profile.currentUser.value).toBeNull()
        expect(profile.guestUser.value).toEqual(guest)
        expect(needsProfileSetup({
            user: profile.currentUser.value,
            profileLoaded: profile.profileLoaded.value,
            profileComplete: profile.isProfileComplete.value,
            profileSkipped: profile.profileSkipped.value,
        })).toBe(false)
        profile.resetUserProfileState()
        expect(profile.guestUser.value).toBeNull()
    })

    it('resetting the profile state marks the profile as not loaded', async () => {
        const profile = await import('@/composables/userProfile')
        profile.profileLoaded.value = true
        profile.resetUserProfileState()
        expect(profile.profileLoaded.value).toBe(false)
    })

    it('guest session dropped, then Google sign-in: a complete member is not pushed to the wizard', async () => {
        const profile = await import('@/composables/userProfile')
        profileRow.mockReturnValue({
            data: { donor_type: 'Free', display_name: 'Aisha', consent_acknowledged: true, user_roles: null },
            error: null,
        })
        const wizard = () => needsProfileSetup({
            user: profile.currentUser.value,
            profileLoaded: profile.profileLoaded.value,
            profileComplete: profile.isProfileComplete.value,
            profileSkipped: profile.profileSkipped.value,
        })

        // a guest session is running
        profile.applyGuestProfileState(guest)
        expect(profile.profileLoaded.value).toBe(true)

        // the guest session is dropped (handleSignedOut): state is reset, the visitor is NOT sent to /login
        const dropped = profile.currentUser.value ?? profile.guestUser.value
        expect(redirectToLoginOnSignOut(dropped)).toBe(false)
        profile.resetUserProfileState()
        expect(profile.profileLoaded.value).toBe(false)

        // the visitor signs in with Google: SIGNED_IN arrives with no previous user
        const previousUser = profile.currentUser.value ?? profile.guestUser.value
        expect(previousUser).toBeNull()
        profile.currentUser.value = member
        expect(wizard()).toBe(false) // profile not loaded yet: nothing decides on empty fields
        expect(profileLoadOnMemberSignIn(previousUser, member)).toBe('load')

        // the sign-in path loads the profile, which ends loaded and complete: no wizard
        await profile.loadUserProfile(member.id)
        expect(profile.profileLoaded.value).toBe(true)
        expect(profile.isProfileComplete.value).toBe(true)
        expect(wizard()).toBe(false)
        profile.resetUserProfileState()
    })
})

describe('sign-in profile load and sign-out redirect', () => {
    it('a guest who upgrades reloads the profile; a visitor who signs in loads it', () => {
        expect(profileLoadOnMemberSignIn(guest, { id: 'g1', is_anonymous: false })).toBe('upgrade')
        expect(profileLoadOnMemberSignIn(null, member)).toBe('load')
        expect(profileLoadOnMemberSignIn(undefined, member)).toBe('load')
        expect(profileLoadOnMemberSignIn({ id: 'other', is_anonymous: false }, member)).toBe('load')
    })

    it('a repeated SIGNED_IN for the same member does not reload', () => {
        expect(profileLoadOnMemberSignIn(member, member)).toBe('none')
    })

    it('only a guest or a visitor asks guest_scan_status; a member (Free or Pro) never does', () => {
        expect(shouldFetchGuestScanStatus(guest)).toBe(true)
        expect(shouldFetchGuestScanStatus(null)).toBe(true)
        expect(shouldFetchGuestScanStatus(undefined)).toBe(true)
        expect(shouldFetchGuestScanStatus(member)).toBe(false)
    })

    it('a dropped guest is not sent to sign-in; a member or visitor still is', () => {
        expect(redirectToLoginOnSignOut(guest)).toBe(false)
        expect(redirectToLoginOnSignOut(member)).toBe(true)
        expect(redirectToLoginOnSignOut(null)).toBe(true)
    })
})

describe('profile setup redirect (members)', () => {
    const incomplete = { profileLoaded: true, profileComplete: false, profileSkipped: false }

    it('a normal user is unchanged', () => {
        expect(needsProfileSetup({ user: member, ...incomplete })).toBe(true)
        expect(needsProfileSetup({ user: member, ...incomplete, profileComplete: true })).toBe(false)
        expect(needsProfileSetup({ user: member, ...incomplete, profileSkipped: true })).toBe(false)
        // still waits for the profile to load before deciding
        expect(needsProfileSetup({ user: member, ...incomplete, profileLoaded: false })).toBe(false)
        expect(needsProfileSetup({ user: null, ...incomplete })).toBe(false)
    })
})

describe('RevenueCat identity', () => {
    it('a guest is not identified in RevenueCat', () => {
        expect(revenueCatAppUserId(guest)).toBeNull()
    })

    it('a normal user is unchanged', () => {
        expect(revenueCatAppUserId(member)).toBe('u1')
        expect(revenueCatAppUserId(null)).toBeNull()
    })
})

describe('push registration', () => {
    it('a guest does not register for push', () => {
        expect(pushExternalId(guest)).toBeNull()
    })

    it('a normal user is unchanged', () => {
        expect(pushExternalId(member)).toBe('u1')
        expect(pushExternalId(undefined)).toBeNull()
    })
})

describe('signed-in look (header, tabs, member-only buttons)', () => {
    it('a guest session looks like a visitor', () => {
        expect(isMemberSession({ user: guest })).toBe(false)
    })

    it('a normal user is unchanged', () => {
        expect(isMemberSession({ user: member })).toBe(true)
        expect(isMemberSession(null)).toBe(false)
    })
})

describe('auth state change', () => {
    it('a guest sign-in runs no member setup', () => {
        expect(authSetupFor('SIGNED_IN', null, guest)).toBe('guest')
    })

    it('a guest who upgrades is set up as a member (same id, no longer anonymous)', () => {
        const upgraded = { id: 'g1', is_anonymous: false }
        expect(authSetupFor('USER_UPDATED', guest, upgraded)).toBe('member')
        expect(authSetupFor('SIGNED_IN', guest, member)).toBe('member')
    })

    it('a normal user is unchanged', () => {
        expect(authSetupFor('SIGNED_IN', null, member)).toBe('member')
        expect(authSetupFor('USER_UPDATED', member, member)).toBe('none')
        expect(authSetupFor('TOKEN_REFRESHED', member, member)).toBe('none')
        expect(authSetupFor('SIGNED_IN', null, null)).toBe('none')
    })
})

describe('member-only routes', () => {
    it('a guest is sent to sign-in for member pages but keeps the scanner', () => {
        expect(guestBlockedFromRoute('/profile/edit', { requiresAuth: true }, guest)).toBe(true)
        expect(guestBlockedFromRoute('/scan', { requiresAuth: true, guestScan: true }, guest)).toBe(false)
        expect(guestBlockedFromRoute('/scan/auto', { requiresAuth: true }, guest)).toBe(false)
        expect(guestBlockedFromRoute('/home', {}, guest)).toBe(false)
    })

    it('a normal user is unchanged', () => {
        expect(guestBlockedFromRoute('/profile/edit', { requiresAuth: true }, member)).toBe(false)
        expect(guestBlockedFromRoute('/profile/edit', { requiresAuth: true }, null)).toBe(false)
    })
})

describe('activity log', () => {
    it("a guest's activity is logged as guest", async () => {
        getSession.mockResolvedValue({ data: { session: { user: guest } } })
        await ActivityLogService.log('scan_ingredients_success', { auto_status: 'Halal' })
        expect(insert).toHaveBeenCalledTimes(1)
        const row = insert.mock.calls[0][0]
        expect(row.user_id).toBe('g1')
        expect(row.activity_detail).toMatchObject({ auto_status: 'Halal', guest: true, install_id: 'install-1' })
        // missions award points: never for a guest
        expect(fetchProgress).not.toHaveBeenCalled()
    })

    it("a guest's batched activity is logged as guest", async () => {
        getSession.mockResolvedValue({ data: { session: { user: guest } } })
        await ActivityLogService.logMany('explore_place_impression', [{ id: 1 }, { id: 2 }])
        const rows = insert.mock.calls[0][0]
        expect(rows.every((r: any) => r.activity_detail.guest === true && r.user_id === 'g1')).toBe(true)
    })

    it('a normal user is unchanged', async () => {
        getSession.mockResolvedValue({ data: { session: { user: member } } })
        await ActivityLogService.log('scan_ingredients_success', { auto_status: 'Halal' })
        const row = insert.mock.calls[0][0]
        expect(row.user_id).toBe('u1')
        expect(row.activity_detail).toEqual({ auto_status: 'Halal' })
        expect(fetchProgress).toHaveBeenCalledTimes(1)
    })

    it('a visitor (no session) is unchanged', async () => {
        getSession.mockResolvedValue({ data: { session: null } })
        await ActivityLogService.log('app_open', {})
        const row = insert.mock.calls[0][0]
        expect(row.user_id).toBeNull()
        expect(row.activity_detail).toEqual({ install_id: 'install-1' })
    })
})

describe('guestScanUsedUp: is a guest out of free scans before taking a photo', () => {
  const used = { enabled: true, availableToday: false, perDay: 1 }
  const free = { enabled: true, availableToday: true, perDay: 1 }

  it('is true for a guest whose scan for today is used', () => {
    expect(guestScanUsedUp(true, used)).toBe(true)
  })

  it('is false while the guest still has a scan', () => {
    expect(guestScanUsedUp(true, free)).toBe(false)
  })

  it('never stops a member', () => {
    expect(guestScanUsedUp(false, used)).toBe(false)
  })

  it('lets the server decide when the status is unknown or guest scans are off', () => {
    expect(guestScanUsedUp(true, null)).toBe(false)
    expect(guestScanUsedUp(true, { enabled: false, availableToday: false, perDay: 1 })).toBe(false)
  })
})
