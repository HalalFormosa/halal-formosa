import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'

const { push, create, log } = vi.hoisted(() => ({ push: vi.fn(), create: vi.fn(), log: vi.fn() }))
vi.mock('vue-router', () => ({ useRouter: () => ({ push }) }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (k: string) => k }) }))
vi.mock('@ionic/vue', () => ({ actionSheetController: { create } }))
vi.mock('@/services/ActivityLogService', () => ({ ActivityLogService: { log } }))

import DiscoverOfferCard from '@/components/discover/DiscoverOfferCard.vue'

const offer = (places: { id: number; name: string }[]) => ({ id: 'a', title: 'Buy 2, 2nd half price', partnerName: 'Furger', image: 'p.jpg', places })
const two = [{ id: 6, name: 'Gongguan' }, { id: 239, name: 'Taoyuan HSR' }]
const card = (places = two) => mount(DiscoverOfferCard, { props: { offer: offer(places) } })

beforeEach(() => { push.mockReset(); log.mockReset(); create.mockReset().mockResolvedValue({ present: vi.fn() }) })

describe('DiscoverOfferCard', () => {
  it('shows the offer, the partner and the picture', () => {
    const w = card()
    expect(w.text()).toContain('Buy 2, 2nd half price')
    expect(w.text()).toContain('Furger')
    expect(w.find('img').attributes('src')).toBe('p.jpg')
  })

  it('opens the place when there is only one', async () => {
    await card([two[0]]).find('button').trigger('click')
    expect(push).toHaveBeenCalledWith('/place/6?offer=1')
    expect(create).not.toHaveBeenCalled()
    expect(log).toHaveBeenCalledWith('discover_offer_open', { offer_id: 'a', location_id: 6 })
  })

  // A code belongs to one branch, so the person says which one they are going to.
  it('asks which place when there are two, then opens that one', async () => {
    await card().find('button').trigger('click')
    await flushPromises()
    expect(push).not.toHaveBeenCalled()
    const { buttons } = create.mock.calls[0][0]
    expect(buttons.map((b: any) => b.text)).toEqual(['Gongguan', 'Taoyuan HSR', 'common.cancel'])
    buttons[1].handler()
    expect(push).toHaveBeenCalledWith('/place/239?offer=1')
  })
})
