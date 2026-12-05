import { describe, it, expect, vi } from 'vitest'

vi.mock('@/utils/offlineFeedback', () => ({ notifyFetchError: vi.fn() }))

import { useHomeData } from '@/composables/useHomeData'

describe('useHomeData.withCache', () => {
    it('shares one fetch between callers while it is on its way', async () => {
        const { withCache, clearCache } = useHomeData()
        clearCache()
        let resolve!: (v: string[]) => void
        const fetcher = vi.fn(() => new Promise<string[]>(r => { resolve = r }))

        const a = withCache('k-inflight', fetcher)
        const b = withCache('k-inflight', fetcher)
        resolve(['x'])

        expect(await a).toEqual(['x'])
        expect(await b).toEqual(['x'])
        expect(fetcher).toHaveBeenCalledTimes(1)

        // Cached afterwards, and a fresh fetch is allowed once the cache is cleared.
        expect(await withCache('k-inflight', fetcher)).toEqual(['x'])
        expect(fetcher).toHaveBeenCalledTimes(1)
        clearCache('k-inflight')
        const again = withCache('k-inflight', fetcher)
        resolve(['y'])
        expect(await again).toEqual(['y'])
        expect(fetcher).toHaveBeenCalledTimes(2)
    })

    it('lets a failed fetch be retried and falls back to the last data', async () => {
        const { withCache, clearCache } = useHomeData()
        clearCache()
        const failing = vi.fn().mockRejectedValue(new Error('offline'))
        expect(await withCache('k-fail', failing)).toBeNull()
        expect(await withCache('k-fail', failing)).toBeNull()
        expect(failing).toHaveBeenCalledTimes(2)
    })
})
