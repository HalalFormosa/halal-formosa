// Explore's place data, shared by ExploreView and the warm-up that runs while
// the user is still on another tab (see warmUpExplore below).
//
// The warm-up makes the first Explore open fast: the Google Maps library is
// already downloaded and, on a fresh install, the nearby places are already in
// the local cache, so Explore paints real cards and pins instead of skeletons.
// It never creates a map (loading the library alone is not a billed map load),
// and it fetches places only when there is no cache at all (fresh install or a
// week unused), so Explore users get no extra queries: the open consumes the
// warm-up's result instead of running the same query again.
import { supabase } from '@/plugins/supabaseClient'
import mapsLoader from '@/plugins/googleMapsLoader'
import { userLocation } from '@/composables/useLocation'
import { exploreAreaKey, loadExploreCache, saveExploreCache } from '@/utils/exploreCache'
import { withTimeoutRetry } from '@/utils/requestTimeout'

export type MapBounds = { south: number; west: number; north: number; east: number }
export type LatLng = { lat: number; lng: number }

export type ExplorePlace = {
  id: number
  name: string
  address?: string | null
  position: { lat: number; lng: number }
  image?: string | null
  typeId: number | null
  type: string
  view_count?: number
  partner_tier?: 'Gold' | 'Silver' | 'Bronze'
  is_claimed?: boolean
  created_at?: string
  tags?: string[]
  description?: string | null
  isOpen?: boolean
  createdFromNow?: string
  foodpanda_url?: string | null
  ubereats_url?: string | null
  google_maps_url?: string | null
  opening_hours?: {
    periods?: Array<{ open: { day: number; time: string }; close: { day: number; time: string } }>
    weekday_text?: string[]
    mon?: { active: boolean; open: string; close: string }
    tue?: { active: boolean; open: string; close: string }
    wed?: { active: boolean; open: string; close: string }
    thu?: { active: boolean; open: string; close: string }
    fri?: { active: boolean; open: string; close: string }
    sat?: { active: boolean; open: string; close: string }
    sun?: { active: boolean; open: string; close: string }
  } | null
}

export const EXPLORE_DEFAULT_CENTER: LatLng = { lat: 25.0343, lng: 121.5645 }
export const PLACES_CACHE_KEY = 'locations'
export const LOCATION_TYPES_CACHE_KEY = 'location_types'
const PLACES_CACHE_MAX_ROWS = 150

/* ---------------- Bounds helpers ---------------- */
export function padBounds(b: MapBounds, ratio: number): MapBounds {
  const latPad = (b.north - b.south) * ratio
  const lngPad = (b.east - b.west) * ratio
  return { south: b.south - latPad, west: b.west - lngPad, north: b.north + latPad, east: b.east + lngPad }
}
export function boundsContainPoint(b: MapBounds, p: LatLng): boolean {
  return p.lat >= b.south && p.lat <= b.north && p.lng >= b.west && p.lng <= b.east
}
export function boundsContainBounds(outer: MapBounds, inner: MapBounds): boolean {
  return inner.south >= outer.south && inner.north <= outer.north && inner.west >= outer.west && inner.east <= outer.east
}

/** Where the map opens: the last known location, else central Taipei. */
export function exploreStartCenter(loc: LatLng | null | undefined = userLocation.value): LatLng {
  return loc ? { lat: loc.lat, lng: loc.lng } : EXPLORE_DEFAULT_CENTER
}
/** The zoom the map opens at (closer when we know where the user is). */
export function exploreStartZoom(loc: LatLng | null | undefined = userLocation.value): number {
  return loc ? 14 : 13
}

/**
 * The area the map will show when it opens (full-screen map at the start
 * zoom), computed before the map exists so the places query can start right
 * away. Matching the real viewport means the map's own first query is a
 * cache hit instead of a second download of the same places.
 */
export function exploreStartBounds(
  loc: LatLng | null | undefined = userLocation.value,
  viewport: { width: number; height: number } = { width: window.innerWidth || 390, height: window.innerHeight || 844 }
): MapBounds {
  const c = exploreStartCenter(loc)
  const degPerPx = 360 / (256 * 2 ** exploreStartZoom(loc))
  const margin = 1.1 // screen size rounding, a header/safe-area resize
  const halfLng = (viewport.width / 2) * degPerPx * margin
  const halfLat = (viewport.height / 2) * degPerPx * Math.cos((c.lat * Math.PI) / 180) * margin
  return { south: c.lat - halfLat, north: c.lat + halfLat, west: c.lng - halfLng, east: c.lng + halfLng }
}

/* ---------------- Query ---------------- */
const PLACES_SELECT = `
    id,
    name,
    lat,
    lng,
    image,
    type_id,
    address,
    view_count,
    created_at,
    tags,
    opening_hours,
    is_claimed,
    foodpanda_url,
    ubereats_url,
    google_maps_url,
    location_types(name),
    partner:partners(partner_tier)
  `

/** Approved, live places inside `b` (already padded by the caller). */
export function queryPlacesInBounds(b: MapBounds, onRetry?: () => void) {
  return withTimeoutRetry<any[]>((signal) =>
    supabase
      .from('locations')
      .select(PLACES_SELECT)
      .eq('approved', true)
      .eq('is_archived', false)
      .gte('lat', b.south)
      .lte('lat', b.north)
      .gte('lng', b.west)
      .lte('lng', b.east)
      .abortSignal(signal) as any,
    { onRetry }
  )
}

/** A places row as Explore uses it (isOpen / createdFromNow are added by the view). */
export function placeFromRow(loc: any): ExplorePlace {
  return {
    id: loc.id,
    name: loc.name,
    address: loc.address ?? null,
    position: { lat: loc.lat, lng: loc.lng },
    image: loc.image,
    typeId: loc.type_id,
    type: loc.location_types?.name ?? '',
    view_count: loc.view_count ?? 0,
    partner_tier: Array.isArray(loc.partner) ? loc.partner[0]?.partner_tier : loc.partner?.partner_tier,
    is_claimed: loc.is_claimed ?? false,
    created_at: loc.created_at,
    tags: loc.tags || [],
    opening_hours: loc.opening_hours,
    foodpanda_url: loc.foodpanda_url ?? null,
    ubereats_url: loc.ubereats_url ?? null,
    google_maps_url: loc.google_maps_url ?? null
  }
}

/* ---------------- Local cache (first paint) ---------------- */
/**
 * Keep the nearest places to `center` for the next open. Only fetches that
 * cover `center` are kept, so panning elsewhere doesn't replace the first-paint
 * data with some unrelated region.
 */
export function persistPlacesCache(places: ExplorePlace[], covered: MapBounds, center: LatLng): void {
  if (!boundsContainPoint(covered, center)) return
  const dist = (p: ExplorePlace) => (p.position.lat - center.lat) ** 2 + (p.position.lng - center.lng) ** 2
  const slim = [...places]
    .sort((a, b) => dist(a) - dist(b))
    .slice(0, PLACES_CACHE_MAX_ROWS)
    .map(p => {
      // isOpen / createdFromNow are recomputed on load, so don't store them
      const rest: ExplorePlace = { ...p }
      delete rest.isOpen
      delete rest.createdFromNow
      return rest
    })
  saveExploreCache(PLACES_CACHE_KEY, slim, exploreAreaKey(center.lat, center.lng))
}

export function loadCachedPlaces(center: LatLng): ExplorePlace[] | null {
  return loadExploreCache<ExplorePlace[]>(PLACES_CACHE_KEY, { area: exploreAreaKey(center.lat, center.lng) })
}

/* ---------------- Warm-up ---------------- */
type Prefetched = { covered: MapBounds; rows: any[]; at: number }
let prefetch: Promise<Prefetched | null> | null = null
const PREFETCH_MAX_AGE_MS = 5 * 60 * 1000

/**
 * The warm-up's places, if they cover `wanted` and are fresh: lets Explore's
 * first query reuse them (waiting for it if it's still in flight) instead of
 * downloading the same rows again. Consumed once.
 */
export async function takePrefetchedPlaces(wanted: MapBounds): Promise<Prefetched | null> {
  if (!prefetch) return null
  const pending = prefetch
  prefetch = null
  const got = await pending
  if (!got || Date.now() - got.at > PREFETCH_MAX_AGE_MS) return null
  return boundsContainBounds(got.covered, wanted) ? got : null
}

let warmUpStarted = false
let exploreOpened = false

/** Explore mounted: from here on it loads its own data, so the warm-up stands down. */
export function markExploreOpened(): void {
  exploreOpened = true
}

/**
 * Get Explore ready while the user is elsewhere: load the Google Maps
 * library, and on a fresh install (no cached places/categories) fetch the
 * nearby places and categories into the local cache.
 */
export function warmUpExplore(): void {
  if (warmUpStarted || exploreOpened) return
  warmUpStarted = true

  const conn = (navigator as any).connection
  const saveData = !!conn?.saveData

  // The script files only; no map is created here.
  if (!saveData) {
    void Promise.all([mapsLoader.importLibrary('maps'), mapsLoader.importLibrary('marker')]).catch(() => {})
  }

  const center = exploreStartCenter()
  if (!loadCachedPlaces(center)?.length) {
    const covered = padBounds(exploreStartBounds(), 0.5) // same padding as ExploreView
    prefetch = queryPlacesInBounds(covered).then(({ data, error }) => {
      if (error || !data) return null
      persistPlacesCache(data.map(placeFromRow), covered, center)
      return { covered, rows: data, at: Date.now() }
    }).catch(() => null)
  }

  if (!loadExploreCache(LOCATION_TYPES_CACHE_KEY)) {
    void withTimeoutRetry<any[]>((signal) =>
      supabase
        .from('location_types')
        .select('id, name, color, emoji, icon, icon_url')
        .eq('is_active', true)
        .order('sort_order', { ascending: true })
        .order('name', { ascending: true })
        .abortSignal(signal) as any
    ).then(({ data, error }) => {
      if (!error && data) saveExploreCache(LOCATION_TYPES_CACHE_KEY, data)
    }).catch(() => {})
  }
}

/**
 * Run warmUpExplore once the app has settled (a few seconds after launch, at
 * an idle moment), so it never competes with the screen the user opened.
 */
export function scheduleExploreWarmUp(delayMs = 2500): void {
  const idle: (cb: () => void) => void = (window as any).requestIdleCallback
    ? (cb) => (window as any).requestIdleCallback(cb, { timeout: 3000 })
    : (cb) => setTimeout(cb, 0)
  setTimeout(() => idle(warmUpExplore), delayMs)
}
