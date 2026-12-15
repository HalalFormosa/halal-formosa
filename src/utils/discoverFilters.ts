import type { DiscoverPost } from '@/types/Discover'

export interface DiscoverFilters {
  statuses: string[]
  categoryNames: string[]
  storeNames: string[]
  sort: 'recent' | 'views' | 'trending' | 'for_you'
}

export const NO_DISCOVER_FILTERS: DiscoverFilters = { statuses: [], categoryNames: [], storeNames: [], sort: 'recent' }

export function hasDiscoverFilters(f: DiscoverFilters): boolean {
  return f.statuses.length > 0 || f.categoryNames.length > 0 || f.storeNames.length > 0
}

const norm = (s: string) => s.trim().toLowerCase()

/**
 * The same status, category and store filters as Browse, applied to the posts loaded so far.
 * "Newest" and "Most viewed" re-order them; the other sorts keep the feed's own order.
 */
export function applyDiscoverFilters(posts: DiscoverPost[], f: DiscoverFilters): DiscoverPost[] {
  const statuses = new Set(f.statuses)
  const cats = new Set(f.categoryNames.map(norm))
  const stores = new Set(f.storeNames.map(norm))
  const out = posts.filter((p) => {
    if (statuses.size && !statuses.has(p.status)) return false
    if (cats.size && !(p.categoryName && cats.has(norm(p.categoryName)))) return false
    if (stores.size && !(p.storeNames ?? []).some((s) => stores.has(norm(s)))) return false
    return true
  })
  if (f.sort === 'recent' && hasDiscoverFilters(f)) return [...out].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  if (f.sort === 'views') return [...out].sort((a, b) => b.viewCount - a.viewCount)
  return out
}
