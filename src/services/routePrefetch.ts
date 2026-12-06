import { loadRouteLocation, type Router } from 'vue-router'
import { defaultScanMethod } from '@/composables/useDefaultScanMethod'
import { isLiveVerdictSupported } from '@/utils/liveScanPlatform'
import { markOnce } from '@/utils/perfMarks'

/**
 * Pages people most often open next from the tabs, most likely first:
 * place cards (Home, Explore), product cards (Home, Search), the two scan
 * buttons, the profile avatar in every header, then the other tab roots.
 * Search and Explore are bundled with the app already. The ids are dummies:
 * only the route's component is loaded, never its data.
 */
export function nextPagePaths(
    scanMethod: string = defaultScanMethod.value,
    liveSupported: boolean = isLiveVerdictSupported(),
): string[] {
    // /scan forwards straight to Auto Capture or Live Scan when the user chose
    // "remember my choice" (see its beforeEnter in the router); load that screen.
    const scan = scanMethod === 'auto' ? '/scan/auto'
        : scanMethod === 'live' && liveSupported ? '/scan/live'
        : '/scan'
    return ['/place/0', '/item/0', scan, '/scan/barcode', '/profile', '/home', '/trip', '/store']
}

export interface RoutePrefetchOptions {
    /** Wait this long after launch before the first page. */
    delayMs?: number
    /** After any navigation, leave the new screen alone this long. */
    settleMs?: number
    /** Defaults to requestIdleCallback (setTimeout where missing). */
    idle?: (cb: () => void) => void
}

function defaultIdle(cb: () => void): void {
    const ric = (window as any).requestIdleCallback
    if (ric) ric(cb, { timeout: 5000 })
    else setTimeout(cb, 0)
}

function shouldSkip(): boolean {
    const nav = navigator as any
    if (nav.connection?.saveData) return true
    // Offline on the web build a chunk fetch would only fail.
    if (nav.onLine === false) return true
    return false
}

/**
 * Once the first screen has settled, load the code of the pages users are
 * likely to open next, one page at a time at idle moments, so their first tap
 * does not wait for the chunk to download, parse and run. Code only: no page
 * is mounted, so no data is fetched and no map is created.
 *
 * Never competes with what the user is doing: it waits for idle time, pauses
 * while a navigation is running and for `settleMs` after one, and skips when
 * the device asks to save data. Returns a function that stops it.
 */
export function scheduleRoutePrefetch(
    router: Router,
    paths: string[] = nextPagePaths(),
    opts: RoutePrefetchOptions = {},
): () => void {
    const { delayMs = 4000, settleMs = 1500, idle = defaultIdle } = opts
    if (shouldSkip()) return () => {}

    let stopped = false
    let navigating = false
    let lastNavEnd = 0
    let timer: ReturnType<typeof setTimeout> | undefined

    const removeBefore = router.beforeEach(() => { navigating = true })
    const removeAfter = router.afterEach(() => { navigating = false; lastNavEnd = Date.now() })
    const removeError = router.onError(() => { navigating = false; lastNavEnd = Date.now() })

    const stop = () => {
        if (stopped) return
        stopped = true
        if (timer) clearTimeout(timer)
        removeBefore(); removeAfter(); removeError()
    }

    // Resolves at an idle moment with no navigation running or just finished.
    const quietMoment = (): Promise<void> => new Promise((resolve) => {
        const check = () => {
            if (stopped) return resolve()
            const sinceNav = Date.now() - lastNavEnd
            if (navigating || sinceNav < settleMs) {
                timer = setTimeout(check, navigating ? 250 : settleMs - sinceNav)
                return
            }
            idle(() => {
                // A tap may have landed while we waited for idle time.
                if (!stopped && (navigating || Date.now() - lastNavEnd < settleMs)) check()
                else resolve()
            })
        }
        check()
    })

    const run = async () => {
        markOnce('prefetch:start')
        for (const path of paths) {
            await quietMoment()
            if (stopped) return
            try {
                const route = router.resolve(path)
                if (!route.matched.length) continue
                // No-op for a page that is already loaded (the router keeps the
                // loaded component on the route record).
                await loadRouteLocation(route)
            } catch {
                // Missing chunk or offline: the page just loads on tap as before.
            }
        }
        markOnce('prefetch:done')
        stop()
    }

    timer = setTimeout(() => { void run() }, delayMs)
    return stop
}
