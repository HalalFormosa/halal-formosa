// Pure planning for the team's Discord notice about store activity. No network and no clock access.
// Privacy: the notice never carries the buyer's name, contact details, address, items or note. The in-app
// notification text is not reused for that reason.

import { MAX_AGE_MS, type NotificationRow } from './message.ts'

const LABELS: Record<string, string> = {
  store_order_new: '🛒 New order',
  store_order_accepted: '✅ Order accepted',
  store_order_rejected: '❌ Order declined',
  store_order_payment_sent: '💸 Buyer marked the transfer as sent',
  store_order_ready: '📦 Order ready',
  store_order_delivered: '🚚 Order handed over',
  store_order_completed: '🎉 Order completed',
  store_order_cancelled: '🚫 Order cancelled',
  store_order_paid: '💰 Seller confirmed the payment',
  store_order_shipped: '🚚 Order shipped',
  store_order_payment_not_found: '⚠️ Seller could not find the transfer',
  store_drop_almost_full: '⏳ Pre-order almost full',
  store_drop_full: '🔒 Pre-order full',
  store_plan_almost_full: '⏳ Free plan limit almost reached',
  store_plan_full: '🔒 Free plan limit reached',
}

export interface StoreContext {
  storeName?: string | null
  orderId?: string | null
  total?: number | null
}

/** Returns the message to post, or null when this notification should not reach Discord. */
export function planStoreDiscord(n: NotificationRow, ctx: StoreContext, nowMs: number): string | null {
  const label = LABELS[n.type]
  if (!label) return null
  const age = nowMs - new Date(n.created_at).getTime()
  if (!Number.isFinite(age) || age > MAX_AGE_MS || age < -60_000) return null

  const parts: string[] = []
  if (ctx.storeName) parts.push(ctx.storeName.slice(0, 80))
  if (ctx.orderId) parts.push(`order ${ctx.orderId.slice(0, 8)}`)
  if (typeof ctx.total === 'number' && Number.isFinite(ctx.total)) parts.push(`NT$${Math.round(ctx.total).toLocaleString('en-US')}`)
  return parts.length ? `**${label}**\n${parts.join(' · ')}` : `**${label}**`
}
