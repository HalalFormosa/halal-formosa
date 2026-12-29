import { isGuestUser } from '@/services/GuestScanService'

/**
 * A guest is a Supabase anonymous user (one free scan, no account). They have a real user id and
 * the `authenticated` role, so "is there a session" is not the same as "is this a member". Everything
 * that runs because someone signed in (profile setup, RevenueCat, push, points, member-only screens)
 * asks these helpers instead, so a guest is treated like a visitor and never hits a member-only call.
 */
type MaybeUser = { id?: string; is_anonymous?: boolean } | null | undefined

export function isMemberUser(user: MaybeUser): boolean {
    return !!user && !isGuestUser(user)
}

export function isMemberSession(session: { user?: MaybeUser } | null | undefined): boolean {
    return isMemberUser(session?.user)
}

/** The member's id, or null for a guest or a visitor. */
export function memberIdOf(user: MaybeUser): string | null {
    return isMemberUser(user) && user?.id ? user.id : null
}

/** Only members are identified in RevenueCat; a guest stays an anonymous RevenueCat customer. */
export const revenueCatAppUserId = memberIdOf

/** Only members are logged in to OneSignal (push targeting); a guest is never registered. */
export const pushExternalId = memberIdOf

/** The first-run profile wizard is for members whose loaded profile is still incomplete. */
export function needsProfileSetup(s: {
    user: MaybeUser
    profileLoaded: boolean
    profileComplete: boolean
    profileSkipped: boolean
}): boolean {
    return isMemberUser(s.user) && s.profileLoaded && !s.profileComplete && !s.profileSkipped
}

export type AuthSetup = 'member' | 'guest' | 'none'

/**
 * What an auth event asks for. A guest who links Google/email keeps the same id but stops being
 * anonymous (USER_UPDATED, or SIGNED_IN after an OAuth round trip): that is a member sign-in and
 * runs the full member setup. Signing in to another existing account is an ordinary SIGNED_IN.
 */
export function authSetupFor(event: string, previousUser: MaybeUser, user: MaybeUser): AuthSetup {
    if (!user) return 'none'
    if (event === 'SIGNED_IN') return isGuestUser(user) ? 'guest' : 'member'
    if (event === 'USER_UPDATED' && isGuestUser(previousUser) && !isGuestUser(user)) return 'member'
    return 'none'
}

/**
 * On a member sign-in, how the profile gets loaded. 'upgrade': a guest became a member (reset the
 * empty guest state, then load). 'load': nobody (or someone else) was signed in, e.g. a visitor
 * signing in after a guest session was dropped, so the profile must be loaded now. 'none': a repeated
 * SIGNED_IN for the member already signed in, whose profile is already loaded or loading.
 */
export function profileLoadOnMemberSignIn(previousUser: MaybeUser, user: MaybeUser): 'upgrade' | 'load' | 'none' {
    if (isGuestUser(previousUser)) return 'upgrade'
    if (!previousUser || previousUser.id !== user?.id) return 'load'
    return 'none'
}

/** guest_scan_status is for guests and visitors only: a member (Free or Pro) never calls it. */
export function shouldFetchGuestScanStatus(user: MaybeUser): boolean {
    return !isMemberUser(user)
}

/** After a real sign-out, a member (or nobody) goes to /login; a dropped guest stays where they are as a visitor. */
export function redirectToLoginOnSignOut(droppedUser: MaybeUser): boolean {
    return !isGuestUser(droppedUser)
}

/**
 * A guest only gets the main scanner. Auto Capture and Live Scan (Pro) send them back to /scan,
 * where the one free scan is metered and the sign-in card is shown.
 */
const MEMBER_ONLY_SCAN_MODES = ['/scan/auto', '/scan/live']

export function guestMainScanRedirect(path: string, user: MaybeUser): string | null {
    if (!isGuestUser(user)) return null
    const clean = path.length > 1 ? path.replace(/\/+$/, '') : path
    return MEMBER_ONLY_SCAN_MODES.includes(clean) ? '/scan' : null
}

/**
 * A guest may open the scanner screens (the server meters the scan itself) but no other page that
 * needs an account: those send a guest to sign in, exactly like a visitor.
 */
export function guestBlockedFromRoute(
    path: string,
    meta: { requiresAuth?: unknown; guestScan?: unknown },
    user: MaybeUser,
): boolean {
    if (!isGuestUser(user) || !meta.requiresAuth) return false
    if (meta.guestScan || path === '/scan' || path.startsWith('/scan/')) return false
    return true
}

/**
 * A guest whose free scan is used is told before taking another photo, not after. Anything
 * unknown (no answer yet, guest scans switched off) is left to the server, which decides anyway.
 */
export function guestScanUsedUp(
    isGuest: boolean,
    status: { enabled: boolean; availableToday: boolean } | null,
): boolean {
    return isGuest && status?.enabled === true && status.availableToday === false
}
