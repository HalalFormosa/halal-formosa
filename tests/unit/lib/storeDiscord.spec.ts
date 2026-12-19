import { describe, it, expect } from 'vitest'
import { planStoreDiscord } from '../../../supabase/functions/send-order-push/discord'
import type { NotificationRow } from '../../../supabase/functions/send-order-push/message'

const NOW = Date.parse('2026-12-19T10:00:00Z')
const row = (extra: Partial<NotificationRow> = {}): NotificationRow => ({
  id: 'n1', user_id: 'u1', type: 'store_order_new', title: 'New order from Aisha',
  body: 'Nasi Lemak x2 · NT$320', action_path: null, created_at: new Date(NOW - 5_000).toISOString(), ...extra,
})
const ctx = { storeName: 'Warung Ali', orderId: '3f2b8c1e-1111-4222-8333-444455556666', total: 1320 }

describe('planStoreDiscord', () => {
  it('says what happened, where and how much', () => {
    expect(planStoreDiscord(row(), ctx, NOW)).toBe('**🛒 New order**\nWarung Ali · order 3f2b8c1e · NT$1,320')
  })

  it('never carries the buyer name or the items', () => {
    const text = planStoreDiscord(row(), ctx, NOW)!
    expect(text).not.toContain('Aisha')
    expect(text).not.toContain('Nasi')
  })

  it('covers activity that is not pushed to phones', () => {
    expect(planStoreDiscord(row({ type: 'store_order_completed' }), {}, NOW)).toBe('**🎉 Order completed**')
  })

  it('ignores non-store and stale notifications', () => {
    expect(planStoreDiscord(row({ type: 'product_approved' }), ctx, NOW)).toBeNull()
    expect(planStoreDiscord(row({ created_at: new Date(NOW - 3_600_000).toISOString() }), ctx, NOW)).toBeNull()
  })
})
