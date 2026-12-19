import { beforeEach, afterEach, describe, it, expect, vi } from 'vitest'
import {
    TAB_TOUR_KEY,
    TAB_TOUR_STEP_COUNT,
    readTabTour,
    currentTabStep,
    advanceTabTour,
    skipTabTour,
    resetTabTours,
    isTabReplay,
    tabStepToShow,
    type TabId,
} from './tabTourState'

const TABS: TabId[] = ['search', 'explore', 'trip', 'store']

beforeEach(() => localStorage.clear())
afterEach(() => vi.restoreAllMocks())

describe('tab tour state', () => {
    it('starts every tab at step 0 on a new install', () => {
        for (const tab of TABS) expect(readTabTour(tab, 1)).toEqual({ status: 'active', step: 0 })
    })

    it('gives an old install no tab tour at all', () => {
        for (const tab of TABS) expect(readTabTour(tab, 0)).toEqual({ status: 'done' })
    })

    it('decides once: a later first-open value does not change what was stored', () => {
        readTabTour('search', 0)
        expect(readTabTour('explore', 1)).toEqual({ status: 'done' })
    })

    it('has three steps per tab', () => {
        for (const tab of TABS) expect(TAB_TOUR_STEP_COUNT[tab]).toBe(3)
    })

    it('advances one step at a time and ends after the last', () => {
        readTabTour('explore', 1)
        expect(advanceTabTour('explore', 0)).toEqual({ status: 'active', step: 1 })
        expect(advanceTabTour('explore', 1)).toEqual({ status: 'active', step: 2 })
        expect(advanceTabTour('explore', 2)).toEqual({ status: 'done' })
        expect(currentTabStep('explore', 1)).toBeNull()
    })

    it('ignores an advance from a step that is not current', () => {
        readTabTour('trip', 1)
        expect(advanceTabTour('trip', 2)).toEqual({ status: 'active', step: 0 })
    })

    it('keeps the tabs independent', () => {
        readTabTour('search', 1)
        advanceTabTour('search', 0)
        skipTabTour('store')
        expect(currentTabStep('search', 1)).toBe(1)
        expect(currentTabStep('explore', 1)).toBe(0)
        expect(readTabTour('store', 1)).toEqual({ status: 'skipped' })
    })

    it('skip is permanent for that tab only', () => {
        readTabTour('trip', 1)
        skipTabTour('trip')
        expect(readTabTour('trip', 1)).toEqual({ status: 'skipped' })
        expect(currentTabStep('trip', 1)).toBeNull()
        expect(currentTabStep('search', 1)).toBe(0)
    })

    it('reset brings every tab back to step 0 as a replay, even after skip or an old install', () => {
        readTabTour('search', 0)
        skipTabTour('search')
        resetTabTours()
        for (const tab of TABS) {
            expect(readTabTour(tab, 0)).toEqual({ status: 'active', step: 0, replay: true })
            expect(isTabReplay(tab)).toBe(true)
        }
    })

    it('a normal first run is not a replay, and a replay keeps its flag while advancing', () => {
        readTabTour('store', 1)
        expect(isTabReplay('store')).toBe(false)
        resetTabTours()
        expect(advanceTabTour('store', 0)).toEqual({ status: 'active', step: 1, replay: true })
    })

    it('treats unreadable stored data as done', () => {
        localStorage.setItem(TAB_TOUR_KEY, '{not json')
        expect(readTabTour('search', 1)).toEqual({ status: 'done' })
    })

    it('treats an out-of-range stored step as done', () => {
        localStorage.setItem(TAB_TOUR_KEY, JSON.stringify({ search: { status: 'active', step: 9 } }))
        expect(readTabTour('search', 1)).toEqual({ status: 'done' })
    })

    it('storage that throws gives done and never throws', () => {
        vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('denied') })
        vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('denied') })
        expect(readTabTour('search', 1)).toEqual({ status: 'done' })
        expect(currentTabStep('search', 1)).toBeNull()
        expect(() => resetTabTours()).not.toThrow()
        expect(() => skipTabTour('search')).not.toThrow()
        expect(isTabReplay('search')).toBe(false)
    })
})

describe('tabStepToShow', () => {
    const now = Date.parse('2026-12-05T00:00:00Z')
    const daysAgo = (d: number) => new Date(now - d * 86_400_000).toISOString()

    it('shows nothing until the screen is ready', () => {
        expect(tabStepToShow('search', { ready: false, firstOpenAt: 1, hasUser: false, now })).toBeNull()
    })

    it('shows the current step to a guest on a new install', () => {
        expect(tabStepToShow('search', { ready: true, firstOpenAt: 1, hasUser: false, now })).toBe(0)
    })

    it('shows the current step to an account up to 14 days old', () => {
        expect(tabStepToShow('trip', { ready: true, firstOpenAt: 1, hasUser: true, userCreatedAt: daysAgo(13), now })).toBe(0)
    })

    it('hides it from an older account, unless it is a replay', () => {
        const old = { ready: true, firstOpenAt: 1, hasUser: true, userCreatedAt: daysAgo(60), now }
        expect(tabStepToShow('trip', old)).toBeNull()
        resetTabTours()
        expect(tabStepToShow('trip', old)).toBe(0)
    })

    it('shows nothing once the tab is skipped or done', () => {
        readTabTour('store', 1)
        skipTabTour('store')
        expect(tabStepToShow('store', { ready: true, firstOpenAt: 1, hasUser: false, now })).toBeNull()
    })
})
