import {
    decideScanAccess,
    ensureGuestSession,
    getGuestScanStatus,
    isGuestUser,
    type GuestScanStatus,
} from '@/services/GuestScanService'

/** How long the guard waits for guest_scan_status before treating guest scans as switched off. */
export const GUEST_STATUS_TIMEOUT_MS = 2500

const STATUS_DISABLED: GuestScanStatus = { enabled: false, availableToday: false, perDay: 1 }

/** guest_scan_status, or the disabled status if it has not answered in time (never throws, never retries). */
function guestStatusWithTimeout(): Promise<GuestScanStatus> {
    let timer: ReturnType<typeof setTimeout> | undefined
    const timeout = new Promise<GuestScanStatus>((resolve) => {
        timer = setTimeout(() => resolve({ ...STATUS_DISABLED }), GUEST_STATUS_TIMEOUT_MS)
    })
    const status = getGuestScanStatus().catch(() => ({ ...STATUS_DISABLED }))
    return Promise.race([status, timeout]).finally(() => clearTimeout(timer))
}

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

    // Bounded: a slow or hanging round trip must not keep a visitor who tapped Scan from reaching /login
    const status = await guestStatusWithTimeout()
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
