import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import en from '@/locales/en.json'
import HomeCommunitiesRow from '@/components/events/HomeCommunitiesRow.vue'
import { EventsService } from '@/services/EventsService'

const push = vi.hoisted(() => vi.fn())
vi.mock('@ionic/vue', () => {
  const box = { template: '<div><slot /></div>' }
  return { IonCard: box, IonCardHeader: box, IonCardTitle: box, IonCardContent: box }
})
vi.mock('vue-router', () => ({ useRouter: () => ({ push }) }))
vi.mock('@/plugins/supabaseClient', () => ({ supabase: {} }))

const i18n = () => createI18n({ legacy: false, locale: 'en', messages: { en } })
const row = (o: object) => ({ id: 'c1', slug: 'ima-taiwan', name: 'IMA Taiwan', type: 'islamic_org', city: 'Taipei', campus: null, logo_url: null, ...o })

describe('Communities section on Home', () => {
  beforeEach(() => push.mockReset())

  it('lists every verified community and opens its page', async () => {
    vi.spyOn(EventsService, 'listVerifiedCommunities').mockResolvedValue([row({}), row({ id: 'c2', slug: 'ntu-msa', name: 'NTU MSA', type: 'student_association', campus: 'NTU' })] as never)
    const w = mount(HomeCommunitiesRow, { global: { plugins: [i18n()] } })
    await flushPromises()
    expect(w.findAll('button.item')).toHaveLength(2)
    expect(w.text()).toContain('Islamic organization')
    expect(w.text()).toContain('NTU')
    await w.find('[data-testid="home-community-ntu-msa"]').trigger('click')
    expect(push).toHaveBeenCalledWith('/community/ntu-msa')
  })

  it('stays hidden when there are none, or when loading fails', async () => {
    const spy = vi.spyOn(EventsService, 'listVerifiedCommunities').mockResolvedValue([])
    expect(mount(HomeCommunitiesRow, { global: { plugins: [i18n()] } }).find('[data-testid="home-communities-row"]').exists()).toBe(false)
    spy.mockRejectedValue(new Error('offline'))
    const w = mount(HomeCommunitiesRow, { global: { plugins: [i18n()] } })
    await flushPromises()
    expect(w.find('[data-testid="home-communities-row"]').exists()).toBe(false)
  })
})
