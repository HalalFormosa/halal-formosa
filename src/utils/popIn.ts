// Make a map pin grow and fade in. Google adds a pin's element to the page a moment after it is
// created, so the animation waits until the element is really on screen (a transition or animation
// started earlier would already be over, and the pin would just appear). `scale` rather than
// `transform`, so the pin's own styles survive.
export function popIn(el: HTMLElement, duration = 340): void {
    if (typeof window === 'undefined' || typeof el.animate !== 'function') return
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    let frames = 0
    const start = () => {
        if (!el.isConnected) {
            if (++frames < 90) requestAnimationFrame(start) // give up after about a second and a half
            return
        }
        el.animate(
            [{ opacity: 0, scale: '0.55' }, { opacity: 1, scale: '1' }],
            { duration, easing: 'cubic-bezier(0.34, 1.4, 0.64, 1)' },
        )
    }
    requestAnimationFrame(start)
}
