import { describe, it, expect, vi, beforeEach } from 'vitest'
import { flushPromises, shallowMount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import en from '@/locales/en.json'
import RateOrderCard from '@/components/store/RateOrderCard.vue'
import StoreReviewSheet from '@/components/store/StoreReviewSheet.vue'
import { saveReview } from '@/services/MarketplaceService'

const db = vi.hoisted(() => ({
  user: 'buyer' as string | null,
  reviews: [] as any[],
  inserts: [] as any[],
  updates: [] as any[],
  insertError: null as any,
}))
const toasts = vi.hoisted(() => [] as any[])

vi.mock('@/plugins/supabaseClient', () => ({
  supabase: {
    auth: { getSession: async () => ({ data: { session: db.user ? { user: { id: db.user } } : null } }) },
    from: () => {
      let result: any = { data: db.reviews, error: null }
      const q: any = {
        select: () => q, eq: () => q, in: () => q, limit: () => q,
        insert: (row: any) => { db.inserts.push(row); result = { data: null, error: db.insertError }; return q },
        update: (row: any) => { db.updates.push(row); result = { data: null, error: null }; return q },
        then: (a: any, b: any) => Promise.resolve(result).then(a, b),
      }
      return q
    },
  },
}))
vi.mock('@/services/ActivityLogService', () => ({ ActivityLogService: { log: vi.fn() } }))
vi.mock('@ionic/vue', async (original) => ({
  ...(await original<object>()),
  toastController: { create: async (o: any) => { toasts.push(o); return { present: async () => {} } } },
}))

const i18n = createI18n({ legacy: false, locale: 'en', messages: { en }, missingWarn: false, fallbackWarn: false })
const mount = async (component: any, props: any) => {
  const w = shallowMount(component, { props, global: { plugins: [i18n], renderStubDefaultSlot: true } })
  await flushPromises()
  return w
}
const paste = { id: 'p1', name: 'Paste', name_zh: null, images: null }
const mochi = { id: 'p2', name: 'Mochi', name_zh: null, images: null }
const order = (o = {}) => ({ id: 'o1', status: 'completed', user_id: 'buyer', store_order_items: [{ store_products: paste }, { store_products: mochi }, { store_products: null }], ...o })

beforeEach(() => {
  Object.assign(db, { user: 'buyer', reviews: [], inserts: [], updates: [], insertError: null })
  toasts.length = 0
})

describe('Rate your order', () => {
  const card = (w: any) => w.find('[data-testid="rate-order-card"]')

  it('lists the products of a received order', async () => {
    const w = await mount(RateOrderCard, { order: order() })
    expect(w.findAll('[data-testid="rate-order-item"]')).toHaveLength(2)
  })

  it('appears once the order becomes received', async () => {
    const w = await mount(RateOrderCard, { order: order({ status: 'delivered' }) })
    expect(card(w).exists()).toBe(false)
    await w.setProps({ order: order() })
    await flushPromises()
    expect(card(w).exists()).toBe(true)
  })

  it('stays away from the seller, signed-out people and orders that are fully rated', async () => {
    db.user = 'seller'
    expect(card(await mount(RateOrderCard, { order: order() })).exists()).toBe(false)
    db.user = null
    expect(card(await mount(RateOrderCard, { order: order() })).exists()).toBe(false)
    db.user = 'buyer'
    db.reviews = [{ id: 'r1', product_id: 'p1', rating: 4 }, { id: 'r2', product_id: 'p2', rating: 5 }]
    expect(card(await mount(RateOrderCard, { order: order() })).exists()).toBe(false)
  })
})

describe('saveReview', () => {
  const base = { userId: 'buyer', productId: 'p1', rating: 4, comment: null }

  it('inserts without claiming a purchase', async () => {
    await saveReview(base)
    expect(db.inserts).toEqual([{ product_id: 'p1', user_id: 'buyer', rating: 4, comment: null }])
  })

  it('edits an existing review and leaves its product alone', async () => {
    await saveReview({ ...base, existingId: 'r1' })
    expect(db.inserts).toEqual([])
    expect(Object.keys(db.updates[0]).sort()).toEqual(['comment', 'rating', 'updated_at'])
  })

  it('names the reason when the database refuses', async () => {
    db.insertError = { code: '42501', message: 'new row violates row-level security policy' }
    await expect(saveReview(base)).rejects.toThrow('review_needs_received_order')
  })
})

describe('review sheet', () => {
  it('keeps the form open with a clear message when the database refuses', async () => {
    db.insertError = { code: '42501', message: 'new row violates row-level security policy' }
    const w = await mount(StoreReviewSheet, { product: paste, existing: null, userId: 'buyer' })
    const s = (w.vm as any).$.setupState
    s.rating = 5
    await s.submit()
    expect(w.emitted('saved')).toBeUndefined()
    expect(w.emitted('close')).toBeUndefined()
    expect(toasts).toHaveLength(1)
    expect(toasts[0].color).toBe('danger')
  })

  it('starts from the existing review', async () => {
    const w = await mount(StoreReviewSheet, { product: paste, existing: { id: 'r1', product_id: 'p1', rating: 3, comment: 'Nice' }, userId: 'buyer' })
    const s = (w.vm as any).$.setupState
    expect([s.rating, s.comment]).toEqual([3, 'Nice'])
    await s.submit()
    expect(db.updates).toHaveLength(1)
    expect(w.emitted('saved')).toEqual([['p1']])
  })
})
