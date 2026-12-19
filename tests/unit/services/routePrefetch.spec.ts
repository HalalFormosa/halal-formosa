import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createRouter, createMemoryHistory, type Router } from 'vue-router'
import { defineComponent } from 'vue'

vi.mock('@/composables/useDefaultScanMethod', () => ({ defaultScanMethod: { value: 'ask' } }))
vi.mock('@/utils/liveScanPlatform', () => ({ isLiveVerdictSupported: () => false }))

import { nextPagePaths, scheduleRoutePrefetch } from '@/services/routePrefetch'

const Comp = defineComponent({ render: () => null })

/** A lazy route component whose chunk "loads" when the test says so. */
function lazy(name: string, log: string[]) {
  let release!: () => void
  const gate = new Promise<void>((r) => { release = r })
  const loader = vi.fn(async () => {
    log.push(`start ${name}`)
    await gate
    log.push(`done ${name}`)
    return { default: Comp }
  })
  return { loader, release }
}

// Let timers due now and the promise chains behind them run.
const flush = async () => {
  for (let i = 0; i < 5; i++) {
    await vi.advanceTimersByTimeAsync(0)
    for (let j = 0; j < 20; j++) await Promise.resolve()
  }
}
const idle = (cb: () => void) => { setTimeout(cb, 0) }

describe('scheduleRoutePrefetch', () => {
  let log: string[]
  let a: ReturnType<typeof lazy>, b: ReturnType<typeof lazy>, c: ReturnType<typeof lazy>
  let router: Router

  beforeEach(async () => {
    vi.useFakeTimers()
    log = []
    a = lazy('a', log); b = lazy('b', log); c = lazy('c', log)
    router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', component: Comp },
        { path: '/a/:id', component: a.loader },
        { path: '/b', component: b.loader },
        { path: '/c', component: c.loader },
      ],
    })
    await router.push('/')
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('waits for the delay, then loads one page at a time in order', async () => {
    scheduleRoutePrefetch(router, ['/a/0', '/b', '/c'], { delayMs: 4000, settleMs: 0, idle })
    await vi.advanceTimersByTimeAsync(3999)
    expect(log).toEqual([])

    await vi.advanceTimersByTimeAsync(10)
    await flush()
    expect(log).toEqual(['start a'])          // b has not started while a is loading

    a.release(); await flush()
    expect(log).toEqual(['start a', 'done a', 'start b'])

    b.release(); await flush()
    c.release(); await flush()
    expect(log).toEqual(['start a', 'done a', 'start b', 'done b', 'start c', 'done c'])
  })

  it('does not load a page again once it is loaded', async () => {
    a.release(); b.release(); c.release()
    await router.push('/b')                   // user already opened /b
    expect(b.loader).toHaveBeenCalledTimes(1)
    scheduleRoutePrefetch(router, ['/a/0', '/b'], { delayMs: 0, settleMs: 0, idle })
    await vi.advanceTimersByTimeAsync(100)
    expect(a.loader).toHaveBeenCalledTimes(1)
    expect(b.loader).toHaveBeenCalledTimes(1)
  })

  it('holds off while a navigation runs and for settleMs after it', async () => {
    b.release(); c.release()
    scheduleRoutePrefetch(router, ['/b'], { delayMs: 1000, settleMs: 1500, idle })
    // The user taps /a just before the prefetch would start; its chunk is slow.
    const nav = router.push('/a/1')
    await vi.advanceTimersByTimeAsync(3000)
    expect(b.loader).not.toHaveBeenCalled()   // navigation still running

    a.release(); await nav
    await vi.advanceTimersByTimeAsync(1400)
    expect(b.loader).not.toHaveBeenCalled()   // new screen still settling
    await vi.advanceTimersByTimeAsync(200)
    expect(b.loader).toHaveBeenCalledTimes(1)
  })

  it('keeps going when a chunk fails to load', async () => {
    const failing = vi.fn(() => Promise.reject(new Error('offline')))
    router.addRoute({ path: '/x', component: failing })
    b.release()
    scheduleRoutePrefetch(router, ['/x', '/nope/unknown', '/b'], { delayMs: 0, settleMs: 0, idle })
    await vi.advanceTimersByTimeAsync(100)
    expect(failing).toHaveBeenCalledTimes(1)
    expect(b.loader).toHaveBeenCalledTimes(1)
  })

  it('does nothing when the device asks to save data', async () => {
    vi.stubGlobal('navigator', { ...navigator, connection: { saveData: true }, onLine: true })
    scheduleRoutePrefetch(router, ['/b'], { delayMs: 0, settleMs: 0, idle })
    await vi.advanceTimersByTimeAsync(10000)
    expect(b.loader).not.toHaveBeenCalled()
  })

  it('stops when told to', async () => {
    const stop = scheduleRoutePrefetch(router, ['/b'], { delayMs: 1000, settleMs: 0, idle })
    stop()
    await vi.advanceTimersByTimeAsync(10000)
    expect(b.loader).not.toHaveBeenCalled()
  })
})

describe('nextPagePaths', () => {
  it('covers details, scan, profile and the other tabs', () => {
    expect(nextPagePaths('ask', false)).toEqual(
      ['/place/0', '/item/0', '/scan', '/scan/barcode', '/profile', '/home', '/trip', '/store'])
  })

  it('loads the scan screen a remembered method goes straight to', () => {
    expect(nextPagePaths('auto', true)).toContain('/scan/auto')
    expect(nextPagePaths('live', true)).toContain('/scan/live')
    // No Live Scan plugin (web build): /scan stays on the picker page.
    expect(nextPagePaths('live', false)).toContain('/scan')
    expect(nextPagePaths('camera', true)).toContain('/scan')
  })
})
