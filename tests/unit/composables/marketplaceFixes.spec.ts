import { beforeEach, describe, expect, it, vi } from 'vitest'

// A tiny stand-in for the database: each table answers with the rows set for the test.
const rows: Record<string, any> = {}
function query(table: string) {
  const result = () => Promise.resolve({ data: rows[table] ?? [], error: null })
  const q: any = {
    select: () => q, eq: () => q, in: () => q, order: () => q, limit: () => q,
    single: () => Promise.resolve({ data: rows[table], error: null }),
    then: (ok: any, bad: any) => result().then(ok, bad),
  }
  return q
}
vi.mock('@/plugins/supabaseClient', () => ({
  supabase: {
    from: (table: string) => query(table),
    auth: { getSession: () => Promise.resolve({ data: { session: { user: { id: 'buyer-1' } } } }) },
  },
}))

import { reelPostFrom } from '@/services/MarketplaceService'
import { useUnreviewedOrders } from '@/composables/useUnreviewedOrders'
import { fitWithin } from '@/utils/chatImages'

beforeEach(() => { for (const k of Object.keys(rows)) delete rows[k] })

describe('reelPostFrom', () => {
  it('uses the description as the caption and the pre-order covers as photos', async () => {
    rows.store_drops = { store_id: 's1', description: ' Dimsum mentai, 6 pieces ', description_zh: '', cover_images: ['a', 'b'] }
    expect(await reelPostFrom({ dropId: 'd1' })).toEqual({
      store_id: 's1', drop_id: 'd1', product_id: null, caption: 'Dimsum mentai, 6 pieces', caption_zh: null, images: ['a', 'b'],
    })
  })

  it('takes the menu photos when the pre-order has no cover', async () => {
    rows.store_drops = { store_id: 's1', description: null, description_zh: null, cover_images: [] }
    rows.store_drop_items = [{ store_products: { images: ['p1', 'p1b'] } }, { store_products: { images: [] } }]
    expect((await reelPostFrom({ dropId: 'd1' })).images).toEqual(['p1'])
  })

  it('posts a product with at most five of its photos', async () => {
    rows.store_products = { store_id: 's1', description: 'x'.repeat(1200), description_zh: '好吃', images: ['1', '2', '3', '4', '5', '6'] }
    const post = await reelPostFrom({ productId: 'p1' })
    expect(post.product_id).toBe('p1')
    expect(post.caption).toHaveLength(1000)
    expect(post.caption_zh).toBe('好吃')
    expect(post.images).toHaveLength(5)
  })
})

describe('useUnreviewedOrders', () => {
  it('lists only received orders with something left to rate', async () => {
    rows.store_orders = [
      { id: 'o1', store_order_items: [{ store_products: { id: 'p1' } }] },
      { id: 'o2', store_order_items: [{ store_products: { id: 'p1' } }, { store_products: { id: 'p2' } }] },
      { id: 'o3', store_order_items: [{ store_products: null }] },
    ]
    rows.store_product_reviews = [{ product_id: 'p1' }]
    const { unreviewedIds, refreshUnreviewed } = useUnreviewedOrders()
    await refreshUnreviewed(true)
    expect(unreviewedIds.value).toEqual(['o2'])
  })
})

describe('fitWithin', () => {
  it('shrinks the long edge to 1280 and never enlarges', () => {
    expect(fitWithin(4000, 3000)).toEqual({ width: 1280, height: 960 })
    expect(fitWithin(600, 800)).toEqual({ width: 600, height: 800 })
  })
})
