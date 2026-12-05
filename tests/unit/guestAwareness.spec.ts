import { describe, it, expect, vi, beforeEach } from 'vitest'

// --- supabase mock shared by the helper module and the activity log flow --------------------------
const getSession = vi.fn()
const insert = vi.fn()
vi.mock('@/plugins/supabaseClient', () => ({
    supabase: {
        auth: { getSession: () => getSession() },
        from: () => ({ insert: (row: unknown) => insert(row) }),
    },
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
    pushExternalId,
    revenueCatAppUserId,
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
