/**
 * Map icons ("avatars") the user can pick for navigation mode on Explore.
 * Each one is drawn pointing up (= direction of travel); the navigation loop
 * rotates the `.nav-avatar-body` element. Badge-style icons keep their glyph
 * upright and turn only the little pointer around the edge.
 * Styles live in ExploreView's global <style> block (.nav-avatar*).
 */

export type NavAvatarId = 'arrow' | 'dot' | 'car' | 'scooter' | 'bike' | 'walk'

export const NAV_AVATAR_IDS: NavAvatarId[] = ['arrow', 'dot', 'car', 'scooter', 'bike', 'walk']

const STORAGE_KEY = 'hf_nav_avatar'
const CARROT = '#E67E22'
const SHADE = '#C96718'

export function loadNavAvatar(): NavAvatarId {
  try {
    const v = localStorage.getItem(STORAGE_KEY) as NavAvatarId | null
    if (v && NAV_AVATAR_IDS.includes(v)) return v
  } catch { /* storage unavailable */ }
  return 'arrow'
}

export function saveNavAvatar(id: NavAvatarId): void {
  try { localStorage.setItem(STORAGE_KEY, id) } catch { /* storage unavailable */ }
}

// Glyphs for badge icons (Ionicons 'walk' / 'bicycle' shapes, simplified), drawn in black on carrot.
const WALK_GLYPH = `<g fill="#000"><circle cx="26" cy="12.5" r="3.2"/><path d="M23.6 17.2c1.3-.6 2.9-.2 3.6 1.1l2 3.6 3.3 1.6c.8.4 1.1 1.3.7 2.1-.4.7-1.2 1-2 .7l-3.8-1.8-.9-1.6-1.3 5.2 3 3.1c.3.3.5.7.6 1.1l1.2 5.4c.2.9-.4 1.7-1.2 1.9-.9.2-1.7-.4-1.9-1.2l-1.1-5-3.1-3.2-1.2 4.4c-.1.4-.3.7-.6 1l-3.4 3.4c-.6.6-1.6.6-2.2 0-.6-.6-.6-1.6 0-2.2l3.1-3.1 3-11.4-1.9.9-1.4 3.4c-.3.8-1.2 1.2-2 .9-.8-.3-1.2-1.2-.9-2l1.6-3.9c.2-.4.5-.7.8-.9z"/></g>`
const BIKE_GLYPH = `<g fill="none" stroke="#000" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="15.5" cy="29" r="5.5"/><circle cx="32.5" cy="29" r="5.5"/><path d="M15.5 29l5-9h8l4 9M20.5 20l-2-3.5h-3M24.5 29l4-9"/></g><circle cx="27.5" cy="14" r="2.6" fill="#000"/>`

/** Pointer used by badge icons, at the top edge of the badge. */
const POINTER = `<path d="M24 1.5 30 9.5H18Z" fill="${CARROT}" stroke="#fff" stroke-width="2" stroke-linejoin="round"/>`

const SVG: Record<NavAvatarId, { body: string; glyph?: string }> = {
  arrow: {
    body: `<path d="M24 3 41 43 24 34 7 43Z" fill="${CARROT}" stroke="#fff" stroke-width="3.5" stroke-linejoin="round"/>`,
  },
  dot: {
    body: `<path d="M24 24 13 3.5Q24 0 35 3.5Z" fill="${CARROT}" opacity=".35"/><circle cx="24" cy="24" r="10" fill="${CARROT}" stroke="#fff" stroke-width="4"/>`,
  },
  car: {
    body: `<rect x="12" y="3" width="24" height="42" rx="9" fill="${CARROT}" stroke="#fff" stroke-width="3"/>`
      + `<path d="M16 15.5q8-4 16 0l-1.6 6.5h-12.8Z" fill="#1f2937"/>`
      + `<path d="M17.5 36.5h13l-1.3-4.5h-10.4Z" fill="#1f2937" opacity=".8"/>`
      + `<rect x="17" y="23.5" width="14" height="7" rx="2" fill="${SHADE}"/>`
      + `<rect x="15" y="5.5" width="4" height="2.5" rx="1" fill="#fff9e6"/><rect x="29" y="5.5" width="4" height="2.5" rx="1" fill="#fff9e6"/>`,
  },
  scooter: {
    body: `<path d="M17 9q7-7 14 0v29q-7 8-14 0Z" fill="${CARROT}" stroke="#fff" stroke-width="3" stroke-linejoin="round"/>`
      + `<path d="M11 12.5h26" stroke="#fff" stroke-width="6" stroke-linecap="round"/>`
      + `<path d="M11 12.5h26" stroke="#1f2937" stroke-width="3" stroke-linecap="round"/>`
      + `<circle cx="24" cy="25" r="7.5" fill="#1f2937" stroke="#fff" stroke-width="2.5"/>`
      + `<path d="M19.5 22.5q4.5-3 9 0" stroke="#fff" stroke-width="1.6" fill="none" opacity=".6" stroke-linecap="round"/>`
      + `<rect x="21.5" y="4.5" width="5" height="3" rx="1.2" fill="#fff9e6"/>`,
  },
  bike: { body: POINTER, glyph: BIKE_GLYPH },
  walk: { body: POINTER, glyph: WALK_GLYPH },
}

const svg = (inner: string) => `<svg viewBox="0 0 48 48" width="100%" height="100%" aria-hidden="true">${inner}</svg>`

/** Static preview markup (for the picker). */
export function navAvatarPreview(id: NavAvatarId): string {
  const a = SVG[id]
  return a.glyph
    ? svg(`<circle cx="24" cy="25" r="16" fill="${CARROT}" stroke="#fff" stroke-width="3"/>${a.body}${a.glyph}`)
    : svg(a.body)
}

/**
 * Marker content for the map. `el` is what the marker holds; `inner` is centred
 * on the location point (the marker anchors at the bottom edge) and gets the
 * ground flattening; `body` is the part that turns with the heading. Badge icons
 * keep the carrot disc and glyph upright and only turn the pointer.
 */
export function buildNavAvatar(id: NavAvatarId): { el: HTMLElement; inner: HTMLElement; body: HTMLElement } {
  const a = SVG[id]
  const el = document.createElement('div')
  el.className = `nav-avatar nav-avatar-${id}`
  const inner = document.createElement('div')
  inner.className = 'nav-avatar-inner'
  const body = document.createElement('div')
  body.className = 'nav-avatar-body'
  if (a.glyph) {
    const base = document.createElement('div')
    base.className = 'nav-avatar-badge'
    base.innerHTML = svg(`<circle cx="24" cy="24" r="16" fill="${CARROT}" stroke="#fff" stroke-width="3"/><g transform="translate(0 -1)">${a.glyph}</g>`)
    inner.appendChild(base)
  }
  body.innerHTML = svg(a.body)
  inner.appendChild(body)
  el.appendChild(inner)
  return { el, inner, body }
}
