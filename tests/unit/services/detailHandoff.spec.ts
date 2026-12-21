import { describe, it, expect, beforeEach } from 'vitest'
import {
  createHandoffStore,
  toPlacePreview,
  toProductPreview,
  handOffPlace,
  handOffProduct,
  peekPlacePreview,
  peekProductPreview,
  clearHandoffs,
} from '@/services/detailHandoff'

describe('createHandoffStore', () => {
  it('returns what was put, by string or number key, without removing it', () => {
    const s = createHandoffStore<{ n: number }>()
    s.put(7, { n: 1 })
    expect(s.get('7')).toEqual({ n: 1 })
    expect(s.get(7)).toEqual({ n: 1 })
    expect(s.get(7)).toEqual({ n: 1 }) // still there (the page may set up twice)
  })

  it('returns null for unknown, empty and missing keys', () => {
    const s = createHandoffStore<number>()
    expect(s.get(1)).toBeNull()
    expect(s.get('')).toBeNull()
    expect(s.get(null)).toBeNull()
    expect(s.get(undefined)).toBeNull()
  })

  it('expires entries after the TTL', () => {
    let t = 1000
    const s = createHandoffStore<string>({ ttlMs: 100, now: () => t })
    s.put('a', 'x')
    t += 100
    expect(s.get('a')).toBe('x')
    t += 1
    expect(s.get('a')).toBeNull()
    expect(s.size).toBe(0)
  })

  it('keeps only the newest `max` entries, and a re-put counts as newest', () => {
    const s = createHandoffStore<number>({ max: 2 })
    s.put('a', 1)
    s.put('b', 2)
    s.put('a', 3) // refresh a
    s.put('c', 4) // evicts b, the oldest
    expect(s.get('a')).toBe(3)
    expect(s.get('b')).toBeNull()
    expect(s.get('c')).toBe(4)
    expect(s.size).toBe(2)
  })

  it('replaces an entry put again under the same key', () => {
    const s = createHandoffStore<string>()
    s.put(1, 'old')
    s.put(1, 'new')
    expect(s.get(1)).toBe('new')
  })
})

describe('toPlacePreview', () => {
  it('reads an Explore place (position, type, tier, claimed)', () => {
    const p = toPlacePreview({
      id: 37, name: 'Cafe', image: 'https://x/full.jpg', type: 'Restaurant', address: 'Da\'an',
      position: { lat: 25.03, lng: 121.56 }, partner_tier: 'Gold', is_claimed: true, view_count: 3,
    }, 'https://x/thumb.jpg')
    expect(p).toEqual({
      id: 37, name: 'Cafe', image: 'https://x/full.jpg', thumb: 'https://x/thumb.jpg', type: 'Restaurant',
      address: 'Da\'an', lat: 25.03, lng: 121.56, partner_tier: 'Gold', is_claimed: true,
    })
  })

  it('reads a saved-location row with nested type and partner arrays', () => {
    const p = toPlacePreview({
      id: '5', name: 'Masjid', address: null, image: null,
      location_types: [{ name: 'Mosque' }], partner: [{ partner_tier: 'Silver' }],
    })
    expect(p).toEqual({ id: 5, name: 'Masjid', address: null, image: null, type: 'Mosque', partner_tier: 'Silver' })
  })

  it('keeps ratings only when the row has them (null stays null, missing stays unknown)', () => {
    expect(toPlacePreview({ id: 1, name: 'A', avg_rating: 4.5, review_count: 2 })).toMatchObject({ avg_rating: 4.5, review_count: 2 })
    expect(toPlacePreview({ id: 1, name: 'A', avg_rating: null, review_count: null })).toMatchObject({ avg_rating: null, review_count: null })
    const unknown = toPlacePreview({ id: 1, name: 'A' })!
    expect('review_count' in unknown).toBe(false)
    expect('avg_rating' in unknown).toBe(false)
  })

  it('treats an empty type (Home rows without a type) as unknown', () => {
    expect('type' in toPlacePreview({ id: 1, name: 'A', type: '' })!).toBe(false)
  })

  it('ignores a half-known position and a non-boolean claimed flag', () => {
    const p = toPlacePreview({ id: 1, name: 'A', lat: 25, is_claimed: null })!
    expect('lat' in p).toBe(false)
    expect('is_claimed' in p).toBe(false)
  })

  it('returns null without an id or a name', () => {
    expect(toPlacePreview(null)).toBeNull()
    expect(toPlacePreview({ name: 'A' })).toBeNull()
    expect(toPlacePreview({ id: 'abc', name: 'A' })).toBeNull()
    expect(toPlacePreview({ id: 1, name: ' ' })).toBeNull()
  })
})

describe('toProductPreview', () => {
  it('reads a Search row (photo_front_url, nested category and partner)', () => {
    const p = toProductPreview({
      barcode: '4710', name: 'Noodles', status: 'Halal', photo_front_url: 'https://x/front.jpg',
      product_categories: { name: 'Noodles' }, partner: { partner_tier: 'Gold' }, created_at: '2026-01-01T00:00:00Z',
    }, 'https://x/front_thumb.jpg')
    expect(p).toEqual({
      barcode: '4710', name: 'Noodles', status: 'Halal', photo_front_url: 'https://x/front.jpg',
      thumb: 'https://x/front_thumb.jpg', category: 'Noodles', partner_tier: 'Gold', created_at: '2026-01-01T00:00:00Z',
    })
  })

  it('reads a Home row (image + category fields)', () => {
    const p = toProductPreview({ barcode: '1', name: 'Tea', status: 'Syubhah', image: 'https://x/a.jpg', category: 'Drinks', partner_tier: undefined })
    expect(p).toEqual({ barcode: '1', name: 'Tea', status: 'Syubhah', photo_front_url: 'https://x/a.jpg', category: 'Drinks' })
  })

  it('returns null without a barcode or a name', () => {
    expect(toProductPreview({ name: 'A' })).toBeNull()
    expect(toProductPreview({ barcode: '1' })).toBeNull()
    expect(toProductPreview(undefined)).toBeNull()
  })
})

describe('module hand-off', () => {
  beforeEach(() => clearHandoffs())

  it('hands a place to the detail page by id (string route param)', () => {
    handOffPlace({ id: 12, name: 'Cafe', type: 'Restaurant' })
    expect(peekPlacePreview('12')).toMatchObject({ id: 12, name: 'Cafe', type: 'Restaurant' })
    expect(peekPlacePreview('13')).toBeNull()
  })

  it('hands a product to the detail page by barcode', () => {
    handOffProduct({ barcode: '4710', name: 'Noodles', status: 'Halal' })
    expect(peekProductPreview('4710')).toMatchObject({ name: 'Noodles', status: 'Halal' })
    expect(peekProductPreview('9999')).toBeNull()
  })

  it('does nothing for rows it cannot use', () => {
    handOffPlace({ name: 'no id' })
    handOffProduct({ name: 'no barcode' })
    expect(peekPlacePreview('undefined')).toBeNull()
    expect(peekProductPreview('undefined')).toBeNull()
  })
})

describe('runAfterPaint', () => {
  it('runs the callback later, not synchronously', async () => {
    const { runAfterPaint } = await import('@/services/detailHandoff')
    let ran = false
    await new Promise<void>((resolve) => {
      runAfterPaint(() => { ran = true; resolve() }, 50)
      expect(ran).toBe(false)
    })
    expect(ran).toBe(true)
  })
})
