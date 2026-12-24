import { describe, it, expect, vi } from 'vitest'
import { shallowMount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import en from '@/locales/en.json'
import EventStripCard from '@/components/events/EventStripCard.vue'
import ExploreEventsSheet from '@/components/events/ExploreEventsSheet.vue'

vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }) }))

// Local times, listed in start order as the page gets them
const event = (id: string, day: number, hour: number) => ({ id, title: id, starts_at: new Date(2027, 1, day, hour).toISOString(), ends_at: new Date(2027, 1, day, hour + 1).toISOString(), community: { id: 'c', name: 'c' } }) as any
const events = [event('far', 18, 17), event('unknown', 18, 18), event('near', 18, 19), event('nextDay', 19, 9)]
const km: Record<string, number | undefined> = { far: 200, near: 2, nextDay: 0.5 }
const order = (props: object) => shallowMount(ExploreEventsSheet, {
  props: { events, loading: false, failed: false, filtered: false, ...props },
  global: { plugins: [createI18n({ legacy: false, locale: 'en', messages: { en }, missingWarn: false, fallbackWarn: false })] },
}).findAllComponents(EventStripCard).map(c => c.props('event').id)

describe('events on the same day', () => {
  it('lists the nearest first, unknown distances last, and keeps the days in order', () => {
    expect(order({ distanceTo: (e: any) => km[e.id] })).toEqual(['near', 'far', 'unknown', 'nextDay'])
  })

  it('stays in time order without a location', () => {
    expect(order({ distanceTo: () => undefined })).toEqual(['far', 'unknown', 'near', 'nextDay'])
  })
})
