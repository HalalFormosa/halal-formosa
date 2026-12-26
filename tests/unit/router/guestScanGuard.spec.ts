import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'

const getGuestScanStatus = vi.fn()
const ensureGuestSession = vi.fn()

vi.mock('@/services/GuestScanService', async () => {
    const actual = await vi.importActual<typeof import('@/services/GuestScanService')>('@/services/GuestScanService')
    return {
        ...actual,
        getGuestScanStatus: () => getGuestScanStatus(),
        ensureGuestSession: () => ensureGuestSession(),
    }
})
vi.mock('@/plugins/supabaseClient', () => ({ supabase: {} }))

import { GUEST_STATUS_TIMEOUT_MS, resolveGuestScanAccess } from '@/router/guestScanGuard'

const LOGIN = { path: '/login', query: { redirect: '/scan' } }
const member = { user: { id: 'u1', is_anonymous: false } }
const guest = { user: { id: 'g1', is_anonymous: true } }

beforeEach(() => {
    getGuestScanStatus.mockReset()
    ensureGuestSession.mockReset()
})

describe('resolveGuestScanAccess', () => {
    it('leaves a signed-in member alone without any network call', async () => {
        expect(await resolveGuestScanAccess(member, '/scan')).toEqual({ kind: 'proceed' })
        expect(getGuestScanStatus).not.toHaveBeenCalled()
        expect(ensureGuestSession).not.toHaveBeenCalled()
    })

    it('switch off keeps the login redirect and never signs in', async () => {
        getGuestScanStatus.mockResolvedValue({ enabled: false, availableToday: true, perDay: 1 })
        expect(await resolveGuestScanAccess(null, '/scan')).toEqual({ kind: 'redirect', to: LOGIN })
        expect(ensureGuestSession).not.toHaveBeenCalled()
    })

    it('switch on with no session signs in anonymously and continues as a guest', async () => {
        getGuestScanStatus.mockResolvedValue({ enabled: true, availableToday: true, perDay: 1 })
        ensureGuestSession.mockResolvedValue(true)
        expect(await resolveGuestScanAccess(null, '/scan')).toEqual({ kind: 'guest' })
        expect(ensureGuestSession).toHaveBeenCalledTimes(1)
    })

    it('anonymous sign-in failure goes to login, tried once only', async () => {
        getGuestScanStatus.mockResolvedValue({ enabled: true, availableToday: true, perDay: 1 })
        ensureGuestSession.mockResolvedValue(false)
        expect(await resolveGuestScanAccess(null, '/scan')).toEqual({ kind: 'redirect', to: LOGIN })
        expect(ensureGuestSession).toHaveBeenCalledTimes(1)
    })

    it('a guest with no allowance goes to login with reason=guest_limit', async () => {
        getGuestScanStatus.mockResolvedValue({ enabled: true, availableToday: false, perDay: 1 })
        expect(await resolveGuestScanAccess(guest, '/scan')).toEqual({
            kind: 'redirect',
            to: { path: '/login', query: { redirect: '/scan', reason: 'guest_limit' } },
        })
        expect(ensureGuestSession).not.toHaveBeenCalled()
    })

    it('a guest with allowance left proceeds', async () => {
        getGuestScanStatus.mockResolvedValue({ enabled: true, availableToday: true, perDay: 1 })
        expect(await resolveGuestScanAccess(guest, '/scan')).toEqual({ kind: 'proceed' })
    })

    it('a status call that never answers falls back to disabled after the timeout (login, no throw, no retry)', async () => {
        vi.useFakeTimers()
        try {
            getGuestScanStatus.mockReturnValue(new Promise(() => { /* never settles */ }))
            const pending = resolveGuestScanAccess(null, '/scan')
            let settled = false
            void pending.then(() => { settled = true })
            await vi.advanceTimersByTimeAsync(GUEST_STATUS_TIMEOUT_MS - 1)
            expect(settled).toBe(false)
            await vi.advanceTimersByTimeAsync(1)
            expect(await pending).toEqual({ kind: 'redirect', to: LOGIN })
            expect(getGuestScanStatus).toHaveBeenCalledTimes(1)
            expect(ensureGuestSession).not.toHaveBeenCalled()
        } finally {
            vi.useRealTimers()
        }
    })

    it('the status timeout is about 2.5 seconds', () => {
        expect(GUEST_STATUS_TIMEOUT_MS).toBe(2500)
    })

    it('a guest while the switch is off goes to plain login', async () => {
        getGuestScanStatus.mockResolvedValue({ enabled: false, availableToday: true, perDay: 1 })
        expect(await resolveGuestScanAccess(guest, '/scan')).toEqual({ kind: 'redirect', to: LOGIN })
    })
})

describe('route meta', () => {
    it('only /scan is marked guestScan', () => {
        const src = readFileSync('src/router/index.ts', 'utf8') as string
        const marked = src.split('\n').filter(l => l.includes('guestScan: true'))
        expect(marked).toHaveLength(1)
        expect(src).toMatch(/path: '\/scan',[\s\S]*?guestScan: true[\s\S]*?\{ path: '\/scan\/auto'/)
    })
})
