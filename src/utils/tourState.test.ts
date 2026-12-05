import { beforeEach, afterEach, describe, it, expect, vi } from 'vitest'
import {
    readTourState,
    currentTourStep,
    advanceTour,
    skipTour,
    resetTour,
    isReplayTour,
    isRecentAccount,
} from './tourState'

beforeEach(() => localStorage.clear())
afterEach(() => vi.restoreAllMocks())

describe('tour state', () => {
    it('starts for a new install', () => {
        expect(readTourState(1)).toEqual({ status: 'active', step: 'home-scan' })
    })

    it('never starts for an old install', () => {
        expect(readTourState(0)).toEqual({ status: 'done' })
        expect(readTourState(1)).toEqual({ status: 'done' })
    })

    it('advance moves one step and ends', () => {
        readTourState(1)
        expect(advanceTour('home-scan')).toEqual({ status: 'active', step: 'scan-photo' })
        expect(advanceTour('scan-photo')).toEqual({ status: 'active', step: 'verdict-colors' })
        expect(advanceTour('verdict-colors')).toEqual({ status: 'done' })
    })

    it('advance ignores a step that is not current', () => {
        readTourState(1)
        expect(advanceTour('verdict-colors')).toEqual({ status: 'active', step: 'home-scan' })
    })

    it('skip is permanent', () => {
        readTourState(1)
        skipTour()
        expect(readTourState(1)).toEqual({ status: 'skipped' })
        expect(currentTourStep(1)).toBeNull()
    })

    it('reset restarts', () => {
        readTourState(1)
        skipTour()
        resetTour()
        expect(currentTourStep(1)).toBe('home-scan')
    })

    it('a replay stays a replay through every step', () => {
        resetTour()
        expect(isReplayTour()).toBe(true)
        advanceTour('home-scan')
        expect(isReplayTour()).toBe(true)
        advanceTour('scan-photo')
        advanceTour('verdict-colors')
        expect(isReplayTour()).toBe(false)
    })

    it('a normal first run is not a replay', () => {
        readTourState(1)
        expect(isReplayTour()).toBe(false)
    })

    it('storage that throws gives done', () => {
        vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('denied') })
        vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('denied') })
        expect(readTourState(1)).toEqual({ status: 'done' })
        expect(currentTourStep(1)).toBeNull()
    })
})

describe('isRecentAccount', () => {
    const now = Date.parse('2026-12-05T00:00:00Z')
    const daysAgo = (d: number) => new Date(now - d * 86_400_000).toISOString()

    it('is true at 13 days', () => expect(isRecentAccount(daysAgo(13), now)).toBe(true))
    it('is false at 15 days', () => expect(isRecentAccount(daysAgo(15), now)).toBe(false))
    it('is false when the date is unreadable', () => expect(isRecentAccount('garbage', now)).toBe(false))
    it('is true for a guest', () => expect(isRecentAccount(null, now)).toBe(true))
})
