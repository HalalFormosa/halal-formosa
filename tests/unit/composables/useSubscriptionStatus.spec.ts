import { describe, it, expect, vi, beforeEach } from 'vitest'
import { refreshSubscriptionStatus, isDonor } from '@/composables/useSubscriptionStatus'
import { Purchases } from '@revenuecat/purchases-capacitor'
import { supabase } from '@/plugins/supabaseClient'
import { readFileSync } from 'node:fs'

// The real client is used here: which headers go with a request is what this file checks.
vi.unmock('@/plugins/supabaseClient')
vi.hoisted(() => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://test.supabase.co')
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'test-anon-key')
})

vi.mock('@revenuecat/purchases-capacitor', () => ({
    Purchases: {
        getCustomerInfo: vi.fn().mockResolvedValue({
            customerInfo: { entitlements: { active: { 'Halal Formosa Pro': true } } }
        })
    }
}))
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: vi.fn().mockReturnValue(true) } }))

describe('useSubscriptionStatus', () => {
    beforeEach(() => {
        vi.stubGlobal('localStorage', {
            getItem: vi.fn(), setItem: vi.fn()
        })
    })

    it('should refresh RevenueCat customer info and set pro status', async () => {
        await refreshSubscriptionStatus()
        expect(isDonor.value).toBe(true)
    })

    it('sends the server sync with only headers the function accepts, so the browser does not block it', async () => {
        const source = readFileSync('supabase/functions/sync-subscription/index.ts', 'utf8')
        const allowed = source.match(/'Access-Control-Allow-Headers': '([^']+)'/)![1].split(',').map(h => h.trim())
        vi.spyOn(supabase.auth, 'getSession').mockResolvedValue({
            data: { session: { access_token: 'member-token', user: { id: 'u1', is_anonymous: false } } }, error: null
        } as never)
        const fetchMock = vi.fn().mockResolvedValue(new Response('{"ok":true}', { headers: { 'Content-Type': 'application/json' } }))
        vi.stubGlobal('fetch', fetchMock)

        await refreshSubscriptionStatus({ syncToServer: true })

        const call = fetchMock.mock.calls.find(([url]) => String(url).includes('/functions/v1/sync-subscription'))
        expect(call).toBeDefined()
        const sent = [...new Headers(call![1].headers).keys()]
        expect(sent).toContain('authorization')
        expect(sent.filter(h => !allowed.includes(h))).toEqual([])
    })
})
