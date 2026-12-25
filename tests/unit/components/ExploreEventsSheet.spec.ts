import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { shallowMount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import ExploreEventsSheet from '@/components/events/ExploreEventsSheet.vue'
import type { EventListItem } from '@/types/Events'

// v-reveal makes its observer once, on first use, so the stubs stay for the whole file.
const observed: Element[] = []
vi.stubGlobal('IntersectionObserver', class { observe(el: Element) { observed.push(el) } unobserve() {} })
vi.stubGlobal('matchMedia', () => ({ matches: false }))
Element.prototype.animate ??= vi.fn()

const event = (id: string) => ({ id, title: id, starts_at: '2026-12-26T02:00:00Z' }) as unknown as EventListItem
const mountSheet = (full: boolean) => shallowMount(ExploreEventsSheet, {
  props: { events: [event('a'), event('b'), event('c')], loading: false, failed: false, filtered: false, full },
  global: { plugins: [createI18n({ legacy: false, locale: 'en', missingWarn: false, fallbackWarn: false, messages: { en: {} } })] },
})

describe('ExploreEventsSheet card animation', () => {
  beforeEach(() => { observed.length = 0 })
  afterAll(() => vi.unstubAllGlobals())

  it.each([['over the map', false], ['in list view', true]])('pops in each card like the place cards, %s', (_, full) => {
    const slides = mountSheet(full).findAll('.slide').map(s => s.element)
    expect(slides).toHaveLength(3)
    expect(observed).toEqual(slides)
  })
})
