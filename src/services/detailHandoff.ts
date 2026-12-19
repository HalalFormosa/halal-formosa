// Card -> detail page hand-off.
//
// When the user taps a place or product card, the list already holds the name,
// photo, type or verdict and so on. The card's click handler leaves that data
// here, keyed by id, and the detail page reads it on open so it can paint the
// header at once instead of a skeleton, while its normal query runs as before.
// The detail page always replaces this preview with the full row when the
// query returns; deep links and cold opens find nothing here and fetch as usual.
//
// In memory only (nothing persisted), small, and short-lived: an entry is a
// snapshot of a list row, so it is dropped after a few minutes.

export type PlacePreview = {
  id: number
  name: string
  /** Full-size photo URL (same value as locations.image). */
  image?: string | null
  /** The exact URL the card showed, already in the browser cache. */
  thumb?: string | null
  type?: string
  address?: string | null
  lat?: number
  lng?: number
  partner_tier?: string | null
  is_claimed?: boolean
  avg_rating?: number | null
  review_count?: number | null
}

export type ProductPreview = {
  barcode: string
  name: string
  status?: string
  /** Full-size front photo URL (same value as products.photo_front_url). */
  photo_front_url?: string | null
  /** The exact URL the card showed, already in the browser cache. */
  thumb?: string | null
  category?: string
  partner_tier?: string | null
  created_at?: string
}

type Entry<V> = { value: V; at: number }

export function createHandoffStore<V>(opts: { ttlMs?: number; max?: number; now?: () => number } = {}) {
  const ttlMs = opts.ttlMs ?? 5 * 60_000
  const max = opts.max ?? 30
  const now = opts.now ?? (() => Date.now())
  const entries = new Map<string, Entry<V>>()

  return {
    put(key: string | number, value: V) {
      const k = String(key)
      entries.delete(k) // re-insert so the newest entry is last
      entries.set(k, { value, at: now() })
      while (entries.size > max) {
        const oldest = entries.keys().next().value
        if (oldest === undefined) break
        entries.delete(oldest)
      }
    },
    /** The preview for `key`, or null if there is none or it has expired. Does not remove it. */
    get(key: string | number | null | undefined): V | null {
      if (key == null || key === '') return null
      const k = String(key)
      const e = entries.get(k)
      if (!e) return null
      if (now() - e.at > ttlMs) {
        entries.delete(k)
        return null
      }
      return e.value
    },
    clear() {
      entries.clear()
    },
    get size() {
      return entries.size
    },
  }
}

const one = <T>(v: T | T[] | null | undefined): T | undefined => (Array.isArray(v) ? v[0] : v ?? undefined)
const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() !== '' ? v : undefined)
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)

/**
 * A place preview from any list row shape the app uses (Explore places with
 * `position`, Home rows, similar places, saved locations with nested
 * `location_types` / `partner`). Fields the row does not have stay undefined,
 * which the detail page reads as "not known yet". Null if there is no id/name.
 */
export function toPlacePreview(row: any, thumb?: string | null): PlacePreview | null {
  if (!row) return null
  const id = Number(row.id)
  const name = str(row.name)
  if (!Number.isFinite(id) || !name) return null

  const p: PlacePreview = { id, name }
  if (row.image !== undefined) p.image = row.image ?? null
  if (thumb) p.thumb = thumb
  const type = str(row.type) ?? str(one<any>(row.location_types)?.name)
  if (type) p.type = type
  if (row.address !== undefined) p.address = row.address ?? null
  const lat = num(row.lat) ?? num(row.position?.lat)
  const lng = num(row.lng) ?? num(row.position?.lng)
  if (lat !== undefined && lng !== undefined) { p.lat = lat; p.lng = lng }
  const tier = row.partner_tier !== undefined ? row.partner_tier : one<any>(row.partner)?.partner_tier
  if (tier !== undefined) p.partner_tier = tier ?? null
  if (typeof row.is_claimed === 'boolean') p.is_claimed = row.is_claimed
  if (row.avg_rating !== undefined) p.avg_rating = num(row.avg_rating) ?? null
  if (row.review_count !== undefined) p.review_count = num(row.review_count) ?? null
  return p
}

/**
 * A product preview from any list row shape (Search rows, Home rows where the
 * photo is `image` and the category is `category`, saved items, related items).
 */
export function toProductPreview(row: any, thumb?: string | null): ProductPreview | null {
  if (!row) return null
  const barcode = str(row.barcode)
  const name = str(row.name)
  if (!barcode || !name) return null

  const p: ProductPreview = { barcode, name }
  const status = str(row.status)
  if (status) p.status = status
  if (row.photo_front_url !== undefined) p.photo_front_url = row.photo_front_url ?? null
  else if (row.image !== undefined) p.photo_front_url = row.image ?? null
  if (thumb) p.thumb = thumb
  const category = str(one<any>(row.product_categories)?.name) ?? str(row.category)
  if (category) p.category = category
  const tier = row.partner_tier !== undefined ? row.partner_tier : one<any>(row.partner)?.partner_tier
  if (tier !== undefined) p.partner_tier = tier ?? null
  const created = str(row.created_at)
  if (created) p.created_at = created
  return p
}

const places = createHandoffStore<PlacePreview>()
const products = createHandoffStore<ProductPreview>()

/** Call from a place card's click handler, right before navigating to /place/:id. */
export function handOffPlace(row: any, thumb?: string | null): void {
  const p = toPlacePreview(row, thumb)
  if (p) places.put(p.id, p)
}

/** Call from a product card's click handler, right before navigating to /item/:barcode. */
export function handOffProduct(row: any, thumb?: string | null): void {
  const p = toProductPreview(row, thumb)
  if (p) products.put(p.barcode, p)
}

export function peekPlacePreview(id: string | number | null | undefined): PlacePreview | null {
  return places.get(id)
}

export function peekProductPreview(barcode: string | null | undefined): ProductPreview | null {
  return products.get(barcode)
}

/** Tests only. */
export function clearHandoffs(): void {
  places.clear()
  products.clear()
}

/**
 * Run below-the-fold work (reviews, view logs) once the detail page has painted and the
 * main thread is free, so it does not compete with the header and photo on a slow phone.
 */
export function runAfterPaint(fn: () => void, timeoutMs = 1200): void {
  const idle = (globalThis as any).requestIdleCallback as undefined | ((cb: () => void, o: { timeout: number }) => void)
  const raf = (globalThis as any).requestAnimationFrame as undefined | ((cb: () => void) => void)
  const later = () => (idle ? idle(fn, { timeout: timeoutMs }) : setTimeout(fn, 250))
  if (raf) raf(later)
  else later()
}
