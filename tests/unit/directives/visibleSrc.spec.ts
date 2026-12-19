import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { defineComponent, h, ref, withDirectives, nextTick } from 'vue'
import { mount } from '@vue/test-utils'

type IOCallback = (entries: Partial<IntersectionObserverEntry>[]) => void

describe('v-visible-src', () => {
    let callback: IOCallback | null
    let observed: Element[]

    beforeEach(() => {
        vi.resetModules()
        callback = null
        observed = []
        vi.stubGlobal('IntersectionObserver', class {
            constructor(cb: IOCallback) { callback = cb }
            observe(el: Element) { observed.push(el) }
            unobserve(el: Element) { observed = observed.filter(e => e !== el) }
            disconnect() {}
        })
    })
    afterEach(() => vi.unstubAllGlobals())

    async function mountImg(src: ReturnType<typeof ref<string>>) {
        const { visibleSrc } = await import('@/directives/visibleSrc')
        const Comp = defineComponent({ setup: () => () => withDirectives(h('img'), [[visibleSrc, src.value]]) })
        return mount(Comp)
    }

    it('sets src only once the image comes into view', async () => {
        const src = ref('https://example.com/a.jpg')
        const w = await mountImg(src)
        const img = w.find('img').element as HTMLImageElement
        expect(img.getAttribute('src')).toBeNull()
        expect(observed).toContain(img)

        callback!([{ isIntersecting: true, target: img }])
        expect(img.getAttribute('src')).toBe('https://example.com/a.jpg')
        expect(observed).not.toContain(img)

        // A new value after it is shown applies right away.
        src.value = 'https://example.com/b.jpg'
        await nextTick()
        expect(img.getAttribute('src')).toBe('https://example.com/b.jpg')
    })

    it('keeps waiting when the value changes before the image is seen', async () => {
        const src = ref('https://example.com/a.jpg')
        const w = await mountImg(src)
        const img = w.find('img').element as HTMLImageElement
        src.value = 'https://example.com/b.jpg'
        await nextTick()
        expect(img.getAttribute('src')).toBeNull()
        callback!([{ isIntersecting: true, target: img }])
        expect(img.getAttribute('src')).toBe('https://example.com/b.jpg')
    })

    it('loads immediately where IntersectionObserver is missing', async () => {
        vi.stubGlobal('IntersectionObserver', undefined)
        const src = ref('https://example.com/a.jpg')
        const w = await mountImg(src)
        expect(w.find('img').element.getAttribute('src')).toBe('https://example.com/a.jpg')
    })
})
