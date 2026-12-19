import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.unmock('@/plugins/supabaseClient')

let deviceOnline = true
const mockSetSession = vi.fn()
const mockGetItem = vi.fn()
const mockSetItem = vi.fn().mockResolvedValue(undefined)
const mockRemoveItem = vi.fn().mockResolvedValue(undefined)

vi.mock('@capacitor/core', () => ({
    Capacitor: { isNativePlatform: () => false },
}))

vi.mock('@capacitor/preferences', () => ({
    Preferences: {
        get: vi.fn().mockResolvedValue({ value: null }),
        set: vi.fn().mockResolvedValue(undefined),
        remove: vi.fn().mockResolvedValue(undefined),
    },
}))

vi.mock('@/utils/connectivity', () => ({
    isDeviceOnline: () => deviceOnline,
}))

vi.mock('@/utils/offlineFeedback', () => ({
    isNetworkError: (err: { message?: string } | null | undefined) => {
        if (!deviceOnline) return true
        const msg = err?.message?.toLowerCase() || ''
        return msg.includes('failed to fetch') || msg.includes('networkerror') || msg.includes('load failed') || msg.includes('timed out')
    },
}))

vi.mock('@supabase/supabase-js', () => ({
    createClient: () => ({
        auth: {
            onAuthStateChange: vi.fn(),
            setSession: mockSetSession,
            signOut: vi.fn().mockResolvedValue({ error: null }),
            getSession: vi.fn().mockResolvedValue({ data: { session: null } }),
        },
    }),
}))

describe('recoverUnexpectedSignOut', () => {
    beforeEach(() => {
        vi.resetModules()
        deviceOnline = true
        mockSetSession.mockReset()
        mockGetItem.mockReset()
        mockSetItem.mockClear()
        mockRemoveItem.mockClear()
        window.localStorage.clear()
        window.localStorage.setItem(
            'halal-auth-session-backup',
            JSON.stringify({ access_token: 'expired-at', refresh_token: 'valid-rt' })
        )
    })

    it('returns offline when device is offline instead of failing and logging out', async () => {
        deviceOnline = false
        const { recoverUnexpectedSignOut } = await import('@/plugins/supabaseClient')
        const outcome = await recoverUnexpectedSignOut()

        expect(outcome).toBe('offline')
        expect(mockSetSession).not.toHaveBeenCalled()
    })

    it('returns offline when setSession fails with a network error even if navigator.onLine is true', async () => {
        deviceOnline = true
        mockSetSession.mockResolvedValue({
            data: { session: null },
            error: { name: 'AuthRetryableFetchError', message: 'Failed to fetch', status: 0 },
        })
        const { recoverUnexpectedSignOut } = await import('@/plugins/supabaseClient')
        const outcome = await recoverUnexpectedSignOut()

        expect(outcome).toBe('offline')
    })

    it('returns recovered when setSession restores the session', async () => {
        deviceOnline = true
        mockSetSession.mockResolvedValue({
            data: { session: { user: { id: 'u1' } } },
            error: null,
        })
        const { recoverUnexpectedSignOut } = await import('@/plugins/supabaseClient')
        const outcome = await recoverUnexpectedSignOut()

        expect(outcome).toBe('recovered')
    })
})
