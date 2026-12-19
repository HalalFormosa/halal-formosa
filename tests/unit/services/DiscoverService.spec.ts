import { describe, it, expect, vi, beforeEach } from 'vitest'
import { supabase } from '@/plugins/supabaseClient'
import {
  taipeiSeed, fetchDiscoverFeed, setProductLove, fetchLovedProducts, recordProductDiscovery,
  getDiscoveryProgress, isImpressionsEnabled, recordFeedImpressions, resetImpressionsFlagCache,
} from '@/services/DiscoverService'

const rpc = vi.fn()
const maybeSingle = vi.fn()
const from = vi.fn(() => ({ select: () => ({ eq: () => ({ maybeSingle }) }) }))
;(supabase as any).rpc = rpc
;(supabase as any).from = from

beforeEach(() => { rpc.mockReset(); maybeSingle.mockReset(); from.mockClear(); resetImpressionsFlagCache() })

describe('taipeiSeed', () => {
  it('is the Taipei calendar date as yyyymmdd', () => {
    expect(taipeiSeed(new Date('2026-12-07T17:30:00Z'))).toBe(20261208)
    expect(taipeiSeed(new Date('2026-12-07T15:59:00Z'))).toBe(20261207)
  })
})

describe('fetchDiscoverFeed', () => {
  it('pages by 20 and maps snake_case rows', async () => {
    rpc.mockResolvedValue({ data: [{
      id: 'p1', barcode: '123', name: 'Wafer', status: 'Halal', photo_front_url: 'u', category_name: 'Snacks', partner_tier: null,
      love_count: 3, view_count: 9, created_at: '2026-12-01T00:00:00Z', store_names: ['7-Eleven'],
      contributor_name: 'Mochi', contributor_is_alias: true, viewer_loved: true, viewer_saved: false,
    }], error: null })
    const posts = await fetchDiscoverFeed(2, 20261207)
    expect(rpc).toHaveBeenCalledWith('discover_feed_filtered', { p_limit: 20, p_offset: 40, p_seed: 20261207, p_sort: 'feed', p_unseen: true, p_exclude_ids: null })
    expect(posts[0]).toEqual({
      id: 'p1', barcode: '123', name: 'Wafer', status: 'Halal', photoFrontUrl: 'u', categoryName: 'Snacks', partnerTier: null,
      loveCount: 3, viewCount: 9, createdAt: '2026-12-01T00:00:00Z', storeNames: ['7-Eleven'],
      contributorName: 'Mochi', contributorIsAlias: true, viewerLoved: true, viewerSaved: false, saveCount: 0, shareCount: 0,
    })
  })
  it('with the cards already shown it always asks for the first page of what is left', async () => {
    rpc.mockResolvedValue({ data: [], error: null })
    await fetchDiscoverFeed(3, 1, undefined, ['a', 'b'])
    expect(rpc).toHaveBeenCalledWith('discover_feed_filtered', expect.objectContaining({ p_offset: 0, p_unseen: true, p_exclude_ids: ['a', 'b'] }))
  })
  it('throws when the server errors', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'boom' } })
    await expect(fetchDiscoverFeed(0, 1)).rejects.toThrow('boom')
  })
})

describe('setProductLove', () => {
  it('returns the new count', async () => {
    rpc.mockResolvedValue({ data: 5, error: null })
    await expect(setProductLove('p1', true, 'discover_feed')).resolves.toBe(5)
    expect(rpc).toHaveBeenCalledWith('set_product_love', { p_product_id: 'p1', p_loved: true, p_surface: 'discover_feed' })
  })
  it('rejects with the server code as the message', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'product_not_found' } })
    await expect(setProductLove('p1', true)).rejects.toThrow('product_not_found')
  })
})

describe('fetchLovedProducts', () => {
  it('pages by 50', async () => {
    rpc.mockResolvedValue({ data: [{ id: 'p', barcode: 'b', name: 'n', status: 'Halal', photo_front_url: null, love_count: 2, loved_at: 't' }], error: null })
    const rows = await fetchLovedProducts(1)
    expect(rpc).toHaveBeenCalledWith('my_loved_products', { p_limit: 50, p_offset: 50 })
    expect(rows[0]).toEqual({ id: 'p', barcode: 'b', name: 'n', status: 'Halal', photoFrontUrl: null, loveCount: 2, lovedAt: 't' })
  })
})

describe('discovery quest', () => {
  it('maps the record result', async () => {
    rpc.mockResolvedValue({ data: { count_today: 3, awarded_now: 5, milestones_hit: [3], new: true, guest: false }, error: null })
    await expect(recordProductDiscovery('p1')).resolves.toEqual({ countToday: 3, awardedNow: 5, milestonesHit: [3], isNew: true, guest: false })
  })
  it('progress is zero on error', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'x' } })
    await expect(getDiscoveryProgress()).resolves.toEqual({ countToday: 0, milestonesHit: [] })
  })
})

describe('impressions', () => {
  it('reads the flag once per session', async () => {
    maybeSingle.mockResolvedValue({ data: { value: 'true' }, error: null })
    expect(await isImpressionsEnabled()).toBe(true)
    expect(await isImpressionsEnabled()).toBe(true)
    expect(from).toHaveBeenCalledTimes(1)
  })
  it('is off when the flag row is missing or errors', async () => {
    maybeSingle.mockResolvedValue({ data: null, error: { message: 'x' } })
    expect(await isImpressionsEnabled()).toBe(false)
  })
  it('swallows errors when recording', async () => {
    rpc.mockRejectedValue(new Error('offline'))
    await expect(recordFeedImpressions(['a'], 'discover_feed')).resolves.toBeUndefined()
  })
})
