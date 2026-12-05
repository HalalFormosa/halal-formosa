import { beforeEach, describe, it, expect, vi } from 'vitest'
import { ref } from 'vue'

const { logMock, user } = vi.hoisted(() => ({
    logMock: vi.fn(),
    user: { value: null as any },
}))

vi.mock('@/services/ActivityLogService', () => ({ ActivityLogService: { log: logMock } }))
vi.mock('@/composables/userProfile', () => ({ currentUser: user }))
vi.mock('@/utils/firstOpen', () => ({ getFirstOpenAt: () => 1 }))

import { useTourStep } from '@/composables/useTourStep'
import { currentTourStep, advanceTour, resetTour } from '@/utils/tourState'

beforeEach(() => {
    localStorage.clear()
    logMock.mockClear()
    user.value = null
})

describe('useTourStep', () => {
    it('is hidden until ready', () => {
        const ready = ref(false)
        const { visible } = useTourStep('home-scan', { ready })
        expect(visible.value).toBe(false)
        ready.value = true
        expect(visible.value).toBe(true)
    })

    it('is hidden when the stored step is a different one', () => {
        currentTourStep(1)
        advanceTour('home-scan')
        const { visible } = useTourStep('home-scan', { ready: ref(true) })
        expect(visible.value).toBe(false)
    })

    it('next advances and hides', () => {
        const { visible, next } = useTourStep('home-scan', { ready: ref(true) })
        expect(visible.value).toBe(true)
        next()
        expect(visible.value).toBe(false)
        expect(currentTourStep(1)).toBe('scan-photo')
        expect(logMock).toHaveBeenCalledWith('tour_next', { step: 'home-scan' })
    })

    it('skip hides for good and logs tour_skipped', () => {
        const { visible, skip } = useTourStep('home-scan', { ready: ref(true) })
        skip()
        expect(visible.value).toBe(false)
        expect(currentTourStep(1)).toBeNull()
        expect(logMock).toHaveBeenCalledWith('tour_skipped', { step: 'home-scan' })
    })

    it('tapping the target logs it and advances', () => {
        const { targetTapped } = useTourStep('home-scan', { ready: ref(true) })
        targetTapped()
        expect(logMock).toHaveBeenCalledWith('tour_tapped_target', { step: 'home-scan' })
        expect(currentTourStep(1)).toBe('scan-photo')
    })

    it('logs tour_step_shown once when it appears', () => {
        const ready = ref(false)
        useTourStep('home-scan', { ready })
        expect(logMock).not.toHaveBeenCalledWith('tour_step_shown', expect.anything())
        ready.value = true
        return Promise.resolve().then(() => {
            expect(logMock).toHaveBeenCalledWith('tour_step_shown', { step: 'home-scan' })
        })
    })

    it('is hidden for a signed-in account older than 14 days', () => {
        user.value = { created_at: new Date(Date.now() - 20 * 86_400_000).toISOString() }
        const { visible } = useTourStep('home-scan', { ready: ref(true) })
        expect(visible.value).toBe(false)
    })

    it('is visible for an old account after Replay tutorial', () => {
        user.value = { created_at: new Date(Date.now() - 400 * 86_400_000).toISOString() }
        resetTour()
        const { visible } = useTourStep('home-scan', { ready: ref(true) })
        expect(visible.value).toBe(true)
        advanceTour('home-scan')
        const second = useTourStep('scan-photo', { ready: ref(true) })
        expect(second.visible.value).toBe(true)
    })

    it('is visible for a guest', () => {
        const { visible } = useTourStep('home-scan', { ready: ref(true) })
        expect(visible.value).toBe(true)
    })
})
