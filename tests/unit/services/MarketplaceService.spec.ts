import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

vi.mock('@/i18n', () => {
  const known = new Set([
    'marketplace.errors.monthly_limit', 'marketplace.errors.bad_transition', 'marketplace.errors.bank_details_missing',
    'marketplace.errors.reference_required', 'marketplace.errors.not_allowed', 'marketplace.errors.generic',
    'marketplace.errors.meet_place_required', 'marketplace.errors.open_drop_limit',
  ])
  return { i18n: { global: { t: (k: string) => k, te: (k: string) => known.has(k) } } }
})

import { supabase } from '@/plugins/supabaseClient'
import {
  placeMapsUrl, needsAddress, isDirectPayOrder, deliveryFee, marketplaceErrorMessage, placeMarketplaceOrder,
  buyerMarkPaymentSent, buyerCancelOrder, merchantDecideOrder, merchantUpdateOrder, sellerNextStatuses,
  storeTakesOrders, dropPhase, timeLeft, getOrderPaymentDetails, getStorePlanUsage,
} from '@/services/MarketplaceService'

const rpc = vi.fn()
;(supabase as any).rpc = rpc
beforeEach(() => { rpc.mockReset(); rpc.mockResolvedValue({ data: null, error: null }) })

const base = {
  storeId: 's1', items: [{ productId: 'p1', quantity: 2 }], buyerName: 'Aisha', buyerPhone: '0912345678',
}

describe('bank transfer', () => {
  it('sends a bank-transfer order with the right payment method', async () => {
    rpc.mockResolvedValue({ data: 'order-1', error: null })
    const id = await placeMarketplaceOrder({ ...base, paymentMethod: 'bank_transfer', deliveryMethod: 'pickup' })
    expect(id).toBe('order-1')
    expect(rpc).toHaveBeenCalledWith('place_marketplace_order', expect.objectContaining({
      p_store_id: 's1', p_payment_method: 'bank_transfer', p_delivery_method: 'pickup',
      p_items: [{ product_id: 'p1', quantity: 2 }],
    }))
  })

  it('marks payment sent with the reference and the proof path, or null when there is no proof', async () => {
    await buyerMarkPaymentSent('o1', '12345', 'o1/1.jpg')
    expect(rpc).toHaveBeenLastCalledWith('buyer_mark_payment_sent', { p_order_id: 'o1', p_reference: '12345', p_proof_path: 'o1/1.jpg' })
    await buyerMarkPaymentSent('o1', '12345')
    expect(rpc).toHaveBeenLastCalledWith('buyer_mark_payment_sent', { p_order_id: 'o1', p_reference: '12345', p_proof_path: null })
  })

  it('returns the bank details row, or null when the seller has not accepted yet', async () => {
    rpc.mockResolvedValueOnce({ data: [{ bank_code: '822', account_name: 'Ali', account_number: '123', amount: 320, currency: 'TWD' }], error: null })
    expect((await getOrderPaymentDetails('o1'))!.amount).toBe(320)
    rpc.mockResolvedValueOnce({ data: [], error: null })
    expect(await getOrderPaymentDetails('o1')).toBeNull()
  })

  it('only counts bank transfer and cash as direct pay', () => {
    expect(isDirectPayOrder({ payment_method: 'bank_transfer' })).toBe(true)
    expect(isDirectPayOrder({ payment_method: 'cash' })).toBe(true)
    expect(isDirectPayOrder({ payment_method: 'ecpay_cvs' })).toBe(false)
    expect(isDirectPayOrder({ payment_method: null })).toBe(false)
  })

  it('lets the seller confirm a transfer that was reported, or send it back to accepted', () => {
    expect(sellerNextStatuses({ status: 'payment_sent', payment_method: 'bank_transfer' })).toEqual(['paid', 'accepted', 'cancelled'])
  })

  it('does not let the seller skip payment on a bank transfer', () => {
    const next = sellerNextStatuses({ status: 'accepted', payment_method: 'bank_transfer' })
    expect(next).toEqual(['paid', 'cancelled'])
    expect(next).not.toContain('delivered')
    expect(next).not.toContain('shipped')
  })

  it('shows the readable message for missing bank details and a missing reference', () => {
    expect(marketplaceErrorMessage({ message: 'bank_details_missing' })).toBe('marketplace.errors.bank_details_missing')
    expect(marketplaceErrorMessage({ message: 'reference_required' })).toBe('marketplace.errors.reference_required')
  })
})

describe('decline and cancel', () => {
  it('sends accept and decline with an optional note', async () => {
    await merchantDecideOrder('o1', true)
    expect(rpc).toHaveBeenLastCalledWith('merchant_decide_order', { p_order_id: 'o1', p_accept: true, p_note: null })
    await merchantDecideOrder('o1', false, 'Sold out')
    expect(rpc).toHaveBeenLastCalledWith('merchant_decide_order', { p_order_id: 'o1', p_accept: false, p_note: 'Sold out' })
  })

  it('sends the buyer cancel with the reason, or null without one', async () => {
    await buyerCancelOrder('o1', 'Changed my mind')
    expect(rpc).toHaveBeenLastCalledWith('buyer_cancel_order', { p_order_id: 'o1', p_reason: 'Changed my mind' })
    await buyerCancelOrder('o1')
    expect(rpc).toHaveBeenLastCalledWith('buyer_cancel_order', { p_order_id: 'o1', p_reason: null })
  })

  it('lets the seller cancel at every step before handover', () => {
    for (const status of ['accepted', 'payment_sent', 'paid', 'ready']) {
      expect(sellerNextStatuses({ status, payment_method: 'bank_transfer' })).toContain('cancelled')
    }
  })

  it('does not offer any seller step once an order is declined, cancelled or completed', () => {
    for (const status of ['awaiting_seller', 'rejected', 'cancelled', 'completed', 'pending']) {
      expect(sellerNextStatuses({ status, payment_method: 'cash' })).toEqual([])
    }
  })

  it('does not offer cancel once the order is on its way', () => {
    expect(sellerNextStatuses({ status: 'shipped', payment_method: 'cash' })).toEqual(['delivered'])
  })

  it('lets the seller close a delivered order only 3 days after handover', () => {
    const ago = (days: number) => new Date(Date.now() - days * 86400000).toISOString()
    expect(sellerNextStatuses({ status: 'delivered', payment_method: 'cash', handed_over_at: ago(2) } as any)).toEqual([])
    expect(sellerNextStatuses({ status: 'delivered', payment_method: 'cash', handed_over_at: ago(4) } as any)).toEqual(['completed'])
    expect(sellerNextStatuses({ status: 'delivered', payment_method: 'cash' })).toEqual([])
  })

  it('lets a cash order skip straight to delivered, which a transfer cannot', () => {
    expect(sellerNextStatuses({ status: 'accepted', payment_method: 'cash' })).toContain('delivered')
  })

  it('passes tracking details when the seller ships', async () => {
    await merchantUpdateOrder('o1', 'shipped', { trackingNumber: 'T123', courierName: 'Black Cat' })
    expect(rpc).toHaveBeenLastCalledWith('merchant_update_order', {
      p_order_id: 'o1', p_status: 'shipped', p_tracking_number: 'T123', p_courier_name: 'Black Cat', p_note: null,
    })
  })

  it('shows the readable message for a bad status change and falls back for unknown errors', () => {
    expect(marketplaceErrorMessage({ message: 'bad_transition' })).toBe('marketplace.errors.bad_transition')
    expect(marketplaceErrorMessage({ message: 'something unexpected' })).toBe('marketplace.errors.generic')
    expect(marketplaceErrorMessage(new Error('permission denied for table store_orders'))).toBe('marketplace.errors.not_allowed')
    expect(marketplaceErrorMessage(null)).toBe('marketplace.errors.generic')
  })
})

describe('flexible meet-ups', () => {
  it('sends the meeting place index for a fixed place, and leaves it out for a flexible meet-up', async () => {
    await placeMarketplaceOrder({ ...base, paymentMethod: 'cash', deliveryMethod: 'cod_meetup', meetPlace: 1 })
    expect(rpc.mock.calls[0][1]).toMatchObject({ p_delivery_method: 'cod_meetup', p_meet_place: 1 })

    await placeMarketplaceOrder({ ...base, paymentMethod: 'cash', deliveryMethod: 'cod_meetup', note: 'Near Taipei Main Station' })
    expect(rpc.mock.calls[1][1]).not.toHaveProperty('p_meet_place')
    expect(rpc.mock.calls[1][1]).toMatchObject({ p_note: 'Near Taipei Main Station' })
  })

  it('sends place 0 (the first place) instead of dropping it as empty', async () => {
    await placeMarketplaceOrder({ ...base, paymentMethod: 'cash', deliveryMethod: 'cod_meetup', meetPlace: 0 })
    expect(rpc.mock.calls[0][1]).toHaveProperty('p_meet_place', 0)
  })

  it('does not ask for an address on a meet-up or pickup, only for delivery and shipping', () => {
    expect(needsAddress('cod_meetup')).toBe(false)
    expect(needsAddress('pickup')).toBe(false)
    expect(needsAddress('seller_delivery')).toBe(true)
    expect(needsAddress('seller_ships')).toBe(true)
    expect(needsAddress(null)).toBe(false)
  })

  it('charges no delivery fee for a meet-up or pickup', () => {
    const store = { local_delivery_fee: 60, shipping_fee: 100 }
    expect(deliveryFee(store, 'cod_meetup')).toBe(0)
    expect(deliveryFee(store, 'pickup')).toBe(0)
    expect(deliveryFee(store, 'seller_delivery')).toBe(60)
    expect(deliveryFee(store, 'seller_ships')).toBe(100)
    expect(deliveryFee({}, 'seller_ships')).toBe(0)
  })

  it('uses the seller map link, then coordinates, then a search on the name and address', () => {
    expect(placeMapsUrl({ name: 'MRT', map_link: 'https://maps.app.goo.gl/abc123 ' })).toBe('https://maps.app.goo.gl/abc123')
    expect(placeMapsUrl({ name: 'MRT', map_link: 'https://evil.example/maps', lat: 25.04, lng: 121.5 }))
      .toBe('https://www.google.com/maps/search/?api=1&query=25.04,121.5')
    expect(placeMapsUrl({ name: 'Taipei Main Station', address: 'Zhongzheng' }))
      .toBe('https://www.google.com/maps/search/?api=1&query=Taipei%20Main%20Station%20Zhongzheng')
    expect(placeMapsUrl({ name: '' })).toBeNull()
    expect(placeMapsUrl(null)).toBeNull()
  })

  it('shows the readable message when a fixed meeting place is required', () => {
    expect(marketplaceErrorMessage({ message: 'meet_place_required' })).toBe('marketplace.errors.meet_place_required')
  })
})

describe('free plan limits', () => {
  it('turns the monthly-limit errors into readable messages', () => {
    expect(marketplaceErrorMessage({ message: 'monthly_limit' })).toBe('marketplace.errors.monthly_limit')
    expect(marketplaceErrorMessage({ message: 'open_drop_limit' })).toBe('marketplace.errors.open_drop_limit')
  })

  it('reads the plan usage, including the numbers only managers get', async () => {
    rpc.mockResolvedValueOnce({
      data: { full: false, items_left: 3, numbers: { sales: 1, max_sales: 2, items: 17, max_items: 20, drops: 2, max_drops: 2, max_open_drops: 1 } },
      error: null,
    })
    const usage = await getStorePlanUsage('s1')
    expect(rpc).toHaveBeenCalledWith('get_store_plan_usage', { p_store_id: 's1' })
    expect(usage!.numbers!.max_drops).toBe(2)
  })

  it('throws the server error so the page can show it', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'monthly_limit' } })
    await expect(placeMarketplaceOrder({ ...base, paymentMethod: 'cash', deliveryMethod: 'pickup' })).rejects.toMatchObject({ message: 'monthly_limit' })
  })
})

describe('what a store can take', () => {
  it('needs a direct payment method and a direct delivery method', () => {
    expect(storeTakesOrders({ payment_methods: ['cash'], delivery_options: ['pickup'] })).toBe(true)
    expect(storeTakesOrders({ payment_methods: ['bank_transfer'], delivery_options: { cod_meetup: {} } })).toBe(true)
    expect(storeTakesOrders({ payment_methods: ['ecpay_online'], delivery_options: ['pickup'] })).toBe(false)
    expect(storeTakesOrders({ payment_methods: ['cash'], delivery_options: [] })).toBe(false)
    expect(storeTakesOrders({ payment_methods: ['cash'], delivery_options: ['home_delivery'] })).toBe(false)
    expect(storeTakesOrders(null)).toBe(false)
  })
})

describe('drops', () => {
  const drop = { status: 'published', opens_at: '2026-12-20T10:00:00Z', closes_at: '2026-12-21T10:00:00Z' }
  const at = (iso: string) => Date.parse(iso)

  it('moves from upcoming to open to closed', () => {
    expect(dropPhase(drop, at('2026-12-20T09:59:59Z'))).toBe('upcoming')
    expect(dropPhase(drop, at('2026-12-20T10:00:00Z'))).toBe('open')
    expect(dropPhase(drop, at('2026-12-21T09:59:59Z'))).toBe('open')
    expect(dropPhase(drop, at('2026-12-21T10:00:00Z'))).toBe('closed')
  })

  it('treats a draft as draft and anything else unpublished as cancelled', () => {
    expect(dropPhase({ ...drop, status: 'draft' })).toBe('draft')
    expect(dropPhase({ ...drop, status: 'cancelled' })).toBe('cancelled')
  })

  describe('timeLeft', () => {
    let now: number
    beforeEach(() => { now = Date.parse('2026-12-20T10:00:00Z') })
    afterEach(() => vi.useRealTimers())

    it('shows days and hours, hours and minutes, or minutes', () => {
      expect(timeLeft('2026-12-22T14:30:00Z', now)).toBe('2d 4h')
      expect(timeLeft('2026-12-20T13:10:00Z', now)).toBe('3h 10m')
      expect(timeLeft('2026-12-20T10:12:00Z', now)).toBe('12m')
    })

    it('never shows less than 1m and never goes negative', () => {
      expect(timeLeft('2026-12-20T10:00:10Z', now)).toBe('1m')
      expect(timeLeft('2026-12-19T10:00:00Z', now)).toBe('1m')
    })
  })
})
