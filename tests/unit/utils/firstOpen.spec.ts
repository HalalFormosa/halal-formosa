import { describe, it, expect, beforeEach, vi } from 'vitest'

function stubStorage(initial: Record<string, string>) {
    const store: Record<string, string> = { ...initial }
    vi.stubGlobal('localStorage', {
        get length() { return Object.keys(store).length },
        getItem: (k: string) => (k in store ? store[k] : null),
        setItem: (k: string, v: string) => { store[k] = v },
        removeItem: (k: string) => { delete store[k] },
    })
    return store
}

async function load() {
    vi.resetModules()
    return import('@/utils/firstOpen')
}

describe('firstOpen', () => {
    beforeEach(() => {
        vi.unstubAllGlobals()
    })

    it('a brand-new install (empty storage) records now and hides older announcements', async () => {
        const store = stubStorage({})
        const { getFirstOpenAt, isOlderThanInstall } = await load()
        expect(getFirstOpenAt()).toBeGreaterThan(0)
        expect(store['hf_first_open_at']).toBe(String(getFirstOpenAt()))
        expect(isOlderThanInstall('2025-11-20T00:00:00Z')).toBe(true)
        expect(isOlderThanInstall(new Date(Date.now() + 60_000).toISOString())).toBe(false)
    })

    it('an install from before this release keeps seeing announcements', async () => {
        const store = stubStorage({ last_dismissed_announcement: 'abc' })
        const { getFirstOpenAt, isOlderThanInstall } = await load()
        expect(getFirstOpenAt()).toBe(0)
        expect(store['hf_first_open_at']).toBe('0')
        expect(isOlderThanInstall('2025-11-20T00:00:00Z')).toBe(false)
    })

    it('reuses the stored first-open time on later opens', async () => {
        stubStorage({ hf_first_open_at: '1700000000000' })
        const { getFirstOpenAt, isOlderThanInstall } = await load()
        expect(getFirstOpenAt()).toBe(1700000000000)
        expect(isOlderThanInstall('2023-01-01T00:00:00Z')).toBe(true)
        expect(isOlderThanInstall('2024-01-01T00:00:00Z')).toBe(false)
    })

    it('treats a missing or bad date as not old', async () => {
        stubStorage({})
        const { isOlderThanInstall } = await load()
        expect(isOlderThanInstall(null)).toBe(false)
        expect(isOlderThanInstall('not a date')).toBe(false)
    })
})
