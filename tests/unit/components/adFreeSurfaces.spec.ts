import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'

const { show, destroy } = vi.hoisted(() => ({
  show: vi.fn().mockResolvedValue(undefined), destroy: vi.fn().mockResolvedValue(undefined),
}))
vi.mock('@capacitor/core', async original => ({ ...(await original<object>()), Capacitor: { isNativePlatform: () => true } }))
vi.mock('@/lib/levelplay', () => ({ showLevelPlayBanner: show, destroyLevelPlayBanner: destroy }))
vi.mock('@/router', () => ({ default: { currentRoute: { value: { meta: { adSpaceId: 'ad-space-search', levelPlayAdId: 'unit' } } } } }))
vi.mock('vue-i18n', async original => ({ ...(await original<object>()), useI18n: () => ({ t: (k: string) => k, locale: { value: 'en' } }) }))
vi.mock('@/utils/removeAds', () => ({ openRemoveAds: vi.fn() }))
vi.mock('@/services/MarketplaceService', () => ({
  timeLeft: () => '',
  getMarketplaceReels: vi.fn().mockResolvedValue(Array.from({ length: 6 }, (_, i) => ({
    post_id: 'p' + i, store_id: 's', store_name: 'Shop', seller_type: 'business', images: [], price_from: null,
  }))),
}))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }) }))
// The reels template names this picture by URL, which the test runner can't load from disk on Windows.
vi.mock('/android-chrome-192x192.png', () => ({ default: 'mark.png' }))

import { accountHasPlan, isDonor } from '@/composables/useSubscriptionStatus'
import { scheduleBannerUpdate } from '@/plugins/admob'
import ProInviteCard from '@/components/ads/ProInviteCard.vue'
import MarketplaceReels from '@/components/store/MarketplaceReels.vue'

const global = { mocks: { $t: (k: string) => k } }
const invite = () => mount(ProInviteCard, { props: { source: 'x' }, global }).find('.pro-invite')
const reelSlides = async () => {
  const feed = mount(MarketplaceReels, { global })
  await flushPromises()
  return { slides: feed.findAll('.reel-slide').length, invites: feed.findAll('.pro-invite').length }
}

beforeEach(() => { vi.useFakeTimers(); show.mockClear(); destroy.mockClear(); accountHasPlan.value = false; isDonor.value = false })

describe('ad spots for an account on a paid plan', () => {
  it('shows a banner to a free account', async () => {
    scheduleBannerUpdate()
    await vi.advanceTimersByTimeAsync(100)
    expect(show).toHaveBeenCalledWith('unit', 'ad-space-search')
  })

  it('shows no banner', async () => {
    accountHasPlan.value = true
    scheduleBannerUpdate()
    await vi.advanceTimersByTimeAsync(100)
    expect(show).not.toHaveBeenCalled()
    expect(destroy).toHaveBeenCalled()
  })

  it('removes a banner already on screen when the plan is found', async () => {
    accountHasPlan.value = true
    await vi.advanceTimersByTimeAsync(100)
    expect(destroy).toHaveBeenCalled()
  })

  // To someone who already pays, an invitation to pay more reads as one more ad.
  it('invites a free account to Pro', () => {
    expect(invite().exists()).toBe(true)
  })

  it('does not invite it to Pro', () => {
    accountHasPlan.value = true
    expect(invite().exists()).toBe(false)
  })

  it('gives a free account a Pro slide among the reels', async () => {
    expect(await reelSlides()).toEqual({ slides: 7, invites: 1 })
  })

  it('leaves no Pro slide, not even an empty one, among the reels', async () => {
    accountHasPlan.value = true
    expect(await reelSlides()).toEqual({ slides: 6, invites: 0 })
  })
})
