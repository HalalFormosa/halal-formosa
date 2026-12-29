import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, shallowMount, flushPromises } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import { defineComponent, h } from 'vue'
import en from '@/locales/en.json'
import EventStripCard from '@/components/events/EventStripCard.vue'
import { useExploreEvents } from '@/composables/useExploreEvents'

const push = vi.hoisted(() => vi.fn())
const list = vi.hoisted(() => [] as any[])
vi.mock('vue-router', () => ({ useRouter: () => ({ push }) }))
vi.mock('@/services/EventsService', () => ({ EventsService: { listEvents: async () => list, coverUrl: (p: string) => p } }))

const event = (id: string, over: object = {}) => ({
  id, title: id, category: 'other', starts_at: '2027-02-18T11:00:00Z', ends_at: '2027-02-18T12:00:00Z',
  lat: 25.0, lng: 121.5, community: { id: 'c1', name: 'IMA' }, ...over,
})

const map = { panTo: vi.fn(), panBy: vi.fn(), setZoom: vi.fn(), getZoom: vi.fn(() => 11), fitBounds: vi.fn(), getDiv: () => ({ clientHeight: 700, getBoundingClientRect: () => new DOMRect() }) }
const popup = { setContent: vi.fn(), open: vi.fn(), close: vi.fn(), addListener: vi.fn() }

async function explore() {
  let api!: ReturnType<typeof useExploreEvents>
  const lib = { AdvancedMarkerElement: class { map: unknown = null; content: unknown; constructor(o: any) { Object.assign(this, o) } addListener() {} } }
  const wrapper = mount(defineComponent({
    setup() {
      api = useExploreEvents(() => map as any, () => lib as any, () => 'en', () => ({ live: 'Now', today: 'Today', weekly: 'Weekly', category: (c) => c }))
      return () => h('div')
    },
  }))
  api.eventsMode.value = true
  await flushPromises()
  Object.values(map).forEach(f => (f as any).mockClear?.())
  return { api, wrapper }
}

describe('tapping an event card over the map', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    ;(globalThis as any).google = { maps: { InfoWindow: class { constructor() { return popup } }, LatLngBounds: class { extend() {} } } }
    push.mockClear()
    list.splice(0, list.length, event('a'), event('b', { lat: 24.1, lng: 120.6 }), event('nowhere', { lat: null, lng: null }))
  })
  afterEach(() => vi.useRealTimers())

  it('shows the pin, and never opens the event however often the card is tapped', async () => {
    const { api } = await explore()
    api.focus(list[0])
    api.focus(list[0])
    expect(map.panTo).toHaveBeenCalledTimes(2)
    expect(map.panTo).toHaveBeenCalledWith({ lat: 25.0, lng: 121.5 })
    expect(popup.open).toHaveBeenCalledTimes(1)
    expect(push).not.toHaveBeenCalled()
  })

  it('moves to another event', async () => {
    const { api } = await explore()
    api.focus(list[0])
    api.focus(list[1])
    expect(map.panTo).toHaveBeenLastCalledWith({ lat: 24.1, lng: 120.6 })
  })

  it('leaves the map alone for an event with no place on it', async () => {
    const { api } = await explore()
    api.focus(list[2])
    expect(map.panTo).not.toHaveBeenCalled()
    expect(push).not.toHaveBeenCalled()
  })

  it('on the card, only Details opens the event', async () => {
    const i18n = createI18n({ legacy: false, locale: 'en', messages: { en }, missingWarn: false, fallbackWarn: false })
    const focus = vi.fn()
    const card = shallowMount(EventStripCard, { props: { event: list[0], focus }, global: { plugins: [i18n], stubs: { IonButton: false } } })
    await card.trigger('click')
    expect(focus).toHaveBeenCalledWith(list[0])
    expect(push).not.toHaveBeenCalled()
    await card.find('[data-testid="card-details"]').trigger('click')
    expect(push).toHaveBeenCalledWith('/event/a')
    expect(focus).toHaveBeenCalledTimes(1)
  })
})
