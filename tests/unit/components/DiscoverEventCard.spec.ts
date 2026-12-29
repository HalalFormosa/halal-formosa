import { describe, it, expect, vi } from 'vitest'
import { shallowMount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import en from '@/locales/en.json'
import DiscoverEventCard from '@/components/discover/DiscoverEventCard.vue'

const push = vi.hoisted(() => vi.fn())
vi.mock('vue-router', () => ({ useRouter: () => ({ push }) }))
vi.mock('@/services/EventsService', () => ({ EventsService: { coverUrl: (p: string) => p } }))
vi.mock('@/services/ActivityLogService', () => ({ ActivityLogService: { log: vi.fn() } }))

const i18n = createI18n({ legacy: false, locale: 'en', messages: { en }, missingWarn: false, fallbackWarn: false })
const card = (start: Date) => shallowMount(DiscoverEventCard, {
  props: { event: { id: 'e1', title: 'Night gathering', starts_at: start.toISOString(), ends_at: new Date(start.getTime() + 3600000).toISOString(), venue_text: 'Musalla, Da’an', cover_path: null, community: { name: 'MSA' }, sponsor: null } as any },
  global: { plugins: [i18n], stubs: { EventCover: false } },
})

describe('DiscoverEventCard', () => {
  it('says what, when, where and who, and marks a running event', () => {
    const text = card(new Date(Date.now() - 600000)).text()
    for (const part of ['Night gathering', 'Musalla', 'MSA', i18n.global.t('events.member.liveBadge')]) expect(text).toContain(part)
  })

  it('opens the event page', async () => {
    const w = card(new Date(Date.now() + 3 * 86400000))
    expect(w.text()).toContain(i18n.global.t('events.community.upcoming'))
    await w.find('[data-testid="discover-event-open"]').trigger('click')
    expect(push).toHaveBeenCalledWith('/event/e1')
  })
})
