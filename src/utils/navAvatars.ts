/**
 * Map icons ("avatars") the user can pick for navigation mode on Explore.
 *
 * Two kinds:
 *  - Ground icons (arrow, dot) lie on the road: the whole icon turns with the
 *    heading and is flattened a little on the tilted map.
 *  - Badges (car, scooter, bicycle, walking): a carrot disc with an upright
 *    black glyph, like a pin. Only the pointer on the rim turns, so the glyph
 *    always reads the right way up.
 *
 * Styles live in ExploreView's global <style> block (.nav-avatar*).
 */

export type NavAvatarId = 'arrow' | 'dot' | 'car' | 'scooter' | 'bike' | 'walk'

export const NAV_AVATAR_IDS: NavAvatarId[] = ['arrow', 'dot', 'car', 'scooter', 'bike', 'walk']

const STORAGE_KEY = 'hf_nav_avatar'
const CARROT = '#E67E22'
const INK = '#111'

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

/* Glyphs, black on carrot (the brand pairing), drawn for a disc of r=15 at (24,24). */
const CAR_GLYPH = `<g fill="${INK}">`
  + `<path d="M14.2 25.6 16.4 20q.7-1.8 2.6-1.8h10q1.9 0 2.6 1.8l2.2 5.6q1.6.4 1.6 2.1v3.6q0 .9-.9.9H13.5q-.9 0-.9-.9v-3.6q0-1.7 1.6-2.1Z"/>`
  + `<path d="M17.4 24.9 18.9 21h10.2l1.5 3.9Z" fill="${CARROT}"/>`
  + `<circle cx="17.6" cy="28.4" r="1.5" fill="${CARROT}"/><circle cx="30.4" cy="28.4" r="1.5" fill="${CARROT}"/>`
  + `<rect x="15" y="31.6" width="4.2" height="3.4" rx="1.2"/><rect x="28.8" y="31.6" width="4.2" height="3.4" rx="1.2"/>`
  + `</g>`
const SCOOTER_GLYPH = `<g fill="none" stroke="${INK}" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">`
  + `<circle cx="17" cy="31" r="3"/><circle cx="31.5" cy="31" r="3"/>`
  + `<path d="M29.5 17.5h4M31.5 17.5 29 28.5"/>`
  + `</g>`
  + `<path d="M12.2 29.6q-.4-6.2 5.6-7.1h5.4q1.6 0 2.2 1.6l1.6 4.4h3.4v1.8H20.6q-1.2-2.6-3.6-2.6-2.5 0-3.7 1.9Z" fill="${INK}"/>`
  + `<rect x="14.6" y="19.6" width="8.2" height="2.6" rx="1.3" fill="${INK}"/>`
const BIKE_GLYPH = `<g fill="none" stroke="${INK}" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">`
  + `<circle cx="16.5" cy="28.5" r="5"/><circle cx="31.5" cy="28.5" r="5"/>`
  + `<path d="M16.5 28.5l4.5-8h7l3.5 8M21 20.5l-1.8-3h-2.7M24.8 28.5l3.2-8"/>`
  + `</g><circle cx="27.6" cy="15.2" r="2.3" fill="${INK}"/>`
const WALK_GLYPH = `<g fill="${INK}"><circle cx="25.8" cy="13.6" r="2.9"/>`
  + `<path d="M23.7 17.8c1.2-.5 2.6-.2 3.2 1l1.8 3.2 3 1.4c.7.4 1 1.2.6 1.9-.4.6-1.1.9-1.8.6l-3.4-1.6-.8-1.4-1.2 4.6 2.7 2.8c.3.3.4.6.5 1l1.1 4.8c.2.8-.3 1.5-1.1 1.7-.8.2-1.5-.3-1.7-1.1l-1-4.4-2.8-2.9-1.1 3.9c-.1.3-.3.6-.5.9l-3 3c-.5.5-1.4.5-2 0-.5-.5-.5-1.4 0-2l2.8-2.8 2.7-10.1-1.7.8-1.2 3c-.3.7-1.1 1.1-1.8.8-.7-.3-1.1-1.1-.8-1.8l1.4-3.5c.2-.4.4-.6.7-.8z"/></g>`

const DISC = `<circle cx="24" cy="24" r="15" fill="${CARROT}" stroke="#fff" stroke-width="3"/>`
/** Direction pointer on the rim of a badge (the part that turns). */
const POINTER = `<path d="M24 1.2 31 10.2H17Z" fill="${CARROT}" stroke="#fff" stroke-width="2.2" stroke-linejoin="round"/>`

const GROUND: Partial<Record<NavAvatarId, string>> = {
  arrow: `<path d="M24 3 41 43 24 34 7 43Z" fill="${CARROT}" stroke="#fff" stroke-width="3.5" stroke-linejoin="round"/>`,
  dot: `<defs><linearGradient id="hfNavBeam" x1="0" y1="1" x2="0" y2="0">`
    + `<stop offset="0" stop-color="${CARROT}" stop-opacity=".6"/><stop offset="1" stop-color="${CARROT}" stop-opacity="0"/></linearGradient></defs>`
    + `<path class="nav-avatar-beam" d="M24 24 13 2.5Q24-.5 35 2.5Z" fill="url(#hfNavBeam)"/>`
    + `<circle cx="24" cy="24" r="9.5" fill="${CARROT}" stroke="#fff" stroke-width="3.5"/>`,
}

const GLYPHS: Partial<Record<NavAvatarId, string>> = {
  car: CAR_GLYPH,
  scooter: SCOOTER_GLYPH,
  bike: BIKE_GLYPH,
  walk: WALK_GLYPH,
}

const svg = (inner: string) => `<svg viewBox="0 0 48 48" width="100%" height="100%" aria-hidden="true">${inner}</svg>`

/** Static preview markup (for the picker and its button). */
export function navAvatarPreview(id: NavAvatarId): string {
  const glyph = GLYPHS[id]
  return glyph ? svg(`${POINTER}${DISC}${glyph}`) : svg(GROUND[id]!)
}

/**
 * Marker content for the map. `el` is what the marker holds; `inner` is centred
 * on the location point (the marker anchors at the bottom edge) and gets the
 * ground flattening for ground icons; `body` is the part that turns with the heading.
 */
export function buildNavAvatar(id: NavAvatarId): { el: HTMLElement; inner: HTMLElement; body: HTMLElement; badge: boolean } {
  const glyph = GLYPHS[id]
  const el = document.createElement('div')
  el.className = `nav-avatar nav-avatar-${id}${glyph ? ' is-badge' : ''}`
  const inner = document.createElement('div')
  inner.className = 'nav-avatar-inner'
  const body = document.createElement('div')
  body.className = 'nav-avatar-body'
  if (glyph) {
    // Pointer underneath the disc, so only its tip shows past the rim
    body.innerHTML = svg(POINTER)
    const base = document.createElement('div')
    base.className = 'nav-avatar-badge'
    base.innerHTML = svg(`${DISC}${glyph}`)
    inner.append(body, base)
  } else {
    body.innerHTML = svg(GROUND[id]!)
    inner.appendChild(body)
  }
  el.appendChild(inner)
  return { el, inner, body, badge: !!glyph }
}
