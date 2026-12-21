import { describe, it, expect } from 'vitest'
import { planOrderPush, MAX_AGE_MS, type NotificationRow } from '../../../supabase/functions/send-order-push/message'

const NOW = Date.parse('2026-12-19T10:00:00Z')
const CONV = '3f2b8c1e-1111-4222-8333-444455556666'

const row = (extra: Partial<NotificationRow> = {}): NotificationRow => ({
  id: 'n1', user_id: 'seller-1', type: 'store_order_new', title: 'New order from Aisha',
  body: 'Nasi Lemak x2 · NT$320', action_path: `/store/chat/${CONV}`,
  created_at: new Date(NOW - 5_000).toISOString(), ...extra,
})

describe('planOrderPush', () => {
  it('pushes a new order to the seller with an accept-or-decline heading and a chat link', () => {
    const p = planOrderPush(row(), NOW)!
    expect(p.userId).toBe('seller-1')
    expect(p.headings.en).toMatch(/accept or decline/i)
    expect(p.headings.zh).toContain('新訂單')
    expect(p.contents.en).toBe('Aisha: Nasi Lemak x2 · NT$320')
    expect(p.link).toBe(`myapp://store/chat/${CONV}`)
  })

  it('tells the buyer which store accepted or declined', () => {
    const a = planOrderPush(row({ type: 'store_order_accepted', user_id: 'buyer-1', title: 'Warung Ali accepted your order' }), NOW)!
    expect(a.userId).toBe('buyer-1')
    expect(a.headings.en).toBe('Warung Ali accepted your order')
    const d = planOrderPush(row({ type: 'store_order_rejected', title: 'Warung Ali declined your order' }), NOW)!
    expect(d.headings.en).toBe('Warung Ali declined your order')
  })

  it('ignores other notification types', () => {
    expect(planOrderPush(row({ type: 'product_approved' }), NOW)).toBeNull()
    expect(planOrderPush(row({ type: 'store_order_completed' }), NOW)).toBeNull()
  })

  it('refuses stale notifications so a replay cannot wake anyone later', () => {
    expect(planOrderPush(row({ created_at: new Date(NOW - MAX_AGE_MS - 1).toISOString() }), NOW)).toBeNull()
  })

  it('only links to a chat path, never anything else', () => {
    expect(planOrderPush(row({ action_path: '/admin/users' }), NOW)).toBeNull()
    expect(planOrderPush(row({ action_path: null }), NOW)).toBeNull()
  })
})
