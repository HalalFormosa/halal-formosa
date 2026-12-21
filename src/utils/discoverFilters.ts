export interface DiscoverFilters {
  statuses: string[]
  categoryIds: number[]
  storeIds: string[]
  sort: 'recent' | 'views' | 'trending' | 'for_you'
}

export const NO_DISCOVER_FILTERS: DiscoverFilters = { statuses: [], categoryIds: [], storeIds: [], sort: 'recent' }

export function hasDiscoverFilters(f: DiscoverFilters): boolean {
  return f.statuses.length > 0 || f.categoryIds.length > 0 || f.storeIds.length > 0
}

/**
 * Arguments for the server's filtered feed, or null when the plain daily feed applies (no filter, newest/default sort).
 * "Most viewed" and "Newest" (with a filter) re-order on the server; Trending and For You keep the feed's own order.
 */
export function filteredFeedParams(f: DiscoverFilters | undefined) {
  if (!f) return null
  const filtered = hasDiscoverFilters(f)
  if (!filtered && f.sort !== 'views') return null
  return {
    p_sort: f.sort === 'views' ? 'views' : f.sort === 'recent' ? 'recent' : 'feed',
    p_store_ids: f.storeIds.length ? f.storeIds : null,
    p_category_ids: f.categoryIds.length ? f.categoryIds : null,
    p_statuses: f.statuses.length ? f.statuses : null,
  }
}
