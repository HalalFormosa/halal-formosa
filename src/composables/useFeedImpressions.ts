import { onBeforeUnmount } from 'vue'
import { Capacitor } from '@capacitor/core'
import { App as CapApp } from '@capacitor/app'
import { isImpressionsEnabled, recordFeedImpressions } from '@/services/DiscoverService'
import type { FeedSurface } from '@/types/Discover'

const VISIBLE_RATIO = 0.5
const VISIBLE_MS = 1000
const FLUSH_MS = 30_000
const MAX_IDS = 100

// Once per product per app session, shared by every surface.
const counted = new Set<string>()

export function resetImpressionsState() { counted.clear() }

/**
 * Counts a product as seen once it has been at least half visible for a second. Does nothing while the owner's
 * `discover_impressions_enabled` flag is off. Batched, so a long scroll costs a handful of requests.
 */
export function useFeedImpressions(surface: FeedSurface) {
  const queue: string[] = []
  const idOf = new WeakMap<Element, string>()
  const timers = new Map<Element, ReturnType<typeof setTimeout>>()
  let observer: IntersectionObserver | null = null
  let flushTimer: ReturnType<typeof setInterval> | null = null
  let enabled: boolean | null = null

  async function flush(): Promise<void> {
    if (!queue.length) return
    const ids = queue.splice(0, queue.length)
    for (let i = 0; i < ids.length; i += MAX_IDS) await recordFeedImpressions(ids.slice(i, i + MAX_IDS), surface)
  }

  function onVisibility() { if (document.visibilityState === 'hidden') void flush() }

  function ensureStarted() {
    if (observer) return
    observer = new IntersectionObserver((entries) => {
      for (const e of entries) {
        const el = e.target
        const id = idOf.get(el)
        if (!id) continue
        if (e.isIntersecting && e.intersectionRatio >= VISIBLE_RATIO) {
          if (timers.has(el) || counted.has(id)) continue
          timers.set(el, setTimeout(() => {
            timers.delete(el)
            if (counted.has(id)) return
            counted.add(id)
            queue.push(id)
          }, VISIBLE_MS))
        } else if (timers.has(el)) {
          clearTimeout(timers.get(el)!)
          timers.delete(el)
        }
      }
    }, { threshold: [VISIBLE_RATIO] })
    flushTimer = setInterval(() => { void flush() }, FLUSH_MS)
    document.addEventListener('visibilitychange', onVisibility)
    if (Capacitor.isNativePlatform()) CapApp.addListener('pause', () => { void flush() })
  }

  async function observe(el: Element, productId: string): Promise<void> {
    if (enabled === null) enabled = await isImpressionsEnabled()
    if (!enabled) return
    ensureStarted()
    idOf.set(el, productId)
    observer!.observe(el)
  }

  function unobserve(el: Element) {
    observer?.unobserve(el)
    if (timers.has(el)) { clearTimeout(timers.get(el)!); timers.delete(el) }
  }

  onBeforeUnmount(() => {
    void flush()
    observer?.disconnect()
    timers.forEach(clearTimeout)
    if (flushTimer) clearInterval(flushTimer)
    document.removeEventListener('visibilitychange', onVisibility)
  })

  return { observe, unobserve, flush }
}
