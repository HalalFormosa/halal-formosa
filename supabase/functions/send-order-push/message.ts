// Pure planning for marketplace order pushes: turns one in-app notification row into a OneSignal message.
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
}

/** The only notification types that become a phone push. */
export const PUSH_TYPES = new Set(['store_order_new', 'store_order_accepted', 'store_order_rejected'])

/** A notification older than this is never pushed (a retry or replay must not wake someone hours later). */
export const MAX_AGE_MS = 10 * 60 * 1000

const CHAT_PATH = /^\/store\/chat\/[0-9a-f-]{36}$/i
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
  if (!n.action_path || !CHAT_PATH.test(n.action_path)) return null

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
