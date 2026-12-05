import { beforeEach, describe, it, expect } from 'vitest'
import { getFirstOpenAt, markAsNewInstall } from './firstOpen'
import { readTourState, skipTour, TOUR_STORAGE_KEY } from './tourState'
import { readTabTour, skipTabTour, TAB_TOUR_KEY } from './tabTourState'

beforeEach(() => localStorage.clear())

describe('markAsNewInstall (admin reset)', () => {
    it('makes this device count as a new install that just opened the app', () => {
        const now = 1_800_000_000_000
        markAsNewInstall(now)
        expect(getFirstOpenAt()).toBe(now)
    })

    it('brings back a tour that was skipped, starting at the first step', () => {
        skipTour()
        expect(readTourState(0)).toEqual({ status: 'skipped' })
        markAsNewInstall(1_800_000_000_000)
        expect(localStorage.getItem(TOUR_STORAGE_KEY)).toBeNull()
        expect(readTourState(getFirstOpenAt())).toEqual({ status: 'active', step: 'home-scan' })
    })

    it('brings back skipped tab tutorials, each at its first step', () => {
        const now = 1_800_000_000_000
        markAsNewInstall(now)
        skipTabTour('store')
        expect(readTabTour('store', getFirstOpenAt())).toEqual({ status: 'skipped' })
        markAsNewInstall(now + 1000)
        expect(localStorage.getItem(TAB_TOUR_KEY)).toBeNull()
        for (const tab of ['search', 'explore', 'trip', 'store'] as const) {
            expect(readTabTour(tab, getFirstOpenAt())).toEqual({ status: 'active', step: 0 })
        }
    })

    it('does not throw when storage is unavailable', () => {
        const original = Storage.prototype.setItem
        Storage.prototype.setItem = () => { throw new Error('denied') }
        try {
            expect(() => markAsNewInstall()).not.toThrow()
        } finally {
            Storage.prototype.setItem = original
        }
    })
})
