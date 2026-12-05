import { describe, it, expect, vi, beforeEach } from 'vitest'

const rpc = vi.fn()
const getSession = vi.fn()
const signInAnonymously = vi.fn()
const deviceIdHeaders = vi.fn()

vi.mock('@/utils/deviceIdHeader', () => ({ deviceIdHeaders: () => deviceIdHeaders() }))

vi.mock('@/plugins/supabaseClient', () => ({
    supabase: { rpc: (...a: unknown[]) => rpc(...a), auth: { getSession: () => getSession(), signInAnonymously: () => signInAnonymously() } },
}))

import { decideScanAccess, getGuestScanStatus, isGuestUser, ensureGuestSession } from '@/services/GuestScanService'

beforeEach(() => {
    rpc.mockReset()
    getSession.mockReset()
    signInAnonymously.mockReset()
    deviceIdHeaders.mockReset()
    deviceIdHeaders.mockResolvedValue({})
})

describe('decideScanAccess', () => {
    it('allows a signed-in user whatever the switch', () => {
        for (const guestEnabled of [true, false]) {
            expect(decideScanAccess({ hasSession: true, isGuestSession: false, guestEnabled, guestAvailable: false })).toBe('allow')
        }
    })

    it('switch off sends a visitor to login', () => {
        expect(decideScanAccess({ hasSession: false, isGuestSession: false, guestEnabled: false, guestAvailable: true })).toBe('login')
        expect(decideScanAccess({ hasSession: true, isGuestSession: true, guestEnabled: false, guestAvailable: true })).toBe('login')
    })

    it('switch on and available makes a new visitor a guest', () => {
        expect(decideScanAccess({ hasSession: false, isGuestSession: false, guestEnabled: true, guestAvailable: true })).toBe('guest')
    })

    it('an existing guest session is allowed while available', () => {
        expect(decideScanAccess({ hasSession: true, isGuestSession: true, guestEnabled: true, guestAvailable: true })).toBe('allow')
    })

    it('a guest with no allowance left goes to login', () => {
        expect(decideScanAccess({ hasSession: true, isGuestSession: true, guestEnabled: true, guestAvailable: false })).toBe('login')
        expect(decideScanAccess({ hasSession: false, isGuestSession: false, guestEnabled: true, guestAvailable: false })).toBe('login')
    })
})

describe('getGuestScanStatus', () => {
    it('falls back to disabled on an error', async () => {
        rpc.mockResolvedValue({ data: null, error: { message: 'boom' } })
        expect(await getGuestScanStatus()).toEqual({ enabled: false, availableToday: false, perDay: 1 })
        rpc.mockRejectedValue(new Error('network'))
        expect(await getGuestScanStatus()).toEqual({ enabled: false, availableToday: false, perDay: 1 })
    })

    it('maps the snake_case response', async () => {
        rpc.mockResolvedValue({ data: { enabled: true, available_today: true, per_day: 2 }, error: null })
        expect(await getGuestScanStatus()).toEqual({ enabled: true, availableToday: true, perDay: 2 })
        expect(rpc).toHaveBeenCalledWith('guest_scan_status', {})
    })

    it('sends this device id so a second scan on the same phone is refused before the photo', async () => {
        deviceIdHeaders.mockResolvedValue({ 'x-device-id': 'abc-123' })
        rpc.mockResolvedValue({ data: { enabled: true, available_today: false, per_day: 1 }, error: null })
        expect(await getGuestScanStatus()).toEqual({ enabled: true, availableToday: false, perDay: 1 })
        expect(rpc).toHaveBeenCalledWith('guest_scan_status', { p_device: 'abc-123' })
    })

    it('still asks without a device id when the lookup fails', async () => {
        deviceIdHeaders.mockRejectedValue(new Error('no plugin'))
        rpc.mockResolvedValue({ data: { enabled: true, available_today: true, per_day: 1 }, error: null })
        expect((await getGuestScanStatus()).availableToday).toBe(true)
        expect(rpc).toHaveBeenCalledWith('guest_scan_status', {})
    })
})

describe('isGuestUser', () => {
    it('reads is_anonymous', () => {
        expect(isGuestUser({ is_anonymous: true })).toBe(true)
        expect(isGuestUser({ is_anonymous: false })).toBe(false)
        expect(isGuestUser({})).toBe(false)
        expect(isGuestUser(null)).toBe(false)
        expect(isGuestUser(undefined)).toBe(false)
    })
})

describe('ensureGuestSession', () => {
    it('returns false when anonymous sign-in fails and does not throw', async () => {
        getSession.mockResolvedValue({ data: { session: null } })
        signInAnonymously.mockResolvedValue({ data: { session: null }, error: { message: 'disabled' } })
        await expect(ensureGuestSession()).resolves.toBe(false)
        signInAnonymously.mockRejectedValue(new Error('network'))
        await expect(ensureGuestSession()).resolves.toBe(false)
    })

    it('keeps an existing session', async () => {
        getSession.mockResolvedValue({ data: { session: { user: {} } } })
        expect(await ensureGuestSession()).toBe(true)
        expect(signInAnonymously).not.toHaveBeenCalled()
    })
})
