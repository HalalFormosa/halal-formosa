/** Where a love came from (for analytics). */
export type LoveSource = 'feed' | 'details' | 'loved_list'
/** Where products were shown (for stats). */
export type FeedSurface = 'discover_feed' | 'discover_rail' | 'story'
export type ProductVerdict = 'Halal' | 'Muslim-friendly' | 'Syubhah' | 'Haram'

export interface DiscoverPost {
  id: string
  barcode: string
  name: string
  status: ProductVerdict
  photoFrontUrl: string | null
  categoryName: string | null
  partnerTier: string | null
  loveCount: number
  viewCount: number
  createdAt: string
  storeNames: string[]
  contributorName: string | null
  contributorIsAlias: boolean
  /** Short description for the card's quick glance; empty until loaded or when the product has none. */
  description?: string | null
  /** How many people saved it / shared it. */
  saveCount?: number
  shareCount?: number
  /** Back-of-pack photo for the swipe carousel; empty until loaded or when there is none. */
  photoBackUrl?: string | null
  viewerLoved: boolean
  viewerSaved: boolean
}

export interface DiscoveryResult {
  countToday: number
  awardedNow: number
  milestonesHit: number[]
  isNew: boolean
  guest: boolean
}

export interface DiscoveryProgress {
  countToday: number
  milestonesHit: number[]
}

export interface LovedProduct {
  id: string
  barcode: string
  name: string
  status: ProductVerdict
  photoFrontUrl: string | null
  loveCount: number
  lovedAt: string
}
