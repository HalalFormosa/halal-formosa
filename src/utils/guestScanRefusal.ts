/**
 * The paid scan functions (google-ocr, google-translate) refuse an anonymous guest with
 *   HTTP 429 {error:'guest_scan_limit', reason}   - no scan left (or translate quota used)
 *   HTTP 503 {error:'guest_scan_unavailable'}      - the server could not decide (fail closed)
 * These helpers turn such a response into a small value the scan screen can act on.
 */
export type GuestScanRefusalReason = 'used' | 'attempts' | 'device' | 'ip' | 'cap' | 'disabled' | 'unknown'

export type GuestScanRefusal =
    | { kind: 'limit'; reason: GuestScanRefusalReason }
    | { kind: 'unavailable' }

const KNOWN_REASONS: GuestScanRefusalReason[] = ['used', 'attempts', 'device', 'ip', 'cap', 'disabled']

/** Where a guest with no scan left goes: sign in, then back to the scanner. */
export const GUEST_LIMIT_LOGIN = { path: '/login', query: { redirect: '/scan', reason: 'guest_limit' } } as const

export function parseGuestScanRefusal(status: number | null | undefined, body: unknown): GuestScanRefusal | null {
    if (status !== 429 && status !== 503) return null
    let data: unknown = body
    if (typeof data === 'string') {
        try {
            data = JSON.parse(data)
        } catch {
            return null
        }
    }
    if (!data || typeof data !== 'object') return null
    const { error, reason } = data as { error?: unknown; reason?: unknown }
    if (status === 429 && error === 'guest_scan_limit') {
        const known = KNOWN_REASONS.find(r => r === reason)
        return { kind: 'limit', reason: known ?? 'unknown' }
    }
    if (status === 503 && error === 'guest_scan_unavailable') return { kind: 'unavailable' }
    return null
}

type ResponseLike = { status: number; clone?: () => ResponseLike; text: () => Promise<string> }

/** Reads a fetch Response (on a clone, so the caller can still read the body). Never throws. */
export async function readGuestScanRefusal(response: unknown): Promise<GuestScanRefusal | null> {
    const res = response as ResponseLike | null | undefined
    if (!res || typeof res.status !== 'number') return null
    if (res.status !== 429 && res.status !== 503) return null
    try {
        const copy = typeof res.clone === 'function' ? res.clone() : res
        return parseGuestScanRefusal(res.status, await copy.text())
    } catch {
        return null
    }
}

/** supabase-js functions.invoke returns a FunctionsHttpError whose `context` is the Response. */
export async function guestScanRefusalFromError(error: unknown): Promise<GuestScanRefusal | null> {
    if (!error || typeof error !== 'object') return null
    return readGuestScanRefusal((error as { context?: unknown }).context)
}

/** Thrown out of the OCR pipeline so the scan screen stops at once instead of retrying. */
export class GuestScanRefusedError extends Error {
    readonly refusal: GuestScanRefusal
    readonly source: string

    constructor(refusal: GuestScanRefusal, source: string) {
        super(refusal.kind === 'limit' ? `guest_scan_limit:${refusal.reason}` : 'guest_scan_unavailable')
        this.name = 'GuestScanRefusedError'
        this.refusal = refusal
        this.source = source
    }
}

export function isGuestScanRefusedError(e: unknown): e is GuestScanRefusedError {
    return e instanceof GuestScanRefusedError
}

/** The `reason` logged with guest_scan_blocked. */
export function guestRefusalLogReason(refusal: GuestScanRefusal): string {
    return refusal.kind === 'limit' ? refusal.reason : 'unavailable'
}
