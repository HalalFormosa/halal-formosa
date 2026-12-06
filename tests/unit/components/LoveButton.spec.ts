import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (k: string) => k }) }))
const toggle = vi.fn()
const stateOf = vi.fn()
vi.mock('@/composables/useLoves', () => ({ useLoves: () => ({ toggle, stateOf, seed: vi.fn() }) }))

import LoveButton from '@/components/discover/LoveButton.vue'

const mountIt = (props: Record<string, unknown> = {}) =>
  mount(LoveButton, { props: { productId: 'p1', source: 'feed', ...props }, global: { stubs: { IonIcon: true } } })

beforeEach(() => { toggle.mockReset(); stateOf.mockReset() })

describe('LoveButton', () => {
  it('shows no number at 0 loves', () => {
    stateOf.mockReturnValue({ loved: false, count: 0 })
    const w = mountIt()
    expect(w.find('.love-count').exists()).toBe(false)
    expect(w.attributes('aria-pressed')).toBe('false')
    expect(w.attributes('aria-label')).toBe('discover.love.add')
  })
  it('shows the public count from 1 up', () => {
    stateOf.mockReturnValue({ loved: true, count: 128 })
    const w = mountIt()
    expect(w.find('.love-count').text()).toBe('128')
    expect(w.attributes('aria-pressed')).toBe('true')
    expect(w.attributes('aria-label')).toBe('discover.love.remove')
    expect(w.classes()).toContain('loved')
  })
  it('toggles with its source when tapped, without opening the card behind it', async () => {
    stateOf.mockReturnValue({ loved: false, count: 3 })
    const w = mountIt({ source: 'details' })
    await w.trigger('click')
    expect(toggle).toHaveBeenCalledWith('p1', 'details')
  })
})
