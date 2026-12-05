import { describe, it, expect } from 'vitest'
import {
    GUEST_LIMIT_LOGIN,
    GuestScanRefusedError,
    guestRefusalLogReason,
    guestScanRefusalFromError,
    isGuestScanRefusedError,
    parseGuestScanRefusal,
    readGuestScanRefusal,
} from '@/utils/guestScanRefusal'

const jsonResponse = (status: number, body: unknown) =>
    new Response(typeof body === 'string' ? body : JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' },
    })

describe('parseGuestScanRefusal', () => {
    it('reads a 429 guest_scan_limit with its reason', () => {
        for (const reason of ['used', 'attempts', 'device', 'ip', 'cap', 'disabled'] as const) {
            expect(parseGuestScanRefusal(429, { error: 'guest_scan_limit', reason })).toEqual({ kind: 'limit', reason })
        }
    })

    it('keeps a limit with an unexpected reason as unknown', () => {
        expect(parseGuestScanRefusal(429, { error: 'guest_scan_limit', reason: 'weird' })).toEqual({ kind: 'limit', reason: 'unknown' })
        expect(parseGuestScanRefusal(429, { error: 'guest_scan_limit' })).toEqual({ kind: 'limit', reason: 'unknown' })
    })

    it('reads a 503 guest_scan_unavailable', () => {
        expect(parseGuestScanRefusal(503, { error: 'guest_scan_unavailable' })).toEqual({ kind: 'unavailable' })
    })

    it('accepts the body as JSON text', () => {
        expect(parseGuestScanRefusal(429, '{"error":"guest_scan_limit","reason":"ip"}')).toEqual({ kind: 'limit', reason: 'ip' })
    })

    it('ignores other statuses and errors', () => {
        expect(parseGuestScanRefusal(429, { error: 'rate_limited' })).toBeNull()
        expect(parseGuestScanRefusal(500, { error: 'guest_scan_limit', reason: 'used' })).toBeNull()
        expect(parseGuestScanRefusal(503, { error: 'other' })).toBeNull()
        expect(parseGuestScanRefusal(200, { text: 'hi' })).toBeNull()
        expect(parseGuestScanRefusal(429, 'not json')).toBeNull()
        expect(parseGuestScanRefusal(undefined, null)).toBeNull()
    })
})

describe('readGuestScanRefusal / guestScanRefusalFromError', () => {
    it('reads a fetch Response without consuming it', async () => {
        const res = jsonResponse(429, { error: 'guest_scan_limit', reason: 'device' })
        expect(await readGuestScanRefusal(res)).toEqual({ kind: 'limit', reason: 'device' })
        // The caller can still read the body afterwards.
        expect(await res.json()).toEqual({ error: 'guest_scan_limit', reason: 'device' })
    })

    it('returns null for a successful or unreadable response', async () => {
        expect(await readGuestScanRefusal(jsonResponse(200, { text: 'x' }))).toBeNull()
        expect(await readGuestScanRefusal(jsonResponse(503, 'oops'))).toBeNull()
        expect(await readGuestScanRefusal(null)).toBeNull()
    })

    it('reads the response on a supabase FunctionsHttpError (error.context)', async () => {
        const error = { name: 'FunctionsHttpError', context: jsonResponse(503, { error: 'guest_scan_unavailable' }) }
        expect(await guestScanRefusalFromError(error)).toEqual({ kind: 'unavailable' })
        expect(await guestScanRefusalFromError(new Error('network'))).toBeNull()
        expect(await guestScanRefusalFromError(null)).toBeNull()
    })
})

describe('GuestScanRefusedError and helpers', () => {
    it('carries the refusal and is recognised', () => {
        const err = new GuestScanRefusedError({ kind: 'limit', reason: 'used' }, 'google-ocr')
        expect(isGuestScanRefusedError(err)).toBe(true)
        expect(err.refusal).toEqual({ kind: 'limit', reason: 'used' })
        expect(err.source).toBe('google-ocr')
        expect(isGuestScanRefusedError(new Error('x'))).toBe(false)
    })

    it('gives a log reason for each kind', () => {
        expect(guestRefusalLogReason({ kind: 'limit', reason: 'cap' })).toBe('cap')
        expect(guestRefusalLogReason({ kind: 'unavailable' })).toBe('unavailable')
    })

    it('sends a refused guest to sign in, back to /scan', () => {
        expect(GUEST_LIMIT_LOGIN).toEqual({ path: '/login', query: { redirect: '/scan', reason: 'guest_limit' } })
    })
})
