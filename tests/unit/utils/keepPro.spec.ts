import { describe, it, expect, vi, beforeEach } from 'vitest'

const h = vi.hoisted(() => ({
    session: null as null | { user: { id: string; is_anonymous?: boolean } },
    alerts: [] as any[],
    push: vi.fn(),
    restore: vi.fn(),
}))

vi.mock('@ionic/vue', () => ({
    alertController: { create: vi.fn(async (opts: any) => { h.alerts.push(opts); return { present: vi.fn() } }) },
}))
vi.mock('@revenuecat/purchases-capacitor', () => ({ Purchases: { restorePurchases: h.restore } }))
vi.mock('@/plugins/supabaseClient', () => ({ supabase: { auth: { getSession: async () => ({ data: { session: h.session } }) } } }))
vi.mock('@/i18n', () => ({ i18n: { global: { t: (k: string) => k } } }))
vi.mock('@/router', () => ({ default: { push: h.push, currentRoute: { value: { fullPath: '/trip' } } } }))

import { offerSignInToKeepPro, claimSignedOutPro } from '@/utils/keepPro'

beforeEach(() => {
    localStorage.clear()
    h.session = null
    h.alerts.length = 0
    h.push.mockReset()
    h.restore.mockReset()
})

describe('keeping Pro bought while signed out', () => {
    it('asks a signed-out buyer to sign in, and returns them to the same page', async () => {
        await offerSignInToKeepPro()
        expect(h.alerts).toHaveLength(1)
        h.alerts[0].buttons.find((b: any) => b.text === 'profile.pro.keepSignIn').handler()
        expect(h.push).toHaveBeenCalledWith({ path: '/login', query: { redirect: '/trip' } })
    })

    it('treats a guest scan session as signed out', async () => {
        h.session = { user: { id: 'g', is_anonymous: true } }
        await offerSignInToKeepPro()
        expect(h.alerts).toHaveLength(1)
    })

    it('says nothing to a member', async () => {
        h.session = { user: { id: 'u' } }
        await offerSignInToKeepPro()
        expect(h.alerts).toHaveLength(0)
        expect(await claimSignedOutPro()).toBe(false)
        expect(h.restore).not.toHaveBeenCalled()
    })

    it('moves the purchase to the account once, after sign-in', async () => {
        await offerSignInToKeepPro()
        h.session = { user: { id: 'u' } }
        expect(await claimSignedOutPro()).toBe(true)
        expect(await claimSignedOutPro()).toBe(false)
        expect(h.restore).toHaveBeenCalledTimes(1)
    })

    it('tries again at the next sign-in if the restore fails', async () => {
        await offerSignInToKeepPro()
        h.session = { user: { id: 'u' } }
        h.restore.mockRejectedValueOnce(new Error('store unavailable'))
        expect(await claimSignedOutPro()).toBe(false)
        expect(await claimSignedOutPro()).toBe(true)
    })
})
