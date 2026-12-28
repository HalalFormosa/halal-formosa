import { describe, it, expect, vi, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import SellerPlanUsage from '@/components/store/SellerPlanUsage.vue'

const usage = {
  full: false,
  items_left: 40,
  numbers: { sales: 1200, max_sales: 5000, items: 10, max_items: 50, drops: 1, max_drops: 4, max_open_drops: 1 },
}
const show = () => mount(SellerPlanUsage, {
  props: { usage },
  global: { mocks: { $t: (k: string) => k }, stubs: { IonProgressBar: true } },
})

describe('seller plan card', () => {
  afterEach(() => vi.useRealTimers())

  it('no longer says the free limits drop on 1 April 2027', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2027-01-15T12:00:00+08:00'))
    expect(show().text()).not.toContain('marketplace.plan.trial')
  })
})
