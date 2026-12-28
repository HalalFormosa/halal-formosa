import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'

const { show, destroy } = vi.hoisted(() => ({
  show: vi.fn().mockResolvedValue(undefined), destroy: vi.fn().mockResolvedValue(undefined),
}))
vi.mock('@capacitor/core', async original => ({ ...(await original<object>()), Capacitor: { isNativePlatform: () => true } }))
vi.mock('@/lib/levelplay', () => ({ showLevelPlayBanner: show, destroyLevelPlayBanner: destroy }))
vi.mock('@/router', () => ({ default: { currentRoute: { value: { meta: { adSpaceId: 'ad-space-search', levelPlayAdId: 'unit' } } } } }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (k: string) => k }) }))
vi.mock('@/utils/removeAds', () => ({ openRemoveAds: vi.fn() }))

import { accountHasPlan, isDonor } from '@/composables/useSubscriptionStatus'
import { scheduleBannerUpdate } from '@/plugins/admob'
import ProInviteCard from '@/components/ads/ProInviteCard.vue'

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

  it('still offers Pro, without listing No Ads as a reason', () => {
    accountHasPlan.value = true
    const text = mount(ProInviteCard, { props: { source: 'x' }, global: { mocks: { $t: (k: string) => k } } }).text()
    expect(text).toContain('profile.pro.benefits.unlimitedScans')
    expect(text).not.toContain('profile.pro.benefits.noAds')
  })
})
