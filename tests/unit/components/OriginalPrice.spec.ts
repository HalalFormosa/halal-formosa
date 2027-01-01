import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import OriginalPrice from '@/components/store/OriginalPrice.vue'

const render = (product: { price: number; original_price?: number | null }) =>
  mount(OriginalPrice, { props: { product }, global: { mocks: { $t: (k: string) => (k === 'store.twd' ? 'NT$' : k) } } })

describe('OriginalPrice', () => {
  it('shows a higher original price crossed out', () => {
    expect(render({ price: 4580, original_price: 5980 }).find('s').text()).toContain('NT$5,980')
  })

  it.each([undefined, null, 4580, 4000])('shows nothing when it is %s', original => {
    expect(render({ price: 4580, original_price: original }).find('s').exists()).toBe(false)
  })
})
