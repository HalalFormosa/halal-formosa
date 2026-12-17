import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import en from '@/locales/en.json'

const push = vi.fn()
vi.mock('vue-router', () => ({ useRouter: () => ({ push }) }))
vi.mock('@ionic/vue', () => ({ IonIcon: { template: '<i />' } }))
vi.mock('@/services/EventsService', () => ({ EventsService: { listPartnerCommunities: vi.fn() } }))

import { EventsService } from '@/services/EventsService'
import PartnerCommunities from '@/components/events/PartnerCommunities.vue'

const i18n = () => createI18n({ legacy: false, locale: 'en', messages: { en } as never })

describe('PartnerCommunities', () => {
  beforeEach(() => { push.mockReset(); vi.mocked(EventsService.listPartnerCommunities).mockReset() })

  it('lists the linked communities and opens one', async () => {
    vi.mocked(EventsService.listPartnerCommunities).mockResolvedValue([{ id: 'c1', slug: 'tgm-1', name: 'Taipei Grand Mosque', type: 'mosque', logo_url: null }])
    const w = mount(PartnerCommunities, { props: { partnerId: 'p1' }, global: { plugins: [i18n()] } })
    await flushPromises()
    expect(EventsService.listPartnerCommunities).toHaveBeenCalledWith('p1')
    expect(w.text()).toContain('Community')
    expect(w.text()).toContain('Taipei Grand Mosque')
    await w.find('[data-testid="partner-community-tgm-1"]').trigger('click')
    expect(push).toHaveBeenCalledWith('/community/tgm-1')
  })

  it('shows nothing when no community is linked', async () => {
    vi.mocked(EventsService.listPartnerCommunities).mockResolvedValue([])
    const w = mount(PartnerCommunities, { props: { partnerId: 'p2' }, global: { plugins: [i18n()] } })
    await flushPromises()
    expect(w.find('[data-testid="partner-communities"]').exists()).toBe(false)
  })
})
