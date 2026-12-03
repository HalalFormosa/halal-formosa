/**
 * Animated launch splash (markup + CSS live in index.html so it paints before JS).
 * Leaves as soon as the first screen has painted underneath: the logo expands and
 * dissolves while the white fades out, and Home's sections pop in behind it.
 * (It used to stay at least 1.5 s, which hid a Home that was ready in ~0.3-0.6 s.)
 */
const MIN_VISIBLE_MS = 0
const EXIT_MS = 380 // 60ms delay + 300ms fade in index.html, plus a little slack

let dismissed = false

export function hideSplash(): void {
    if (dismissed) return
    dismissed = true

    const el = document.getElementById('hf-splash')
    if (!el) return

    const start = (window as any).__hfSplashStart as number | undefined
    const elapsed = start ? Date.now() - start : MIN_VISIBLE_MS
    const wait = Math.max(0, MIN_VISIBLE_MS - elapsed)

    // Two frames so the first real screen has painted underneath before we start the exit.
    setTimeout(() => {
        requestAnimationFrame(() => requestAnimationFrame(() => {
            // Start the expansion from the logo's current "breathing" scale so there is no jump.
            const logo = el.querySelector<HTMLElement>('.hf-splash-logo')
            if (logo) {
                const m = new DOMMatrixReadOnly(getComputedStyle(logo).transform)
                if (Number.isFinite(m.a) && m.a > 0) logo.style.setProperty('--hf-from', String(m.a))
            }
            el.classList.add('hf-splash-hide')
            setTimeout(() => el.remove(), EXIT_MS + 150)
        }))
    }, wait)
}
