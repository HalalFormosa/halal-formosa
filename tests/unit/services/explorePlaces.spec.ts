import { describe, it, expect, vi, beforeEach } from 'vitest'

// A chainable fake for supabase.from('locations').select()...abortSignal()
const queryResult = vi.hoisted(() => ({ value: { data: [] as any[], error: null as any } }))
const fromSpy = vi.hoisted(() => vi.fn())
vi.mock('@/plugins/supabaseClient', () => {
  const chain: any = {}
  for (const m of ['select', 'eq', 'gte', 'lte', 'order']) chain[m] = () => chain
  chain.abortSignal = () => Promise.resolve(queryResult.value)
  return { supabase: { from: (t: string) => { fromSpy(t); return chain } } }
})
const importLibrary = vi.hoisted(() => vi.fn(() => Promise.resolve({})))
vi.mock('@/plugins/googleMapsLoader', () => ({ default: { importLibrary } }))

const row = (id: number, lat: number, lng: number) => ({
  id, name: `P${id}`, lat, lng, image: null, type_id: 3, address: 'a', view_count: 2,
  created_at: '2026-01-01T00:00:00+00:00', tags: null, opening_hours: null, is_claimed: false,
  foodpanda_url: null, ubereats_url: null, location_types: { name: 'Halal Restaurant' },
  partner: [{ partner_tier: 'Gold' }]
})

async function freshModule() {
  vi.resetModules()
  localStorage.clear()
  return import('@/services/explorePlaces')
}

describe('exploreStartBounds', () => {
  it('covers the full-screen map the view opens with, around the given location', async () => {
    const m = await freshModule()
    const loc = { lat: 25.04, lng: 121.54 }
    const b = m.exploreStartBounds(loc, { width: 390, height: 844 })
    // Zoom 14: 360 / (256 * 2^14) degrees of longitude per pixel.
    const degPerPx = 360 / (256 * 2 ** 14)
    expect(b.east - b.west).toBeGreaterThanOrEqual(390 * degPerPx)
    expect(b.north - b.south).toBeGreaterThanOrEqual(844 * degPerPx * Math.cos((25.04 * Math.PI) / 180))
    expect(m.boundsContainPoint(b, loc)).toBe(true)
  })

  it('falls back to central Taipei at a wider zoom with no location', async () => {
    const m = await freshModule()
    const near = m.exploreStartBounds({ lat: 25.0343, lng: 121.5645 }, { width: 390, height: 844 })
    const none = m.exploreStartBounds(null, { width: 390, height: 844 })
    expect(m.exploreStartCenter(null)).toEqual(m.EXPLORE_DEFAULT_CENTER)
    expect(none.east - none.west).toBeCloseTo(2 * (near.east - near.west), 6)
  })
})

describe('placeFromRow', () => {
  it('maps a locations row to the shape Explore renders', async () => {
    const m = await freshModule()
    const p = m.placeFromRow(row(7, 25, 121))
    expect(p).toMatchObject({ id: 7, position: { lat: 25, lng: 121 }, typeId: 3, type: 'Halal Restaurant', partner_tier: 'Gold', tags: [] })
  })
})

describe('persistPlacesCache / loadCachedPlaces', () => {
  it('keeps places for the home area only, without the computed fields', async () => {
    const m = await freshModule()
    const center = { lat: 25.04, lng: 121.54 }
    const covered = m.padBounds(m.exploreStartBounds(center), 0.5)
    m.persistPlacesCache([{ ...m.placeFromRow(row(1, 25.04, 121.54)), isOpen: true, createdFromNow: 'x' }], covered, center)
    const cached = m.loadCachedPlaces(center)!
    expect(cached.map(p => p.id)).toEqual([1])
    expect(cached[0].isOpen).toBeUndefined()
    expect(m.loadCachedPlaces({ lat: 22.6, lng: 120.3 })).toBeNull() // another city's area
  })

  it('ignores a fetch that does not cover the home area', async () => {
    const m = await freshModule()
    const center = { lat: 25.04, lng: 121.54 }
    m.persistPlacesCache([m.placeFromRow(row(1, 22.6, 120.3))], { south: 22, north: 23, west: 120, east: 121 }, center)
    expect(m.loadCachedPlaces(center)).toBeNull()
  })
})

describe('warmUpExplore', () => {
  beforeEach(() => {
    fromSpy.mockClear()
    importLibrary.mockClear()
    queryResult.value = { data: [row(1, 25.0343, 121.5645)], error: null }
  })

  it('loads the Maps library and, with no cache, fetches places once for Explore to reuse', async () => {
    const m = await freshModule()
    m.warmUpExplore()
    expect(importLibrary).toHaveBeenCalledWith('maps')
    expect(importLibrary).toHaveBeenCalledWith('marker')
    expect(fromSpy).toHaveBeenCalledWith('locations')
    expect(fromSpy).toHaveBeenCalledWith('location_types')

    const got = await m.takePrefetchedPlaces(m.exploreStartBounds(null))
    expect(got?.rows.map(r => r.id)).toEqual([1])
    // written to the first-paint cache too
    expect(m.loadCachedPlaces(m.exploreStartCenter(null))?.length).toBe(1)
    // consumed once: a second open queries for itself
    expect(await m.takePrefetchedPlaces(m.exploreStartBounds(null))).toBeNull()
  })

  it('does not hand over places for an area it did not cover', async () => {
    const m = await freshModule()
    m.warmUpExplore()
    expect(await m.takePrefetchedPlaces({ south: 22, north: 22.1, west: 120, east: 120.1 })).toBeNull()
  })

  it('skips the places query when the cache already has the home area', async () => {
    const m = await freshModule()
    const center = m.exploreStartCenter(null)
    m.persistPlacesCache([m.placeFromRow(row(1, center.lat, center.lng))], m.padBounds(m.exploreStartBounds(null), 0.5), center)
    m.warmUpExplore()
    expect(fromSpy).not.toHaveBeenCalledWith('locations')
    expect(await m.takePrefetchedPlaces(m.exploreStartBounds(null))).toBeNull()
  })

  it('stands down once Explore has opened (Explore loads its own data)', async () => {
    const m = await freshModule()
    m.markExploreOpened()
    m.warmUpExplore()
    expect(importLibrary).not.toHaveBeenCalled()
    expect(fromSpy).not.toHaveBeenCalled()
  })

  it('a failed warm-up query leaves Explore to query for itself', async () => {
    queryResult.value = { data: null as any, error: { message: 'boom' } }
    const m = await freshModule()
    m.warmUpExplore()
    expect(await m.takePrefetchedPlaces(m.exploreStartBounds(null))).toBeNull()
  })
})
