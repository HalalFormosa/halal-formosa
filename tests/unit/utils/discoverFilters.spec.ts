import { describe, it, expect } from 'vitest'
import { applyDiscoverFilters, hasDiscoverFilters, NO_DISCOVER_FILTERS } from '@/utils/discoverFilters'
import type { DiscoverPost } from '@/types/Discover'

const p = (id: string, over: Partial<DiscoverPost>): DiscoverPost => ({
  id, barcode: id, name: id, status: 'Halal', photoFrontUrl: null, categoryName: 'Snacks', partnerTier: null, loveCount: 0, viewCount: 0,
  createdAt: '2026-12-01T00:00:00Z', storeNames: ['7-Eleven'], contributorName: null, contributorIsAlias: false, viewerLoved: false, viewerSaved: false, ...over,
})
const posts = [
  p('a', { status: 'Halal', viewCount: 5, createdAt: '2026-12-01T00:00:00Z' }),
  p('b', { status: 'Haram', categoryName: 'Drinks', storeNames: ['FamilyMart'], viewCount: 50, createdAt: '2026-12-03T00:00:00Z' }),
  p('c', { status: 'Halal', categoryName: 'Drinks', viewCount: 20, createdAt: '2026-12-02T00:00:00Z' }),
]

describe('applyDiscoverFilters', () => {
  it('no filters keeps the feed order', () => {
    expect(applyDiscoverFilters(posts, NO_DISCOVER_FILTERS).map((x) => x.id)).toEqual(['a', 'b', 'c'])
  })
  it('filters by status, category and store (case-insensitive)', () => {
    expect(applyDiscoverFilters(posts, { ...NO_DISCOVER_FILTERS, statuses: ['Halal'] }).map((x) => x.id)).toEqual(['c', 'a'])
    expect(applyDiscoverFilters(posts, { ...NO_DISCOVER_FILTERS, categoryNames: ['drinks'], statuses: ['Halal'] }).map((x) => x.id)).toEqual(['c'])
    expect(applyDiscoverFilters(posts, { ...NO_DISCOVER_FILTERS, storeNames: ['familymart'] }).map((x) => x.id)).toEqual(['b'])
  })
  it('most viewed sorts by views', () => {
    expect(applyDiscoverFilters(posts, { ...NO_DISCOVER_FILTERS, sort: 'views' }).map((x) => x.id)).toEqual(['b', 'c', 'a'])
  })
  it('knows when a filter is active', () => {
    expect(hasDiscoverFilters(NO_DISCOVER_FILTERS)).toBe(false)
    expect(hasDiscoverFilters({ ...NO_DISCOVER_FILTERS, statuses: ['Haram'] })).toBe(true)
  })
})
