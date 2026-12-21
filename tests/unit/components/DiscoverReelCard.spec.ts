import { describe, it, expect, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import DiscoverReelCard from '@/components/discover/DiscoverReelCard.vue'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (k: string, p?: Record<string, string>) => (p ? `${k}|${Object.values(p).join(',')}` : k) }) }))
vi.mock('@ionic/vue', () => ({ IonIcon: { template: '<i />' } }))
vi.mock('@/services/ActivityLogService', () => ({ ActivityLogService: { log: vi.fn() } }))

let seen: (ratio: number) => void = () => {}
vi.stubGlobal('IntersectionObserver', class {
  constructor(cb: (e: { intersectionRatio: number }[]) => void) { seen = (r) => cb([{ intersectionRatio: r }]) }
  observe() {}
  disconnect() {}
})

const reel = {
  id: 'r1', caption: 'Bazaar this week', media_type: 'VIDEO', media_url: 'm.jpg', thumbnail_url: 't.jpg', video_url: 'v.mp4',
  permalink: 'https://ig/p', username: 'halalformosa', timestamp: '2026-12-08', platform: 'instagram' as const,
}

describe('DiscoverReelCard', () => {
  it('plays only while on screen, and only the first five seconds', async () => {
    const w = mount(DiscoverReelCard, { props: { reel } })
    expect(w.find('video').exists()).toBe(false)
    seen(1); await flushPromises()
    const video = w.find('video').element as HTMLVideoElement
    Object.defineProperty(video, 'currentTime', { value: 5.2, writable: true })
    await w.find('video').trigger('timeupdate')
    expect(video.currentTime).toBe(0)
    seen(0); await flushPromises()
    expect(w.find('video').exists()).toBe(false)
  })

  it('says when the post went up', () => {
    const w = mount(DiscoverReelCard, { props: { reel } })
    expect(w.find('time').attributes('datetime')).toBe('2026-12-08')
    expect(w.find('time').text()).toMatch(/ago|in /)
  })

  it('starts muted, and the sound button turns it on', async () => {
    const w = mount(DiscoverReelCard, { props: { reel } })
    seen(1); await flushPromises()
    const video = () => w.find('video').element as HTMLVideoElement
    expect(video().muted).toBe(true)
    await w.find('[data-testid="reel-sound"]').trigger('click')
    expect(video().muted).toBe(false)
  })

  it('opens each platform the post is on', async () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null)
    const w = mount(DiscoverReelCard, { props: { reel: { ...reel, isMultiPlatform: true, permalink_ig: 'https://ig/p', permalink_tt: 'https://tt/p' } } })
    await w.find('[data-testid="reel-open-tiktok"]').trigger('click')
    await w.find('[data-testid="reel-open-instagram"]').trigger('click')
    expect(open.mock.calls.map((c) => c[0])).toEqual(['https://tt/p', 'https://ig/p'])
  })

  it('keeps the cover when the video link has expired', async () => {
    const w = mount(DiscoverReelCard, { props: { reel } })
    seen(1); await flushPromises()
    await w.find('video').trigger('error')
    expect(w.find('video').exists()).toBe(false)
    expect(w.find('img').attributes('src')).toBe('t.jpg')
  })
})
