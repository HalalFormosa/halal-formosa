const VERDICT_COLORS: Record<string, string> = {
  Halal: 'success',
  'Muslim-friendly': 'primary',
  Syubhah: 'warning',
  Haram: 'danger',
}

/** The dot pops out of the progress ring with a small overshoot (about 12 frames) */
const POP_MS = 200
const POP_RADIUS = 64
const GROW_MS = 350
/** Long enough for the crop modal to finish leaving underneath (see fadeOutLeave) */
const HOLD_MS = 500
const FADE_OUT_MS = 650

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/** Centre of the scan card's progress ring, or the middle of the screen without one */
function origin(): { x: number; y: number } {
  const ring = document.querySelector('.spc-ring')?.getBoundingClientRect()
  return ring?.width
      ? { x: ring.left + ring.width / 2, y: ring.top + ring.height / 2 }
      : { x: window.innerWidth / 2, y: window.innerHeight / 2 }
}

/**
 * Screen transition from scanning to results: a circle in the verdict colour (the
 * same one as the status pill) grows until it fills the screen, then fades away
 * to show the results.
 *
 * Resolves once the screen is fully covered, so swap to the results right after
 * awaiting it; the colour then holds briefly and fades away on its own.
 */
export async function playVerdictTransition(status?: string | null): Promise<void> {
  const color = VERDICT_COLORS[status ?? '']
  if (!color || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return

  const { x, y } = origin()
  // Far enough to reach the farthest corner
  const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y))

  const veil = document.createElement('div')
  veil.className = 'verdict-transition'
  veil.setAttribute('aria-hidden', 'true')
  // On body and above Ionic overlays, so it covers the header and the crop modal too
  Object.assign(veil.style, { position: 'fixed', inset: '0', zIndex: '100000', overflow: 'hidden' })

  const circle = document.createElement('div')
  Object.assign(circle.style, {
    position: 'absolute',
    left: `${x - radius}px`,
    top: `${y - radius}px`,
    width: `${radius * 2}px`,
    height: `${radius * 2}px`,
    borderRadius: '50%',
    // Same token as ion-chip.chip-* (theme/variables.css)
    background: `var(--ion-color-${color})`,
    transform: 'scale(0)',
    transition: `transform ${POP_MS}ms cubic-bezier(0.34, 1.56, 0.64, 1)`,
  })
  veil.appendChild(circle)
  document.body.appendChild(veil)
  void circle.offsetHeight // start the transition from 0
  circle.style.transform = `scale(${POP_RADIUS / radius})`
  await wait(POP_MS)

  circle.style.transition = `transform ${GROW_MS}ms cubic-bezier(0.55, 0, 0.8, 0.4)`
  circle.style.transform = 'scale(1.02)'
  await wait(GROW_MS)

  void wait(HOLD_MS).then(async () => {
    veil.style.transition = `opacity ${FADE_OUT_MS}ms ease-out`
    veil.style.opacity = '0'
    await wait(FADE_OUT_MS)
    veil.remove()
  })
}
