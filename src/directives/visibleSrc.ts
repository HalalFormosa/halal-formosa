import type { Directive } from 'vue'

// v-visible-src="url": sets an <img>'s src only once the image is (nearly) on screen,
// including inside a horizontally scrolling row.
//
// Native loading="lazy" does not help Home's horizontal rows: on slow connections Chrome
// starts lazy images up to ~2500px away, so every card of a row downloads at launch. Here the
// observer's root is the viewport (with a vertical margin) and the row's own overflow clips
// the cards, so a card loads as soon as its edge scrolls into the row, not before.

type VisibleSrcImg = HTMLImageElement & { __visibleSrc?: string | null; __visibleShown?: boolean }

const VERTICAL_MARGIN = '300px 0px'
let observer: IntersectionObserver | null = null

function show(el: VisibleSrcImg) {
    el.__visibleShown = true
    if (el.__visibleSrc) el.src = el.__visibleSrc
    else el.removeAttribute('src')
}

function getObserver(): IntersectionObserver | null {
    if (typeof IntersectionObserver === 'undefined') return null
    if (!observer) {
        observer = new IntersectionObserver(entries => {
            for (const entry of entries) {
                if (!entry.isIntersecting) continue
                observer!.unobserve(entry.target)
                show(entry.target as VisibleSrcImg)
            }
        }, { rootMargin: VERTICAL_MARGIN })
    }
    return observer
}

function watchImage(el: VisibleSrcImg) {
    const io = getObserver()
    if (io) io.observe(el)
    else show(el)
}

export const visibleSrc: Directive<VisibleSrcImg, string | null | undefined> = {
    mounted(el, binding) {
        el.__visibleSrc = binding.value
        el.__visibleShown = false
        if (binding.value) watchImage(el)
    },
    updated(el, binding) {
        if (binding.value === el.__visibleSrc) return
        el.__visibleSrc = binding.value
        if (el.__visibleShown) show(el)
        else if (binding.value) watchImage(el)
    },
    beforeUnmount(el) {
        observer?.unobserve(el)
    },
}
