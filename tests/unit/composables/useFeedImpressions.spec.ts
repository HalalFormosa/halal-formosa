import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => false } }))
vi.mock('@capacitor/app', () => ({ App: { addListener: vi.fn() } }))
const enabled = vi.fn()
const record = vi.fn()
vi.mock('@/services/DiscoverService', () => ({
  isImpressionsEnabled: () => enabled(),
  recordFeedImpressions: (...a: unknown[]) => { record(...a); return Promise.resolve() },
}))

let cb: IntersectionObserverCallback
class FakeIO {
  constructor(c: IntersectionObserverCallback) { cb = c }
  observe() {} unobserve() {} disconnect() {}
}
vi.stubGlobal('IntersectionObserver', FakeIO)

import { useFeedImpressions, resetImpressionsState } from '@/composables/useFeedImpressions'

const see = (el: Element, ratio: number) => cb([{ target: el, isIntersecting: ratio > 0, intersectionRatio: ratio } as IntersectionObserverEntry], {} as IntersectionObserver)
const tick = (ms: number) => vi.advanceTimersByTimeAsync(ms)

beforeEach(() => { vi.useFakeTimers(); record.mockReset(); enabled.mockReset(); enabled.mockResolvedValue(true); resetImpressionsState() })
afterEach(() => vi.useRealTimers())

describe('useFeedImpressions', () => {
  it('flag off: nothing is ever sent', async () => {
    enabled.mockResolvedValue(false)
    const imp = useFeedImpressions('discover_feed')
    await imp.observe(document.createElement('div'), 'p1')
    await tick(60_000); await imp.flush()
    expect(record).not.toHaveBeenCalled()
  })

  it('1 s visible is queued and sent at 30 s', async () => {
    const imp = useFeedImpressions('discover_feed'); const el = document.createElement('div')
    await imp.observe(el, 'p1'); see(el, 0.8)
    await tick(1000); expect(record).not.toHaveBeenCalled()
    await tick(30_000); expect(record).toHaveBeenCalledWith(['p1'], 'discover_feed')
  })

  it('900 ms then hidden is not queued', async () => {
    const imp = useFeedImpressions('discover_feed'); const el = document.createElement('div')
    await imp.observe(el, 'p1'); see(el, 0.8); await tick(900); see(el, 0)
    await tick(2000); await imp.flush()
    expect(record).not.toHaveBeenCalled()
  })

  it('the same product is sent once', async () => {
    const imp = useFeedImpressions('discover_feed'); const a = document.createElement('div'); const b = document.createElement('div')
    await imp.observe(a, 'p1'); await imp.observe(b, 'p1')
    see(a, 1); await tick(1000); see(a, 0); see(b, 1); await tick(1000); await imp.flush()
    expect(record).toHaveBeenCalledTimes(1)
    expect(record.mock.calls[0][0]).toEqual(['p1'])
  })

  it('230 queued go out as 100 + 100 + 30', async () => {
    const imp = useFeedImpressions('discover_feed')
    for (let i = 0; i < 230; i++) { const el = document.createElement('div'); await imp.observe(el, 'p' + i); see(el, 1) }
    await tick(1000); await imp.flush()
    expect(record.mock.calls.map((c) => (c[0] as string[]).length)).toEqual([100, 100, 30])
  })

  it('going to the background flushes immediately', async () => {
    const imp = useFeedImpressions('discover_feed'); const el = document.createElement('div')
    await imp.observe(el, 'p1'); see(el, 1); await tick(1000)
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
    document.dispatchEvent(new Event('visibilitychange')); await tick(0)
    expect(record).toHaveBeenCalledTimes(1)
  })
})
