import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import TourSpotlight from '@/components/tour/TourSpotlight.vue'

const props = {
    selector: '[data-tour="x"]',
    title: 'Scan your first label',
    body: 'Tap here to check the ingredients in seconds.',
    stepLabel: 'Step 1 of 3',
    nextLabel: 'Next',
    skipLabel: 'Skip tour',
}

let target: HTMLButtonElement

function mountIt(extra: Record<string, unknown> = {}) {
    return mount(TourSpotlight, { props: { ...props, ...extra }, global: { stubs: { teleport: true } } })
}

beforeEach(() => {
    vi.useFakeTimers()
    document.body.innerHTML = ''
    target = document.createElement('button')
    target.setAttribute('data-tour', 'x')
    document.body.appendChild(target)
})

afterEach(() => {
    vi.useRealTimers()
})

describe('TourSpotlight', () => {
    it('shows the title, body and step label', async () => {
        const w = mountIt()
        await vi.advanceTimersByTimeAsync(200)
        expect(w.text()).toContain('Scan your first label')
        expect(w.text()).toContain('Tap here to check the ingredients in seconds.')
        expect(w.text()).toContain('Step 1 of 3')
    })

    it('renders each line when the body is a list', async () => {
        const w = mountIt({ body: ['Halal: a', 'Haram: b'] })
        await vi.advanceTimersByTimeAsync(200)
        expect(w.text()).toContain('Halal: a')
        expect(w.text()).toContain('Haram: b')
    })

    it('emits next when Next is pressed', async () => {
        const w = mountIt()
        await vi.advanceTimersByTimeAsync(200)
        await w.get('[data-tour-next]').trigger('click')
        expect(w.emitted('next')).toHaveLength(1)
    })

    it('emits skip when Skip is pressed', async () => {
        const w = mountIt()
        await vi.advanceTimersByTimeAsync(200)
        await w.get('[data-tour-skip]').trigger('click')
        expect(w.emitted('skip')).toHaveLength(1)
        expect(w.emitted('next')).toBeUndefined()
    })

    it('emits target-tap when the highlighted element is tapped', async () => {
        const w = mountIt()
        await vi.advanceTimersByTimeAsync(200)
        target.click()
        expect(w.emitted('target-tap')).toHaveLength(1)
    })

    it('scrolls the target into view so a low button is not off screen', async () => {
        const scroll = vi.fn()
        ;(target as any).scrollIntoView = scroll
        mountIt()
        await vi.advanceTimersByTimeAsync(200)
        expect(scroll).toHaveBeenCalledWith({ block: 'center', behavior: 'instant' })
    })

    it('skips forward silently when the target never appears', async () => {
        target.remove()
        const w = mountIt()
        await vi.advanceTimersByTimeAsync(700)
        expect(w.emitted('missing')).toHaveLength(1)
        expect(w.emitted('next')).toBeUndefined()
    })

    it('does not skip forward when the target is there', async () => {
        const w = mountIt()
        await vi.advanceTimersByTimeAsync(2000)
        expect(w.emitted('next')).toBeUndefined()
    })
})
