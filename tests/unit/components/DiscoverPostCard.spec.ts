import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (k: string, p?: Record<string, string>) => (p ? `${k}|${Object.values(p).join(',')}` : k), te: () => false }) }))
const toggle = vi.fn()
const stateOf = vi.fn(() => ({ loved: false, count: 0 }))
vi.mock('@/composables/useLoves', () => ({ useLoves: () => ({ toggle, stateOf, seed: vi.fn() }) }))
vi.mock('@/composables/useSavedItems', () => ({ useSavedItems: () => ({ isSaved: () => false }) }))

import DiscoverPostCard from '@/components/discover/DiscoverPostCard.vue'
import type { DiscoverPost } from '@/types/Discover'

const post = (over: Partial<DiscoverPost> = {}): DiscoverPost => ({
  id: 'p1', barcode: '123', name: 'Matcha wafer', status: 'Syubhah',
  photoFrontUrl: 'https://x.supabase.co/storage/v1/object/public/product-images/abc/front.jpg',
  categoryName: 'Snacks', partnerTier: null, loveCount: 3, viewCount: 1, createdAt: '2026-12-01T00:00:00Z',
  storeNames: ['7-Eleven'], contributorName: null, contributorIsAlias: false, viewerLoved: false, viewerSaved: false, ...over,
})
const mountIt = (p: DiscoverPost, props: Record<string, unknown> = {}) =>
  mount(DiscoverPostCard, { props: { post: p, ...props }, global: { stubs: { LoveButton: true, IonIcon: true } } })

beforeEach(() => { vi.useFakeTimers(); toggle.mockReset(); localStorage.clear() })
afterEach(() => vi.useRealTimers())

describe('DiscoverPostCard', () => {
  it('a single tap on the photo opens the product after 300 ms', async () => {
    const w = mountIt(post())
    await w.find('.post-photo').trigger('click')
    expect(w.emitted('open')).toBeUndefined()
    vi.advanceTimersByTime(300)
    expect(w.emitted('open')).toHaveLength(1)
    expect(toggle).not.toHaveBeenCalled()
  })

  it('a double tap loves (never unloves) and does not open', async () => {
    const w = mountIt(post())
    await w.find('.post-photo').trigger('click')
    await w.find('.post-photo').trigger('click')
    vi.advanceTimersByTime(500)
    expect(toggle).toHaveBeenCalledWith('p1', 'feed', { forceLove: true })
    expect(w.emitted('open')).toBeUndefined()
  })

  it('shows the verdict with its label text', () => {
    const w = mountIt(post({ status: 'Syubhah' }))
    expect(w.find('.verdict-pill').text()).toContain('search.status.Syubhah')
    expect(w.find('.verdict-pill').classes()).toContain('syubhah')
  })

  it('shows the store and contributor under each other; the contributor is absent when there is none', () => {
    const w = mountIt(post({ contributorName: 'Mochi', contributorIsAlias: true }))
    expect(w.find('.by-store').text()).toBe('@7-Eleven')
    expect(w.find('.by-user').text()).toBe('discover.post.addedBy|Mochi')
    expect(mountIt(post({ contributorName: null })).find('.by-user').exists()).toBe(false)
  })

  it('tapping the store, the contributor or the status pill tells the feed', async () => {
    const w = mountIt(post({ contributorName: 'Mochi' }))
    await w.find('.by-store').trigger('click')
    await w.find('.by-user').trigger('click')
    await w.find('.verdict-pill').trigger('click')
    expect(w.emitted('store')![0]).toEqual(['7-Eleven'])
    expect(w.emitted('contributor')).toHaveLength(1)
    expect(w.emitted('status')![0]).toEqual(['Syubhah'])
    expect(w.emitted('open')).toBeUndefined()
  })

  it('shows the description for a quick glance, and nothing when there is none', () => {
    expect(mountIt(post({ description: 'Wafer with matcha cream' })).find('.post-desc').text()).toBe('Wafer with matcha cream')
    expect(mountIt(post({ description: null })).find('.post-desc').exists()).toBe(false)
  })

  it('serves the stored front thumbnail', () => {
    const w = mountIt(post())
    expect(w.find('.post-photo img').attributes('src')).toMatch(/front_thumb\.jpg$/)
  })

  it('shows the double-tap hint only until the first love', async () => {
    const w = mountIt(post(), { showHint: true })
    expect(w.find('.post-hint').exists()).toBe(true)
    localStorage.setItem('discover_double_tap_hint_seen', '1')
    expect(mountIt(post(), { showHint: true }).find('.post-hint').exists()).toBe(false)
  })

  it('the right-hand rail has save, share and the ⋯ menu', async () => {
    const w = mountIt(post())
    const btns = w.findAll('.rail-btn')
    expect(btns).toHaveLength(3)
    await btns[0].trigger('click')
    await btns[1].trigger('click')
    await btns[2].trigger('click')
    expect(w.emitted('save')).toHaveLength(1)
    expect(w.emitted('share')).toHaveLength(1)
    expect(w.emitted('more')).toHaveLength(1)
  })

  it('shows how many people saved and shared it, and nothing at zero', () => {
    const w = mountIt(post({ saveCount: 1200, shareCount: 7 }))
    const counts = w.findAll('.rail-count').map((c) => c.text())
    expect(counts).toEqual(['1.2K', '7'])
    expect(mountIt(post({ saveCount: 0, shareCount: 0 })).find('.rail-count').exists()).toBe(false)
  })

  it('the card on screen slides from the front photo to the back photo by itself, until touched', async () => {
    vi.useFakeTimers()
    const scrollTo = vi.fn()
    const w = mountIt(post({ photoBackUrl: 'https://x/back.jpg' }), { active: true })
    const el = w.find('.slides').element as HTMLElement
    Object.defineProperty(el, 'clientWidth', { value: 300 })
    el.scrollTo = scrollTo as any
    vi.advanceTimersByTime(3600)
    expect(scrollTo).toHaveBeenCalledWith({ left: 300, behavior: 'smooth' })
    await w.find('.slides').trigger('pointerdown')
    vi.advanceTimersByTime(8000)
    expect(scrollTo).toHaveBeenCalledTimes(1)
    vi.useRealTimers()
  })

  it('does not slide a card with no back photo, or one that is not on screen', () => {
    vi.useFakeTimers()
    const w = mountIt(post({ photoBackUrl: null }), { active: true })
    const scrollTo = vi.fn()
    ;(w.find('.slides').element as any).scrollTo = scrollTo
    const idle = mountIt(post({ photoBackUrl: 'https://x/b.jpg' }), { active: false })
    ;(idle.find('.slides').element as any).scrollTo = scrollTo
    vi.advanceTimersByTime(8000)
    expect(scrollTo).not.toHaveBeenCalled()
    vi.useRealTimers()
  })

  it('"more" opens the whole description and the photo tap closes it again', async () => {
    const w = mountIt(post({ description: 'x '.repeat(200) }))
    ;(w.vm as any).canExpand = true
    await w.vm.$nextTick()
    await w.find('.more-btn').trigger('click')
    expect(w.find('.post-desc').classes()).not.toContain('clamped')
    expect(w.find('.scrim-full').exists()).toBe(true)
    await w.find('.post-photo').trigger('click')
    expect(w.find('.post-desc').classes()).toContain('clamped')
  })
})
