import { describe, it, expect } from 'vitest'
import { planChatPush, planOrderPush, planRejectionPush, MAX_AGE_MS, type ChatMessageRow, type NotificationRow } from '../../../supabase/functions/send-order-push/message'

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
    expect(planOrderPush(row({ type: 'store_drop_full' }), NOW)).toBeNull()
  })

  it('pushes every later order step, wherever the notice points inside the store', () => {
    const paid = planOrderPush(row({ type: 'store_order_paid', title: 'Warung Ali confirmed your payment', body: 'Tap to see the order.', action_path: `/store/my-orders?order=${CONV}` }), NOW)!
    expect(paid.headings.id).toBe('Pembayaran dikonfirmasi')
    expect(paid.contents.en).toBe('Warung Ali confirmed your payment: Tap to see the order.')
    expect(paid.link).toBe(`myapp://store/my-orders?order=${CONV}`)
    expect(planOrderPush(row({ type: 'store_order_completed', action_path: '/merchant/store/sales' }), NOW)).not.toBeNull()
    expect(planOrderPush(row({ type: 'store_order_payment_sent', action_path: '/merchant/store/orders' }), NOW)).not.toBeNull()
  })

  it('refuses stale notifications so a replay cannot wake anyone later', () => {
    expect(planOrderPush(row({ created_at: new Date(NOW - MAX_AGE_MS - 1).toISOString() }), NOW)).toBeNull()
  })

  it('only links to a chat path, never anything else', () => {
    expect(planOrderPush(row({ action_path: '/admin/users' }), NOW)).toBeNull()
    expect(planOrderPush(row({ action_path: null }), NOW)).toBeNull()
  })
})

describe('planRejectionPush', () => {
  const rejected = (extra: Partial<NotificationRow> = {}): NotificationRow => row({
    type: 'product_rejected', user_id: 'submitter-1', title: 'Product submission rejected',
    body: 'Back photo is not clear. Please take a new, flat photo of the ingredient list.',
    action_path: '/item/4710110231619?edit=true', ...extra,
  })

  it('tells the submitter why, and opens the edit form', () => {
    const p = planRejectionPush(rejected(), NOW)!
    expect(p.userId).toBe('submitter-1')
    expect(p.headings.en).toBe("Your product isn't published yet")
    expect(p.headings['zh-Hant']).toBe('您的產品尚未發布')
    expect(p.contents.en).toBe('Back photo is not clear. Please take a new, flat photo of the ingredient list.')
    expect(p.link).toBe('myapp://item/4710110231619?edit=true')
    expect(p.sendAfter).toBeUndefined()
  })

  it('still says something useful without a reason', () => {
    expect(planRejectionPush(rejected({ body: ' ' }), NOW)!.contents.en).toBe('Tap to see what to change.')
  })

  it('waits until 8:00 in Taiwan when the rejection happens at night', () => {
    const at = (iso: string) => {
      const now = Date.parse(iso)
      return planRejectionPush(rejected({ created_at: new Date(now - 5_000).toISOString() }), now)!.sendAfter
    }
    expect(at('2026-12-17T21:44:01Z')).toBe('2026-12-18T00:00:00.000Z') // 05:44 in Taipei
    expect(at('2026-12-17T14:00:00Z')).toBe('2026-12-18T00:00:00.000Z') // 22:00
    expect(at('2026-12-17T13:59:59Z')).toBeUndefined()                  // 21:59
    expect(at('2026-12-18T00:00:00Z')).toBeUndefined()                  // 08:00
  })

  it('ignores other types, stale rows and any other link', () => {
    expect(planRejectionPush(rejected({ type: 'product_approved' }), NOW)).toBeNull()
    expect(planRejectionPush(rejected({ created_at: new Date(NOW - MAX_AGE_MS - 1).toISOString() }), NOW)).toBeNull()
    expect(planRejectionPush(rejected({ action_path: '/admin/users' }), NOW)).toBeNull()
    expect(planRejectionPush(rejected({ action_path: '/item/../admin?edit=true' }), NOW)).toBeNull()
  })
})

describe('planChatPush', () => {
  const parties = { buyer_id: 'buyer-1', store_user_id: 'seller-1' }
  const message = (extra: Partial<ChatMessageRow> = {}): ChatMessageRow => ({
    id: 'm1', conversation_id: CONV, sender_id: 'buyer-1', message: 'Is it ready?', image_url: null,
    kind: 'text', created_at: new Date(NOW - 5_000).toISOString(), ...extra,
  })

  it('goes to the other person, named after the sender, and opens the chat', () => {
    const p = planChatPush(message(), parties, 'Aisha', NOW)!
    expect(p.userId).toBe('seller-1')
    expect(p.headings.en).toBe('Aisha')
    expect(p.contents.en).toBe('Is it ready?')
    expect(p.link).toBe(`myapp://store/chat/${CONV}`)
    expect(planChatPush(message({ sender_id: 'seller-1' }), parties, 'Warung Ali', NOW)!.userId).toBe('buyer-1')
  })

  it('says "Photo" for a picture without text', () => {
    expect(planChatPush(message({ message: '📷', image_url: 'x/y/z.jpg' }), parties, 'Aisha', NOW)!.contents.id).toBe('📷 Foto')
  })

  it('stays quiet for cards, old messages and outsiders', () => {
    expect(planChatPush(message({ kind: 'status' }), parties, 'Aisha', NOW)).toBeNull()
    expect(planChatPush(message({ created_at: new Date(NOW - MAX_AGE_MS - 1).toISOString() }), parties, 'Aisha', NOW)).toBeNull()
    expect(planChatPush(message({ sender_id: 'someone' }), parties, 'Aisha', NOW)).toBeNull()
  })
})
