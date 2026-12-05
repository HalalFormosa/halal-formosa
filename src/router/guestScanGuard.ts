import {
    decideScanAccess,
    ensureGuestSession,
    getGuestScanStatus,
    isGuestUser,
} from '@/services/GuestScanService'

export type GuestScanResolution =
    | { kind: 'proceed' }
    | { kind: 'guest' }
    | { kind: 'redirect'; to: { path: string; query: Record<string, string> } }

/**
 * Decides what to do for a route marked meta.guestScan (only /scan).
 * Signed-in members are never asked about guest status (no extra network call).
 * `guest` means a brand-new anonymous session was just created: the router guard must
 * let the visitor straight in. Anonymous sign-in is attempted at most once per call.
 */
export async function resolveGuestScanAccess(
    session: { user?: { is_anonymous?: boolean } | null } | null,
    fullPath: string,
): Promise<GuestScanResolution> {
    const hasSession = !!session
    const isGuestSession = isGuestUser(session?.user)
    if (hasSession && !isGuestSession) return { kind: 'proceed' }

    const login = (reason?: string): GuestScanResolution => ({
        kind: 'redirect',
        to: { path: '/login', query: reason ? { redirect: fullPath, reason } : { redirect: fullPath } },
    })

    const status = await getGuestScanStatus()
    const access = decideScanAccess({
        hasSession,
        isGuestSession,
        guestEnabled: status.enabled,
        guestAvailable: status.availableToday,
    })

    if (access === 'allow') return { kind: 'proceed' }
    if (access === 'login') {
        return login(isGuestSession && status.enabled && !status.availableToday ? 'guest_limit' : undefined)
    }
    return (await ensureGuestSession()) ? { kind: 'guest' } : login()
}
