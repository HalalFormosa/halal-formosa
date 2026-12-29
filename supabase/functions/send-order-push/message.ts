// Pure planning for marketplace order and product rejection pushes: turns one in-app notification row into a
// OneSignal message.
// No network and no clock access, so it can be unit tested.

export type Localized = Record<'en' | 'id' | 'ms' | 'zh' | 'zh-Hant' | 'zh-Hans', string>

export interface NotificationRow {
  id: string
  user_id: string
  type: string
  title: string
  body: string | null
  action_path: string | null
  created_at: string
}

export interface OrderPush {
  userId: string
  headings: Localized
  contents: Localized
  link: string
  /** Seconds the push stays valid if the phone is offline. */
  ttl: number
  /** ISO time to deliver at; sent right away when absent. */
  sendAfter?: string
}

/** Headings for the order steps after the seller's answer: English, Indonesian, Traditional and Simplified Chinese. */
const STEPS: Record<string, [string, string, string, string]> = {
  store_order_payment_sent: ['Transfer to check', 'Transfer perlu dicek', '請確認轉帳', '请确认转账'],
  store_order_payment_not_found: ['Transfer not found', 'Transfer tidak ditemukan', '查無轉帳', '查无转账'],
  store_order_paid: ['Payment confirmed', 'Pembayaran dikonfirmasi', '付款已確認', '付款已确认'],
  store_order_ready: ['Your order is ready', 'Pesanan Anda sudah siap', '您的訂單已備妥', '您的订单已备好'],
  store_order_shipped: ['Your order is on the way', 'Pesanan Anda sedang dikirim', '您的訂單已出貨', '您的订单已发货'],
  store_order_delivered: ['Did you get your order?', 'Sudah terima pesanan Anda?', '收到訂單了嗎？', '收到订单了吗？'],
  store_order_completed: ['Order completed', 'Pesanan selesai', '訂單完成', '订单完成'],
  store_order_cancelled: ['Order cancelled', 'Pesanan dibatalkan', '訂單已取消', '订单已取消'],
}

/** The only notification types that become a phone push. */
export const PUSH_TYPES = new Set(['store_order_new', 'store_order_accepted', 'store_order_rejected', ...Object.keys(STEPS)])

/** A notification older than this is never pushed (a retry or replay must not wake someone hours later). */
export const MAX_AGE_MS = 10 * 60 * 1000

/** The only places a push may open. */
const APP_PATH = /^\/(store\/chat\/[0-9a-f-]{36}|store\/my-orders(\?order=[0-9a-f-]{36})?|merchant\/store\/(orders|sales))$/i
const NEW_PREFIX = 'New order from '
const ACCEPTED_SUFFIX = ' accepted your order'
const DECLINED_SUFFIX = ' declined your order'

const all = (s: string): Localized => ({ en: s, id: s, ms: s, zh: s, 'zh-Hant': s, 'zh-Hans': s })

function localized(en: string, id: string, zh: string, zhHans = zh): Localized {
  return { en, id, ms: id, zh, 'zh-Hant': zh, 'zh-Hans': zhHans }
}

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s)

/** Returns null when this notification should not be pushed. */
export function planOrderPush(n: NotificationRow, nowMs: number): OrderPush | null {
  if (!PUSH_TYPES.has(n.type)) return null
  if (!n.user_id) return null
  const age = nowMs - new Date(n.created_at).getTime()
  if (!Number.isFinite(age) || age > MAX_AGE_MS || age < -60_000) return null
  if (!n.action_path || !APP_PATH.test(n.action_path)) return null

  const link = `myapp:/${n.action_path}`
  const title = n.title ?? ''
  const body = (n.body ?? '').trim()

  if (n.type === 'store_order_new') {
    const buyer = title.startsWith(NEW_PREFIX) ? title.slice(NEW_PREFIX.length) : title
    const line = clip(body ? `${buyer}: ${body}` : buyer, 200)
    return {
      userId: n.user_id,
      headings: localized(
        'New order: accept or decline',
        'Pesanan baru: terima atau tolak',
        '新訂單：請接受或拒絕',
        '新订单：请接受或拒绝',
      ),
      contents: all(line),
      link,
      ttl: 6 * 3600,
    }
  }

  const step = STEPS[n.type]
  if (step) {
    // The title and body name the store or buyer and say what happened.
    const line = clip([title, body].filter(Boolean).join(': ') || step[0], 200)
    return { userId: n.user_id, headings: localized(...step), contents: all(line), link, ttl: 24 * 3600 }
  }

  const accepted = n.type === 'store_order_accepted'
  const suffix = accepted ? ACCEPTED_SUFFIX : DECLINED_SUFFIX
  const store = title.endsWith(suffix) ? title.slice(0, -suffix.length) : ''
  const name = clip(store || 'The seller', 80)
  return {
    userId: n.user_id,
    headings: accepted
      ? localized(`${name} accepted your order`, `${name} menerima pesanan Anda`, `${name} 已接受您的訂單`, `${name} 已接受您的订单`)
      : localized(`${name} declined your order`, `${name} menolak pesanan Anda`, `${name} 已拒絕您的訂單`, `${name} 已拒绝您的订单`),
    contents: localized(
      'Tap to see the details in the chat.',
      'Ketuk untuk melihat detail di obrolan.',
      '點擊即可在聊天中查看詳情。',
      '点击即可在聊天中查看详情。',
    ),
    link,
    ttl: 24 * 3600,
  }
}

const PRODUCT_EDIT_PATH = /^\/item\/[0-9A-Za-z-]{1,40}\?edit=true$/
const TAIPEI_OFFSET_MS = 8 * 3600 * 1000

/** Reviews also happen at night, and a rejection is not worth waking anyone: 22:00-08:00 Taiwan time waits until 08:00. */
function afterQuietHours(nowMs: number): string | undefined {
  const local = new Date(nowMs + TAIPEI_OFFSET_MS)
  const hour = local.getUTCHours()
  if (hour >= 8 && hour < 22) return undefined
  const day = local.getUTCDate() + (hour >= 22 ? 1 : 0)
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), day, 8) - TAIPEI_OFFSET_MS).toISOString()
}

/** Tells a submitter why their product was not published, and opens it for editing. */
export function planRejectionPush(n: NotificationRow, nowMs: number): OrderPush | null {
  if (n.type !== 'product_rejected' || !n.user_id) return null
  const age = nowMs - new Date(n.created_at).getTime()
  if (!Number.isFinite(age) || age > MAX_AGE_MS || age < -60_000) return null
  if (!n.action_path || !PRODUCT_EDIT_PATH.test(n.action_path)) return null

  const reason = (n.body ?? '').trim()
  return {
    userId: n.user_id,
    headings: localized("Your product isn't published yet", 'Produk Anda belum diterbitkan', '您的產品尚未發布', '您的产品尚未发布'),
    // The reviewer writes the reason, so it is shown as written.
    contents: reason
      ? all(clip(reason, 200))
      : localized('Tap to see what to change.', 'Ketuk untuk melihat yang perlu diubah.', '點擊查看需要修改的地方。', '点击查看需要修改的地方。'),
    link: `myapp:/${n.action_path}`,
    ttl: 3 * 24 * 3600,
    sendAfter: afterQuietHours(nowMs),
  }
}

export interface ChatMessageRow {
  id: string
  conversation_id: string
  sender_id: string
  message: string
  image_url: string | null
  kind: string | null
  created_at: string
}

export interface ChatParties {
  buyer_id: string
  store_user_id: string
}

/** A push to the other person in the chat for a message somebody wrote. */
export function planChatPush(m: ChatMessageRow, c: ChatParties, senderName: string | null, nowMs: number): OrderPush | null {
  if ((m.kind ?? 'text') !== 'text') return null
  const age = nowMs - new Date(m.created_at).getTime()
  if (!Number.isFinite(age) || age > MAX_AGE_MS || age < -60_000) return null
  if (m.sender_id !== c.buyer_id && m.sender_id !== c.store_user_id) return null
  const userId = m.sender_id === c.buyer_id ? c.store_user_id : c.buyer_id
  if (!userId || userId === m.sender_id) return null
  const name = clip((senderName ?? '').trim() || 'Halal Formosa', 80)
  const text = m.message.trim()
  return {
    userId,
    headings: all(name),
    contents: m.image_url && (!text || text === '📷')
      ? localized('📷 Photo', '📷 Foto', '📷 照片')
      : all(clip(text, 200)),
    link: `myapp://store/chat/${m.conversation_id}`,
    ttl: 24 * 3600,
  }
}
