import { describe, it, expect, vi } from 'vitest'
import { shallowMount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import en from '@/locales/en.json'
import EventCard from '@/components/events/EventCard.vue'
import EventStripCard from '@/components/events/EventStripCard.vue'
import ExploreEventsSheet from '@/components/events/ExploreEventsSheet.vue'

vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }) }))

const event = { id: 'a', title: 'Bazaar', category: 'other', venue_text: 'Mosque', starts_at: '2027-02-18T11:00:00Z', ends_at: '2027-02-18T12:00:00Z', community: { id: 'c1', name: 'IMA' } } as any
const i18n = createI18n({ legacy: false, locale: 'en', messages: { en }, missingWarn: false, fallbackWarn: false })
const card = (props: object) => shallowMount(EventCard, { props: { event, ...props }, global: { plugins: [i18n] } })

describe('distance on event cards', () => {
  it('shows it like the place cards do, on the list card and the map card', () => {
    const km = `1.23 ${i18n.global.t('ui.explore.km')}`
    expect(card({ distanceKm: 1.234 }).text()).toContain(km)
    expect(shallowMount(EventStripCard, { props: { event, distanceKm: 1.234 }, global: { plugins: [i18n] } }).text()).toContain(km)
  })

  it('shows nothing when the distance is unknown', () => {
    expect(card({}).find('[data-testid="card-distance"]').exists()).toBe(false)
  })

  it('the Explore list hands each card its distance', () => {
    const sheet = shallowMount(ExploreEventsSheet, {
      props: { events: [event], loading: false, failed: false, filtered: false, distanceTo: () => 2.5 },
      global: { plugins: [i18n] },
    })
    expect(sheet.findComponent(EventStripCard).props('distanceKm')).toBe(2.5)
  })
})
