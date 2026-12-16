import { supabase } from '@/plugins/supabaseClient'
import { filteredFeedParams, type DiscoverFilters } from '@/utils/discoverFilters'
import type {
  DiscoverPost, DiscoveryProgress, DiscoveryResult, FeedSurface, LovedProduct,
} from '@/types/Discover'

export const DISCOVER_PAGE_SIZE = 20
export const LOVED_PAGE_SIZE = 50
export const DISCOVERY_MILESTONES = [3, 6, 10] as const
/** A product counts as discovered after its details have been open this long. */
export const DISCOVERY_DWELL_MS = 3000

/** The Asia/Taipei calendar date as yyyymmdd. Seeds the feed order so it is stable for the whole day. */
export function taipeiSeed(now: Date = new Date()): number {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
  return Number(parts.replace(/-/g, ''))
}

function toPost(r: any): DiscoverPost {
  return {
    id: r.id, barcode: r.barcode, name: r.name, status: r.status, photoFrontUrl: r.photo_front_url ?? null,
    categoryName: r.category_name ?? null, partnerTier: r.partner_tier ?? null,
    loveCount: r.love_count ?? 0, viewCount: r.view_count ?? 0, createdAt: r.created_at,
    storeNames: r.store_names ?? [], contributorName: r.contributor_name ?? null,
    contributorIsAlias: r.contributor_is_alias === true, viewerLoved: r.viewer_loved === true, viewerSaved: r.viewer_saved === true,
    saveCount: r.save_count ?? 0, shareCount: r.share_count ?? 0,
  }
}

/**
 * One page of Discover. Products the signed-in person already discovered are left out (Browse still lists everything).
 * `loadedIds` are the cards already on screen: with them the next page is always the first page of what is left, so
 * products turning "seen" while scrolling can never make the paging skip anything.
 */
export async function fetchDiscoverFeed(page: number, seed: number, filters?: DiscoverFilters, loadedIds?: string[]): Promise<DiscoverPost[]> {
  const paging = { p_limit: DISCOVER_PAGE_SIZE, p_offset: loadedIds ? 0 : page * DISCOVER_PAGE_SIZE, p_seed: seed }
  const extra = filteredFeedParams(filters) ?? { p_sort: 'feed' }
  const { data, error } = await supabase.rpc('discover_feed_filtered', {
    ...paging, ...extra, p_unseen: true, p_exclude_ids: loadedIds?.length ? loadedIds : null,
  })
  if (error) throw new Error(error.message)
  const posts: DiscoverPost[] = (data ?? []).map(toPost)
  await attachDescriptions(posts)
  return posts
}

/** Adds each product's description and back photo for the card. Best effort: the feed works without them. */
async function attachDescriptions(posts: DiscoverPost[]): Promise<void> {
  if (!posts.length) return
  try {
    const { data } = await supabase.from('products').select('id, description, photo_back_url').in('id', posts.map((p) => p.id))
    const byId = new Map<string, any>((data ?? []).map((r: any) => [r.id, r]))
    for (const p of posts) {
      const r = byId.get(p.id)
      p.description = r?.description ?? null
      p.photoBackUrl = r?.photo_back_url || null
    }
  } catch { /* leave descriptions empty */ }
}

export interface ContributorSummary { name: string; isAlias: boolean; productCount: number; loveTotal: number; avatarUrl: string | null; placeCount: number; reviewCount: number; viewTotal: number; bio: string | null; isSelf: boolean; rank: number | null; showcase: { category: string; tier: number; icon: string } | null }

/** The profile header for whoever added this product (or, with 'me', the signed-in person): public name, or the themed alias when private. */
export async function fetchContributorSummary(productId: string): Promise<ContributorSummary | null> {
  const { data, error } = await supabase.rpc('discover_contributor_summary', { p_by_product: productId === 'me' ? null : productId })
  if (error) throw new Error(error.message)
  const r = Array.isArray(data) ? data[0] : data
  if (!r) return null
  return { name: r.contributor_name, isAlias: r.is_alias === true, productCount: r.product_count ?? 0, loveTotal: r.love_total ?? 0, avatarUrl: r.avatar_url || null, placeCount: r.place_count ?? 0, reviewCount: r.review_count ?? 0, viewTotal: Number(r.view_total ?? 0), bio: r.bio || null, isSelf: r.is_self === true, rank: r.leaderboard_rank ?? null, showcase: r.showcase_category ? { category: r.showcase_category, tier: r.showcase_tier, icon: r.showcase_icon } : null }
}

/** Everything the person who added this product has posted, newest first. */
export async function fetchContributorPosts(productId: string, page: number): Promise<DiscoverPost[]> {
  const { data, error } = await supabase.rpc('discover_feed_filtered', {
    p_limit: DISCOVER_PAGE_SIZE, p_offset: page * DISCOVER_PAGE_SIZE, p_seed: 0, p_sort: 'recent',
    ...(productId === 'me' ? { p_by_self: true } : { p_by_product: productId }),
  })
  if (error) throw new Error(error.message)
  return (data ?? []).map(toPost)
}

export interface StoreSummary { name: string; logoUrl: string | null; website: string | null; productCount: number; halalCount: number; muslimFriendlyCount: number; loveTotal: number; viewTotal: number }

/** The header numbers for one store's page. */
export async function fetchStoreSummary(storeId: string): Promise<StoreSummary | null> {
  const { data, error } = await supabase.rpc('discover_store_summary', { p_store_id: storeId })
  if (error) throw new Error(error.message)
  const r = Array.isArray(data) ? data[0] : data
  if (!r) return null
  return { name: r.name, logoUrl: r.logo_url || null, website: r.website || null, productCount: r.product_count ?? 0, halalCount: r.halal_count ?? 0, muslimFriendlyCount: r.muslim_friendly_count ?? 0, loveTotal: Number(r.love_total ?? 0), viewTotal: Number(r.view_total ?? 0) }
}

/** Every approved product the store carries, newest first. */
export async function fetchStorePosts(storeId: string, page: number): Promise<DiscoverPost[]> {
  const { data, error } = await supabase.rpc('discover_feed_filtered', {
    p_limit: DISCOVER_PAGE_SIZE, p_offset: page * DISCOVER_PAGE_SIZE, p_seed: 0, p_sort: 'recent', p_store_ids: [storeId],
  })
  if (error) throw new Error(error.message)
  return (data ?? []).map(toPost)
}

export interface ContributorPlace { id: number; name: string; image: string | null; address: string | null; halalStatus: string | null; avgRating: number | null; reviewCount: number; viewCount: number }
export const PLACES_PAGE_SIZE = 24

/** Places the person added (approved only), newest first. 'me' means the signed-in person. */
export async function fetchContributorPlaces(productId: string, page: number): Promise<ContributorPlace[]> {
  const { data, error } = await supabase.rpc('discover_contributor_places', {
    p_by_product: productId === 'me' ? null : productId, p_limit: PLACES_PAGE_SIZE, p_offset: page * PLACES_PAGE_SIZE,
  })
  if (error) throw new Error(error.message)
  return (data ?? []).map((r: any) => ({
    id: r.id, name: r.name, image: r.image || null, address: r.address || null, halalStatus: r.halal_status || null,
    avgRating: r.avg_rating ?? null, reviewCount: r.review_count ?? 0, viewCount: r.view_count ?? 0,
  }))
}

export interface ContributorReview { kind: 'place' | 'product'; targetId: string; targetName: string; targetImage: string | null; targetCode: string | null; rating: number | null; comment: string | null; createdAt: string }
export const REVIEWS_PAGE_SIZE = 20

/** What this person has written about places and products, newest first. */
export async function fetchContributorReviews(productId: string, page: number): Promise<ContributorReview[]> {
  const { data, error } = await supabase.rpc('discover_contributor_reviews', {
    p_by_product: productId === 'me' ? null : productId, p_limit: REVIEWS_PAGE_SIZE, p_offset: page * REVIEWS_PAGE_SIZE,
  })
  if (error) throw new Error(error.message)
  return (data ?? []).map((r: any) => ({
    kind: r.kind === 'product' ? 'product' : 'place', targetId: String(r.target_id), targetName: r.target_name || '', targetImage: r.target_image || null,
    targetCode: r.target_code || null, rating: r.rating ?? null, comment: (r.comment || '').trim() || null, createdAt: r.created_at,
  }))
}

/** How many products this person has discovered, out of all that can be discovered. */
export async function fetchDiscoverProgress(): Promise<{ seen: number; total: number } | null> {
  const { data, error } = await supabase.rpc('discover_progress')
  if (error) return null
  const row = Array.isArray(data) ? data[0] : data
  if (!row || typeof row.total !== 'number') return null
  return { seen: Number(row.seen) || 0, total: row.total }
}

/** Whether this person hearted a sponsored card, and its public heart count. */
export async function fetchAdLove(kind: string, id: string): Promise<{ loved: boolean; count: number }> {
  const { data, error } = await supabase.rpc('house_ad_love_info', { p_kind: kind, p_id: id })
  if (error) return { loved: false, count: 0 }
  const r = Array.isArray(data) ? data[0] : data
  return { loved: r?.loved === true, count: r?.love_count ?? 0 }
}

/** Hearts or un-hearts a sponsored card. Resolves to the new public count; rejects when signed out. */
export async function setAdLove(kind: string, id: string, loved: boolean): Promise<number> {
  const { data, error } = await supabase.rpc('set_house_ad_love', { p_kind: kind, p_id: id, p_loved: loved })
  if (error) throw new Error(error.message)
  return data as number
}

/** Counts one share (once per person per product per day). Resolves to the product's new share count, or null for a guest. */
export async function recordProductShare(productId: string): Promise<number | null> {
  const { data, error } = await supabase.rpc('record_product_share', { p_product_id: productId })
  if (error) return null
  return typeof data === 'number' ? data : null
}

/** Loves or unloves. Resolves to the product's new public love count; rejects with the server's code as the message. */
export async function setProductLove(productId: string, loved: boolean, surface: FeedSurface | 'details' = 'details'): Promise<number> {
  const { data, error } = await supabase.rpc('set_product_love', { p_product_id: productId, p_loved: loved, p_surface: surface })
  if (error) throw new Error(error.message)
  return data as number
}

export async function fetchLovedProducts(page: number): Promise<LovedProduct[]> {
  const { data, error } = await supabase.rpc('my_loved_products', { p_limit: LOVED_PAGE_SIZE, p_offset: page * LOVED_PAGE_SIZE })
  if (error) throw new Error(error.message)
  return (data ?? []).map((r: any) => ({
    id: r.id, barcode: r.barcode, name: r.name, status: r.status, photoFrontUrl: r.photo_front_url ?? null,
    loveCount: r.love_count ?? 0, lovedAt: r.loved_at,
  }))
}

export async function recordProductDiscovery(productId: string): Promise<DiscoveryResult> {
  const { data, error } = await supabase.rpc('record_product_discovery', { p_product_id: productId })
  if (error) throw new Error(error.message)
  return {
    countToday: data?.count_today ?? 0, awardedNow: data?.awarded_now ?? 0, milestonesHit: data?.milestones_hit ?? [],
    isNew: data?.new === true, guest: data?.guest === true,
  }
}

export async function getDiscoveryProgress(): Promise<DiscoveryProgress> {
  try {
    const { data, error } = await supabase.rpc('discovery_progress_today')
    if (error || !data) return { countToday: 0, milestonesHit: [] }
    return { countToday: data.count_today ?? 0, milestonesHit: data.milestones_hit ?? [] }
  } catch {
    return { countToday: 0, milestonesHit: [] }
  }
}

let impressionsFlag: boolean | null = null
export function resetImpressionsFlagCache() { impressionsFlag = null }

/** Whether the owner has switched feed impression counting on (app_config). Read once per session; off on any error. */
export async function isImpressionsEnabled(): Promise<boolean> {
  if (impressionsFlag !== null) return impressionsFlag
  try {
    const { data, error } = await supabase.from('app_config').select('value').eq('key', 'discover_impressions_enabled').maybeSingle()
    impressionsFlag = !error && data?.value === 'true'
  } catch {
    impressionsFlag = false
  }
  return impressionsFlag
}

export async function recordFeedImpressions(ids: string[], surface: FeedSurface): Promise<void> {
  if (ids.length === 0) return
  try {
    await supabase.rpc('record_feed_impressions', { p_product_ids: ids, p_surface: surface })
  } catch { /* non-critical */ }
}
