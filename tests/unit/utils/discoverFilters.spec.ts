import { describe, it, expect } from 'vitest'
import { filteredFeedParams, hasDiscoverFilters, NO_DISCOVER_FILTERS } from '@/utils/discoverFilters'

describe('filteredFeedParams', () => {
  it('uses the plain feed with no filters and the default sort', () => {
    expect(filteredFeedParams(undefined)).toBeNull()
    expect(filteredFeedParams(NO_DISCOVER_FILTERS)).toBeNull()
    expect(filteredFeedParams({ ...NO_DISCOVER_FILTERS, sort: 'trending' })).toBeNull()
  })
  it('sends filters, with null for the ones not chosen', () => {
    expect(filteredFeedParams({ ...NO_DISCOVER_FILTERS, statuses: ['Halal'], categoryIds: [3] })).toEqual({
      p_sort: 'recent', p_store_ids: null, p_category_ids: [3], p_statuses: ['Halal'],
    })
  })
  it('most viewed goes to the server even without a filter', () => {
    expect(filteredFeedParams({ ...NO_DISCOVER_FILTERS, sort: 'views' })?.p_sort).toBe('views')
  })
  it('trending and for-you keep the feed order when filtered', () => {
    expect(filteredFeedParams({ ...NO_DISCOVER_FILTERS, storeIds: ['s1'], sort: 'for_you' })?.p_sort).toBe('feed')
  })
  it('knows when a filter is active', () => {
    expect(hasDiscoverFilters(NO_DISCOVER_FILTERS)).toBe(false)
    expect(hasDiscoverFilters({ ...NO_DISCOVER_FILTERS, statuses: ['Haram'] })).toBe(true)
  })
})
