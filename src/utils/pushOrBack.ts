import type { RouteLocationRaw } from 'vue-router'

interface RouterLike {
  push: (to: RouteLocationRaw) => unknown
  back: () => void
}

/**
 * Open a screen the person just came from by going back to it, instead of stacking another copy.
 *
 * The order screens link to each other in circles (receipt ↔ chat ↔ product ↔ store). A plain push at every
 * hop makes Back walk through every one of them. When the target is the screen directly behind this one
 * (same path), going back lands on it and keeps the history short, so Back always leads somewhere sensible.
 */
export function pushOrBack(router: RouterLike, to: string): void {
  const previous = (window.history.state as { back?: string | null } | null)?.back
  const previousPath = typeof previous === 'string' ? previous.split(/[?#]/)[0] : null
  if (previousPath && previousPath === to.split(/[?#]/)[0]) router.back()
  else router.push(to)
}
