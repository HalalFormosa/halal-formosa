import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'

const { logMock, user } = vi.hoisted(() => ({ logMock: vi.fn(), user: { value: null as any } }))

vi.mock('@/services/ActivityLogService', () => ({ ActivityLogService: { log: logMock } }))
vi.mock('@/composables/userProfile', () => ({ currentUser: user }))
vi.mock('@/utils/firstOpen', () => ({ getFirstOpenAt: () => 1 }))
vi.mock('vue-i18n', () => ({
    useI18n: () => ({ t: (key: string, params?: Record<string, unknown>) => (params ? `${key}|${params.n}` : key) }),
}))

import TourStep from '@/components/tour/TourStep.vue'
import { currentTourStep } from '@/utils/tourState'

let target: HTMLButtonElement

function mountIt(extra: Record<string, unknown> = {}) {
    return mount(TourStep, {
        props: {
            step: 'home-scan',
            ready: true,
            selector: '[data-tour="home-scan"]',
            n: 1,
            title: 'tour.homeTitle',
            body: 'tour.homeBody',
            ...extra,
        },
        global: { stubs: { teleport: true } },
    })
}

beforeEach(() => {
    localStorage.clear()
    logMock.mockClear()
    user.value = null
    document.body.innerHTML = ''
    target = document.createElement('button')
    target.setAttribute('data-tour', 'home-scan')
    document.body.appendChild(target)
})

describe('TourStep', () => {
    it('shows the translated step when it is ready', async () => {
        const w = mountIt()
        await new Promise((r) => setTimeout(r, 20))
        expect(w.text()).toContain('tour.homeTitle')
        expect(w.text()).toContain('tour.stepLabel|1')
    })

    it('stays hidden while the screen is not ready (a sheet is open)', async () => {
        const w = mountIt({ ready: false })
        await new Promise((r) => setTimeout(r, 20))
        expect(w.text()).toBe('')
    })

    it('stays hidden when the stored tour is on another step', async () => {
        const w = mountIt({ step: 'scan-photo' })
        await new Promise((r) => setTimeout(r, 20))
        expect(w.text()).toBe('')
    })

    it('Next advances the tour and tells the screen', async () => {
        const w = mountIt()
        await new Promise((r) => setTimeout(r, 20))
        await w.get('[data-tour-next]').trigger('click')
        expect(currentTourStep(1)).toBe('scan-photo')
        expect(w.emitted('next')).toHaveLength(1)
    })

    it('tapping the real button advances without emitting next', async () => {
        const w = mountIt()
        await new Promise((r) => setTimeout(r, 20))
        target.click()
        expect(currentTourStep(1)).toBe('scan-photo')
        expect(w.emitted('next')).toBeUndefined()
    })

    it('a missing target moves the tour on without telling the screen (no navigation)', async () => {
        target.remove()
        const w = mountIt()
        await new Promise((r) => setTimeout(r, 900))
        expect(currentTourStep(1)).toBe('scan-photo')
        expect(w.emitted('next')).toBeUndefined()
    })

    it('Skip ends the tour for good', async () => {
        const w = mountIt()
        await new Promise((r) => setTimeout(r, 20))
        await w.get('[data-tour-skip]').trigger('click')
        expect(currentTourStep(1)).toBeNull()
        expect(logMock).toHaveBeenCalledWith('tour_skipped', { step: 'home-scan' })
    })

    it('the last step uses the "Got it" label', async () => {
        localStorage.setItem('hf_tour_state', JSON.stringify({ status: 'active', step: 'verdict-colors' }))
        document.body.innerHTML = '<div data-tour="verdict-band"></div>'
        const w = mountIt({ step: 'verdict-colors', selector: '[data-tour="verdict-band"]', last: true })
        await new Promise((r) => setTimeout(r, 20))
        expect(w.get('[data-tour-next]').text()).toBe('tour.gotIt')
    })
})
