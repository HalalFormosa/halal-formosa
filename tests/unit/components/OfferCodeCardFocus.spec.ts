import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'

vi.mock('vue-i18n', async original => ({ ...(await original<object>()), useI18n: () => ({ t: (k: string) => k, locale: { value: 'en' } }) }))
vi.mock('@/router', () => ({ default: {} }))
vi.mock('@/plugins/supabaseClient', () => ({ supabase: { auth: {
  getSession: vi.fn().mockResolvedValue({ data: { session: null } }),
  onAuthStateChange: () => ({ data: { subscription: { unsubscribe: vi.fn() } } }),
} } }))
vi.mock('@/utils/proPaywall', () => ({ presentProPaywall: vi.fn() }))
vi.mock('@/services/OfferService', () => ({
  OfferError: class extends Error {},
  OfferService: { getOffersForLocation: vi.fn().mockResolvedValue([{ id: 'a', title: 'Offer', free_uses: 1 }]) },
}))

import OfferCodeCard from '@/components/offers/OfferCodeCard.vue'

const scroll = vi.fn()
const mountCard = (focus?: boolean) => mount(OfferCodeCard, { props: { locationId: 6, focus }, global: { mocks: { $t: (k: string) => k } } })
const settle = async () => { await flushPromises(); await vi.advanceTimersByTimeAsync(1000) }

beforeEach(() => { vi.useFakeTimers(); scroll.mockClear(); HTMLElement.prototype.scrollIntoView = scroll })
afterEach(() => vi.useRealTimers())

describe('arriving at a place to get a code', () => {
  it('scrolls to the offer once it has loaded', async () => {
    mountCard(true)
    await settle()
    expect(scroll).toHaveBeenCalledTimes(1)
  })

  it('stays at the top otherwise', async () => {
    mountCard()
    await settle()
    expect(scroll).not.toHaveBeenCalled()
  })
})
