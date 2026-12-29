import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'

vi.mock('vue-i18n', async (original) => ({ ...(await original<typeof import('vue-i18n')>()), useI18n: () => ({ t: (k: string) => k }) }))
const push = vi.fn()
vi.mock('vue-router', () => ({ useRouter: () => ({ push }) }))
vi.mock('@ionic/vue', () => ({ IonButton: { template: '<button class="retry-btn"><slot/></button>' }, IonInfiniteScroll: { name: 'IonInfiniteScroll', emits: ['ionInfinite'], props: ['disabled'], template: '<div class="inf" :data-disabled="disabled"><slot/></div>' }, IonInfiniteScrollContent: { template: '<i/>' }, toastController: { create: vi.fn() }, actionSheetController: { create: vi.fn() } }))
const reels = vi.hoisted(() => ({ list: [] as any[] }))
vi.mock('@/composables/useRecentReels', async () => {
  const { ref } = await import('vue')
  return { useRecentReels: () => { const r = ref<any[]>([]); return { reels: r, load: async () => { r.value = reels.list } } } }
})
vi.mock('@/components/discover/DiscoverReelCard.vue', () => ({ default: { props: ['reel'], template: '<div class="reel-stub">{{ reel.id }}</div>' } }))
const events = vi.hoisted(() => ({ list: [] as any[] }))
vi.mock('@/services/EventsService', () => ({ EventsService: { listEvents: async () => events.list, coverUrl: (p: string) => p } }))
vi.mock('@/components/discover/DiscoverEventCard.vue', () => ({ default: { props: ['event'], template: '<div class="event-stub">{{ event.id }}</div>' } }))
vi.mock('@capacitor/share', () => ({ Share: { share: vi.fn() } }))
const offers = vi.hoisted(() => ({ list: [] as any[] }))
vi.mock('@/services/OfferService', () => ({ OfferService: { getFeedOffers: async () => offers.list } }))
vi.mock('@/components/discover/DiscoverOfferCard.vue', () => ({ default: { props: ['offer'], template: '<div class="offer-stub">{{ offer.id }}</div>' } }))
vi.mock('@/plugins/supabaseClient', () => ({ supabase: { auth: { getSession: vi.fn().mockResolvedValue({ data: { session: null } }) } } }))
vi.mock('@/services/ActivityLogService', () => ({ ActivityLogService: { log: vi.fn() } }))
const fetchFeed = vi.fn()
vi.mock('@/services/DiscoverService', () => ({ DISCOVER_PAGE_SIZE: 20, fetchDiscoverFeed: (...a: unknown[]) => fetchFeed(...a), fetchDiscoverProgress: () => Promise.resolve({ seen: 12, total: 40 }), taipeiSeed: () => 20261209 }))
vi.mock('@/composables/useLoves', () => ({ useLoves: () => ({ seed: vi.fn(), stateOf: () => ({ loved: false, count: 0 }), toggle: vi.fn() }) }))
vi.mock('@/composables/useSavedItems', () => ({ useSavedItems: () => ({ seedSaved: vi.fn(), isSaved: () => false }) }))
vi.mock('@/composables/useDiscoveryQuest', () => ({ useDiscoveryQuest: () => ({ refresh: vi.fn(), progress: { value: { countToday: 0, milestonesHit: [] } } }) }))
vi.mock('@/composables/useFeedImpressions', () => ({ useFeedImpressions: () => ({ observe: vi.fn(), unobserve: vi.fn(), flush: vi.fn() }) }))

import DiscoverFeed from '@/components/discover/DiscoverFeed.vue'

const rows = (n: number, from = 0) => Array.from({ length: n }, (_, i) => ({ id: 'p' + (from + i), barcode: 'b' + (from + i), name: 'N' + (from + i), status: 'Halal' }))
const stubs = { DiscoverPostCard: { name: 'DiscoverPostCard', emits: ['save'], template: '<div class="card"/>' }, DiscoveryQuestChip: true, DiscoveryQuestSheet: true, DiscoverWhySheet: true, SaveProductSheet: true, HouseAdNativeCard: { template: '<div class="ad"/>' } }
const mountFeed = (adFree = false) => mount(DiscoverFeed, { props: { adFree }, global: { stubs } })

beforeEach(() => { fetchFeed.mockReset(); push.mockReset() })

describe('DiscoverFeed', () => {
  it('renders 20 cards and keeps infinite scroll on', async () => {
    fetchFeed.mockResolvedValue(rows(20))
    const w = mountFeed(true); await flushPromises()
    expect(w.findAll('.card')).toHaveLength(20)
    expect(fetchFeed).toHaveBeenCalledWith(0, 20261209, undefined)
    expect(w.find('.inf').attributes('data-disabled')).toBe('false')
  })

  it('tells the page whether it is on the first card, so only that one can be pulled to refresh', async () => {
    fetchFeed.mockResolvedValue(rows(20))
    const w = mountFeed(true); await flushPromises()
    const feed = w.find('.discover-feed')
    Object.defineProperty(feed.element, 'scrollTop', { value: 600, writable: true })
    await feed.trigger('scroll')
    ;(feed.element as HTMLElement).scrollTop = 0
    await feed.trigger('scroll')
    expect(w.emitted('at-top')).toEqual([[false], [true]])
  })

  it('a short page disables infinite scroll', async () => {
    fetchFeed.mockResolvedValue(rows(7))
    const w = mountFeed(true); await flushPromises()
    expect(w.find('.inf').attributes('data-disabled')).toBe('true')
  })

  it('infinite load asks for page 1 with the same seed', async () => {
    fetchFeed.mockResolvedValueOnce(rows(20)).mockResolvedValueOnce(rows(5, 20))
    const w = mountFeed(true); await flushPromises()
    const complete = vi.fn()
    w.findComponent({ name: 'IonInfiniteScroll' }).vm.$emit('ionInfinite', { target: { complete } })
    await flushPromises()
    expect(fetchFeed).toHaveBeenLastCalledWith(1, 20261209, undefined, expect.any(Array))
    expect(complete).toHaveBeenCalled()
    expect(w.findAll('.card')).toHaveLength(25)
  })

  it('first-page error shows retry, which refetches', async () => {
    fetchFeed.mockRejectedValueOnce(new Error('x')).mockResolvedValueOnce(rows(3))
    const w = mountFeed(true); await flushPromises()
    expect(w.text()).toContain('discover.feed.error')
    await w.find('.retry-btn').trigger('click'); await flushPromises()
    expect(fetchFeed).toHaveBeenCalledTimes(2)
    expect(w.findAll('.card')).toHaveLength(3)
  })

  it("puts a What's New post after the 4th product, then every 12th, but not while filtering", async () => {
    reels.list = [{ id: 'r1' }, { id: 'r2' }, { id: 'r3' }]
    Element.prototype.scrollTo = vi.fn()
    fetchFeed.mockResolvedValue(rows(20))
    const w = mountFeed(true); await flushPromises()
    expect(w.findAll('.reel-stub').map((r) => r.text())).toEqual(['r1', 'r2'])
    const order = w.findAll('.card, .reel-stub').map((e) => e.classes()[0])
    expect([order.indexOf('reel-stub'), order.lastIndexOf('reel-stub')]).toEqual([4, 17])
    await w.setProps({ filters: { statuses: ['Halal'] } as any }); await flushPromises()
    expect(w.findAll('.reel-stub')).toHaveLength(0)
    reels.list = []
  })

  it('donors see no ads; others get one after every 6th post', async () => {
    fetchFeed.mockResolvedValue(rows(12))
    expect((await (async () => { const w = mountFeed(true); await flushPromises(); return w })()).findAll('.ad')).toHaveLength(0)
    const w2 = mountFeed(false); await flushPromises()
    expect(w2.findAll('.ad')).toHaveLength(2)
  })

  it('a guest tapping Save is sent to sign in', async () => {
    fetchFeed.mockResolvedValue(rows(2))
    const w = mountFeed(true); await flushPromises()
    w.findComponent({ name: 'DiscoverPostCard' }).vm.$emit('save', rows(1)[0])
    await flushPromises()
    expect(push).toHaveBeenCalledWith('/login?redirect=/search')
  })

  const event = (id: string, days: number, over: object = {}) => {
    const start = new Date(Date.now() + days * 86400000)
    return { id, title: id, starts_at: start.toISOString(), ends_at: new Date(start.getTime() + 3600000).toISOString(), is_weekly: false, community: { id: 'c', name: 'C' }, ...over }
  }

  it('shows upcoming events between products, the soonest first, but not while filtering', async () => {
    events.list = [event('later', 6), event('soon', 1), event('middle', 3)]
    Element.prototype.scrollTo = vi.fn()
    fetchFeed.mockResolvedValue(rows(20))
    const w = mountFeed(); await flushPromises()
    for (let i = 0; i < 20; i++) await flushPromises()
    expect(w.findAll('.event-stub').map((e) => e.text())).toEqual(['soon', 'middle'])
    const order = w.findAll('.card, .event-stub, .reel-stub, .ad').map((e) => e.classes()[0])
    expect(order.indexOf('event-stub')).toBe(2)
    order.forEach((c, i) => { if (c === 'event-stub') expect([order[i - 1], order[i + 1]]).toEqual(['card', 'card']) })
    await w.setProps({ filters: { statuses: ['Halal'] } as any }); await flushPromises()
    expect(w.findAll('.event-stub')).toHaveLength(0)
    events.list = []
  })

  it('still shows an event when there are only a few products, and a weekly one only once', async () => {
    events.list = [event('a', 1, { title: 'halaqah', is_weekly: true }), event('b', 8, { title: 'halaqah', is_weekly: true })]
    fetchFeed.mockResolvedValue(rows(20))
    const w = mountFeed(true); await flushPromises()
    expect(w.findAll('.event-stub').map((e) => e.text())).toEqual(['a'])
    events.list = []
  })
})

describe('Gold partner offers in the feed', () => {
  beforeEach(() => { offers.list = []; reels.list = []; events.list = [] })
  // What follows each product: 'o' offer, 'e' event, 'r' reel, 'a' ad.
  const extrasAfter = async (props: Record<string, unknown> = {}) => {
    fetchFeed.mockResolvedValue(rows(26))
    const w = mount(DiscoverFeed, { props: { adFree: false, ...props }, global: { stubs } }); await flushPromises()
    const seq = w.findAll('.card, .offer-stub, .event-stub, .reel-stub, .ad').map(e => e.classes()[0])
    const found: Record<number, string[]> = {}
    let product = 0
    for (const c of seq) { if (c === 'card') product++; else (found[product] ??= []).push(c) }
    return found
  }

  it('comes after the first product, then every 12th, taking turns', async () => {
    offers.list = [{ id: 'one' }, { id: 'two' }]
    fetchFeed.mockResolvedValue(rows(26))
    const w = mount(DiscoverFeed, { props: { adFree: true }, global: { stubs } }); await flushPromises()
    expect(w.findAll('.offer-stub').map(e => e.text())).toEqual(['one', 'two', 'one'])
    const found = await extrasAfter({ adFree: true })
    expect(Object.keys(found).map(Number).filter(k => found[k].includes('offer-stub'))).toEqual([1, 13, 25])
  })

  it('is never stacked with an event, a reel or an ad', async () => {
    offers.list = [{ id: 'one' }]
    events.list = [1, 2, 3].map(id => ({ id, starts_at: '2099-01-01T00:00:00Z', community: {} }))
    reels.list = [1, 2, 3].map(id => ({ id }))
    const found = await extrasAfter()
    expect(Object.values(found).every(extras => extras.length === 1)).toBe(true)
  })

  it('stays out while filtering', async () => {
    offers.list = [{ id: 'one' }]
    const found = await extrasAfter({ filters: { statuses: ['Halal'], categoryIds: [], storeIds: [], sort: 'recent' } })
    expect(Object.values(found).flat()).not.toContain('offer-stub')
  })
})
