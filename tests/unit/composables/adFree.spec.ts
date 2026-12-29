import { describe, it, expect, vi, beforeEach } from 'vitest'

const { getCustomerInfo } = vi.hoisted(() => ({ getCustomerInfo: vi.fn() }))
vi.mock('@revenuecat/purchases-capacitor', () => ({ Purchases: { getCustomerInfo } }))
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => true } }))

import { supabase } from '@/plugins/supabaseClient'
import {
  isDonor, isAdFree, refreshPaidPlan, refreshSubscriptionStatus, clearPaidPlan,
} from '@/composables/useSubscriptionStatus'

type Plan = { tier: string; status: string; expires_at: string | null }
let db: { sub: Plan | null; owned: string[]; locations: Plan[]; partners: (string | null)[]; error: unknown }

;(supabase as any).from = (table: string) => {
  const result = () => Promise.resolve({
    data: table === 'business_subscriptions' ? db.sub
      : table === 'location_owners' ? db.owned.map(location_id => ({ location_id }))
      : table === 'partner_owners' ? db.partners.map(partner_tier => ({ partners: { partner_tier } }))
      : db.locations,
    error: db.error,
  })
  const q: any = new Proxy({}, { get: (_, key) => key === 'then' ? (a: any, b: any) => result().then(a, b) : key === 'maybeSingle' ? result : () => q })
  return q
}

const plan = (tier: string, over: Partial<Plan> = {}): Plan => ({ tier, status: 'active', expires_at: null, ...over })
const entitlements = (...names: string[]) => getCustomerInfo.mockResolvedValue({
  customerInfo: { entitlements: { active: Object.fromEntries(names.map(n => [n, true])) } },
})

beforeEach(() => {
  db = { sub: null, owned: [], locations: [], partners: [], error: null }
  getCustomerInfo.mockReset()
  clearPaidPlan()
  isDonor.value = false
  localStorage.clear()
})

describe('ad-free on a paid plan', () => {
  it('is off for a free account', async () => {
    await refreshPaidPlan('u1')
    expect(isAdFree.value).toBe(false)
  })

  it.each(['bronze', 'silver', 'gold'])('is on for a %s business subscription, without Pro', async tier => {
    db.sub = plan(tier)
    await refreshPaidPlan('u1')
    expect(isAdFree.value).toBe(true)
    expect(isDonor.value).toBe(false)
  })

  it('is on for the owner of a business with a plan', async () => {
    db.owned = ['1']
    db.locations = [plan('gold')]
    await refreshPaidPlan('u1')
    expect(isAdFree.value).toBe(true)
  })

  // Partnerships can be recorded on the partner company alone, with no place of its own.
  it.each(['bronze', 'silver', 'gold'])('is on for the account of a %s partner company', async tier => {
    db.partners = [tier]
    await refreshPaidPlan('u1')
    expect(isAdFree.value).toBe(true)
    expect(isDonor.value).toBe(false)
  })

  it('is off for a partner company without a tier', async () => {
    db.partners = [null]
    await refreshPaidPlan('u1')
    expect(isAdFree.value).toBe(false)
  })

  it('ignores a plan that expired or is no longer active', async () => {
    db.sub = plan('gold', { expires_at: '2020-01-01T00:00:00Z' })
    db.owned = ['1']
    db.locations = [plan('silver', { status: 'expired' }), plan('free')]
    await refreshPaidPlan('u1')
    expect(isAdFree.value).toBe(false)
  })

  it('keeps the last answer when the plan cannot be read', async () => {
    db.sub = plan('gold')
    await refreshPaidPlan('u1')
    db.sub = null
    db.error = { message: 'offline' }
    await refreshPaidPlan('u1')
    expect(isAdFree.value).toBe(true)
  })

  it('is on right after a purchase, from RevenueCat, without giving Pro', async () => {
    entitlements('business_bronze')
    await refreshSubscriptionStatus()
    expect(isAdFree.value).toBe(true)
    expect(isDonor.value).toBe(false)
  })

  it('stays on for Pro', async () => {
    entitlements('Halal Formosa Pro')
    await refreshSubscriptionStatus()
    expect(isDonor.value).toBe(true)
    expect(isAdFree.value).toBe(true)
  })

  it('is not switched back on by a plan lookup that finishes after sign-out', async () => {
    db.sub = plan('gold')
    const lookup = refreshPaidPlan('u1')
    clearPaidPlan()
    await lookup
    expect(isAdFree.value).toBe(false)
  })
})
