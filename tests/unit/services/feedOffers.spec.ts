import { describe, it, expect, vi, beforeEach } from 'vitest'

const db = vi.hoisted(() => ({ rows: [] as any[], error: null as unknown, filters: [] as unknown[][] }))
vi.mock('@/services/ActivityLogService', () => ({ ActivityLogService: { log: vi.fn() } }))
vi.mock('@/plugins/supabaseClient', () => {
  const q: any = {
    select: () => q,
    eq: (...a: unknown[]) => { db.filters.push(a); return q },
    order: () => Promise.resolve({ data: db.rows, error: db.error }),
  }
  return { supabase: { from: () => q } }
})

import { OfferService } from '@/services/OfferService'

const row = (id: string, location_id: number, over: Record<string, unknown> = {}) => ({
  id, location_id, title: 'Buy 2, 2nd half price', discount_label: '2nd half price', image_url: null,
  valid_from: null, valid_until: null,
  locations: { name: 'Furger ' + location_id, image: `place-${location_id}.jpg`, partners: { id: 'furger', name: 'Furger', partner_tier: 'gold' } },
  ...over,
})

beforeEach(() => { db.rows = []; db.error = null; db.filters = [] })

describe('offers for the Discover feed', () => {
  it('asks only for offers that are on, at Gold partners', async () => {
    await OfferService.getFeedOffers()
    expect(db.filters).toContainEqual(['is_active', true])
    expect(db.filters).toContainEqual(['locations.partners.partner_tier', 'gold'])
  })

  it('makes one card of the same offer at two branches', async () => {
    db.rows = [row('a', 6), row('b', 239)]
    expect(await OfferService.getFeedOffers()).toEqual([{
      id: 'a', title: 'Buy 2, 2nd half price', partnerName: 'Furger', image: 'place-6.jpg',
      places: [{ id: 6, name: 'Furger 6' }, { id: 239, name: 'Furger 239' }],
    }])
  })

  it('keeps different offers of one partner apart, each with its own picture', async () => {
    db.rows = [row('a', 6), row('b', 6, { title: 'Free drink', image_url: 'drink.jpg' })]
    expect((await OfferService.getFeedOffers()).map(o => [o.title, o.image])).toEqual([
      ['Buy 2, 2nd half price', 'place-6.jpg'], ['Free drink', 'drink.jpg'],
    ])
  })

  it('leaves out an offer that has ended or not started', async () => {
    db.rows = [row('a', 6, { valid_until: '2020-01-01T00:00:00Z' }), row('b', 239, { valid_from: '2099-01-01T00:00:00Z' })]
    expect(await OfferService.getFeedOffers()).toEqual([])
  })

  it('is empty when the read fails', async () => {
    db.rows = [row('a', 6)]; db.error = { message: 'no' }
    expect(await OfferService.getFeedOffers()).toEqual([])
  })
})
