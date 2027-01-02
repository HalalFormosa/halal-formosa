/**
 * Marketplace direct pay (release 2.2).
 *
 * Every order change goes through a server function (supabase/migrations/20261218010000_marketplace_direct_pay.sql):
 * buyers can no longer insert or update store_orders directly. Prices, fees, stock and drop quotas are
 * worked out on the server; the app only sends what the buyer picked.
 *
 * Payment methods: 'cash' and 'bank_transfer' work now. 'ecpay_cvs' and 'ecpay_online' are reserved for
 * when ECPay is approved; only an admin can turn them on for a store.
 */
import { isGoogleMapsUrl } from '@/utils/mapsLink'
import { supabase } from '@/plugins/supabaseClient'
import { i18n } from '@/i18n'
import { useImageResizer } from '@/composables/useImageResizer'

export type PaymentMethod = 'cash' | 'bank_transfer' | 'ecpay_cvs' | 'ecpay_online'
export type DirectDeliveryMethod = 'pickup' | 'seller_delivery' | 'seller_ships' | 'cod_meetup'

/**
 * ECPay payments stay off until ECPay approves the account; set VITE_ECPAY_ENABLED=true to turn them on.
 * Separate from VITE_STORE_UNDER_CONSTRUCTION, which blocks all ordering.
 */
export const ECPAY_ENABLED = import.meta.env.VITE_ECPAY_ENABLED === 'true'

export const DIRECT_PAYMENT_METHODS: PaymentMethod[] = ['cash', 'bank_transfer']
export const ECPAY_PAYMENT_METHODS: PaymentMethod[] = ['ecpay_cvs', 'ecpay_online']
export const DIRECT_DELIVERY_METHODS: DirectDeliveryMethod[] = ['pickup', 'cod_meetup', 'seller_delivery', 'seller_ships']

/** Order statuses of the direct-pay flow, in the order a buyer sees them. */
export const ORDER_STATUSES = [
  'awaiting_seller', 'accepted', 'payment_sent', 'paid', 'ready', 'shipped', 'delivered', 'completed', 'rejected', 'cancelled', 'pending',
] as const

/** Columns the order pages read. */
export const ORDER_SELECT =
  '*, store_order_items(id, product_id, size, quantity, unit_price, store_products(id, name, name_zh, images)), merchant_stores(id, user_id, name, name_zh, logo_url, pickup_note)'

/** A COD meeting place a store sets up (Store settings > Meet-up). */
export interface CodPlace {
  name: string
  address?: string | null
  note?: string | null
  /** Google Maps link pasted by the seller, so the pin is exact. */
  map_link?: string | null
  lat?: number | null
  lng?: number | null
}

/** Google Maps link for a meeting place: the seller's link, else its coordinates if set, else a search on its name and address. */
export function placeMapsUrl(place: CodPlace | null | undefined): string | null {
  if (!place) return null
  if (isGoogleMapsUrl(place.map_link)) return place.map_link!.trim()
  if (typeof place.lat === 'number' && typeof place.lng === 'number') {
    return `https://www.google.com/maps/search/?api=1&query=${place.lat},${place.lng}`
  }
  const q = [place.name, place.address].filter(Boolean).join(' ').trim()
  return q ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}` : null
}

/** Default order message; the seller can write their own (store settings or per pre-order). */
export const DEFAULT_ORDER_TEMPLATE = "Hi, I'm {name}. I'd like to order:\n{items}\nTotal: NT${total}"

/** Delivery methods that need the buyer's address. */
export function needsAddress(method: string | null | undefined) {
  return method === 'seller_delivery' || method === 'seller_ships'
}

/** True for orders made by the direct-pay flow (not the old ECPay flow). */
export function isDirectPayOrder(order: { payment_method?: string | null }) {
  return order.payment_method === 'cash' || order.payment_method === 'bank_transfer'
}

export function deliveryFee(store: { local_delivery_fee?: number | null; shipping_fee?: number | null }, method: string) {
  if (method === 'seller_delivery') return Number(store.local_delivery_fee || 0)
  if (method === 'seller_ships') return Number(store.shipping_fee || 0)
  return 0
}

/** Turns a server error (raised as `raise exception 'code'`) into a sentence for a toast. */
export function marketplaceErrorMessage(err: unknown): string {
  const raw = (err as any)?.message ?? String(err ?? '')
  const code = String(raw).trim()
  const key = `marketplace.errors.${code}`
  const t = i18n.global.t as (k: string) => string
  const te = (i18n.global as any).te as (k: string) => boolean
  if (/^[a-z_]+$/.test(code) && te(key)) return t(key)
  if (/permission denied|42501|not_allowed/i.test(code)) return t('marketplace.errors.not_allowed')
  return t('marketplace.errors.generic')
}

async function rpc<T = any>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn as any, args as any)
  if (error) throw error
  return data as T
}

// ---------- Buyer ----------

export interface PlaceOrderInput {
  storeId: string
  items: { productId: string; quantity: number; size?: string }[]
  paymentMethod: PaymentMethod
  deliveryMethod: DirectDeliveryMethod
  buyerName: string
  buyerPhone: string
  buyerEmail?: string | null
  shippingAddress?: string | null
  note?: string | null
  dropId?: string | null
  pickupSlot?: string | null
  /** Index into the store's cod_places when it uses fixed meeting places. */
  meetPlace?: number | null
}

export function placeMarketplaceOrder(input: PlaceOrderInput): Promise<string> {
  return rpc<string>('place_marketplace_order', {
    p_store_id: input.storeId,
    p_items: input.items.map(i => ({ product_id: i.productId, quantity: i.quantity, ...(i.size ? { size: i.size } : {}) })),
    p_payment_method: input.paymentMethod,
    p_delivery_method: input.deliveryMethod,
    p_buyer_name: input.buyerName,
    p_buyer_phone: input.buyerPhone,
    p_buyer_email: input.buyerEmail || null,
    p_shipping_address: input.shippingAddress || null,
    p_note: input.note || null,
    p_drop_id: input.dropId || null,
    p_pickup_slot: input.pickupSlot || null,
    // Only sent when used, so the call also works against a database without the parameter.
    ...(typeof input.meetPlace === 'number' ? { p_meet_place: input.meetPlace } : {}),
  })
}

export interface PaymentDetails {
  bank_code: string
  bank_name: string | null
  branch_name: string | null
  account_name: string
  account_number: string
  amount: number
  currency: string
}

/** Bank details for a bank-transfer order. The buyer only gets them once the seller has accepted. */
export async function getOrderPaymentDetails(orderId: string): Promise<PaymentDetails | null> {
  const data = await rpc<PaymentDetails[]>('get_order_payment_details', { p_order_id: orderId })
  return data?.[0] ?? null
}

/** Uploads a transfer screenshot to the private bucket; returns the stored path. */
export async function uploadPaymentProof(orderId: string, file: File): Promise<string> {
  const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg'
  const path = `${orderId}/${Date.now()}.${ext}`
  const { error } = await supabase.storage.from('order-payment-proofs').upload(path, file, { contentType: file.type || undefined })
  if (error) throw error
  return path
}

export async function paymentProofUrl(path: string): Promise<string | null> {
  const { data, error } = await supabase.storage.from('order-payment-proofs').createSignedUrl(path, 600)
  if (error) return null
  return data?.signedUrl ?? null
}

export function buyerMarkPaymentSent(orderId: string, reference: string, proofPath?: string | null) {
  return rpc<void>('buyer_mark_payment_sent', { p_order_id: orderId, p_reference: reference, p_proof_path: proofPath || null })
}

export function buyerCancelOrder(orderId: string, reason?: string | null) {
  return rpc<void>('buyer_cancel_order', { p_order_id: orderId, p_reason: reason || null })
}

// ---------- Seller ----------

const PROOF_BUCKET = 'halal-proofs'
const LEGACY_PROOF = 'legacy:'
const isPrivateProof = (ref: string) => !ref.startsWith(LEGACY_PROOF) && !/^https?:/i.test(ref)

/** Uploads halal proof to the private bucket; returns the reference to keep in store_products.halal_proof. */
export async function uploadHalalProof(storeId: string, file: File): Promise<string> {
  const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg'
  const path = `${storeId}/${Date.now()}_${Math.random().toString(36).slice(2, 10)}.${ext}`
  const { error } = await supabase.storage.from(PROOF_BUCKET).upload(path, file, { contentType: file.type || undefined })
  if (error) throw error
  return path
}

/**
 * Links for proof references, by reference. Private files get a link that works for 10 minutes;
 * `legacy:<id>` is a public link that an app before 2.2.1 saved. Only the store's managers and admins get any.
 */
export async function halalProofUrls(refs: string[]): Promise<Record<string, string>> {
  const urls: Record<string, string> = {}
  const paths = refs.filter(isPrivateProof)
  const legacy = refs.filter((r) => r.startsWith(LEGACY_PROOF)).map((r) => r.slice(LEGACY_PROOF.length))
  const [signed, old] = await Promise.all([
    paths.length ? supabase.storage.from(PROOF_BUCKET).createSignedUrls(paths, 600) : null,
    legacy.length ? supabase.from('store_product_legacy_proofs').select('id, url').in('id', legacy) : null,
  ])
  for (const f of signed?.data ?? []) if (f.path && f.signedUrl) urls[f.path] = f.signedUrl
  for (const row of old?.data ?? []) urls[LEGACY_PROOF + row.id] = row.url
  return urls
}

/** Deletes private proof files that no product uses any more. Old public files can only be deleted by an admin. */
export async function deleteHalalProof(refs: string[]): Promise<void> {
  const paths = refs.filter(isPrivateProof)
  if (!paths.length) return
  const { error } = await supabase.storage.from(PROOF_BUCKET).remove(paths)
  if (error) console.warn('Could not delete halal proof files', error)
}

export function merchantDecideOrder(orderId: string, accept: boolean, note?: string | null) {
  return rpc<string>('merchant_decide_order', { p_order_id: orderId, p_accept: accept, p_note: note || null })
}

export function merchantUpdateOrder(orderId: string, status: string, opts: { trackingNumber?: string; courierName?: string; note?: string } = {}) {
  return rpc<void>('merchant_update_order', {
    p_order_id: orderId,
    p_status: status,
    p_tracking_number: opts.trackingNumber || null,
    p_courier_name: opts.courierName || null,
    p_note: opts.note || null,
  })
}

/** Next statuses a seller can move a direct-pay order to (mirrors merchant_update_order on the server). */
export function sellerNextStatuses(order: { status: string; payment_method?: string | null }): string[] {
  const cash = order.payment_method === 'cash'
  switch (order.status) {
    case 'accepted': return cash ? ['delivered', 'ready', 'shipped', 'paid', 'cancelled'] : ['paid', 'cancelled']
    case 'payment_sent': return ['paid', 'accepted', 'cancelled']
    case 'paid': return ['delivered', 'ready', 'shipped', 'cancelled']
    case 'ready': return ['delivered', 'shipped', 'cancelled']
    case 'shipped': return ['delivered']
    // The buyer taps Received; the seller may close it themselves 3 days after handover.
    case 'delivered': return (order as any).handed_over_at && Date.now() - new Date((order as any).handed_over_at).getTime() > 3 * 86400000 ? ['completed'] : []
    default: return []
  }
}

export function buyerConfirmReceived(orderId: string) {
  return rpc('buyer_confirm_received', { p_order_id: orderId })
}

export interface StoreSales {
  orders: number
  revenue: number
  items: number
  buyers: number
  open_orders: number
  waiting_received: number
  products: { id: string; name: string; name_zh: string | null; stock: number | null; quantity: number; revenue: number }[]
  days: { day: string; orders: number; revenue: number }[]
  low_stock: { id: string; name: string; name_zh: string | null; stock: number | null }[]
}

export function getStoreSales(storeId: string, days = 30): Promise<StoreSales> {
  return rpc<StoreSales>('get_store_sales', { p_store_id: storeId, p_days: days })
}

export interface StorePayout {
  bank_code: string
  bank_name: string | null
  branch_name: string | null
  account_name: string
  account_number: string
  updated_at: string
}

export async function getStorePayout(storeId: string): Promise<StorePayout | null> {
  const data = await rpc<StorePayout[]>('get_store_payout', { p_store_id: storeId })
  return data?.[0] ?? null
}

/** Saves the store's bank account. Pass accountNumber null to remove it (also turns bank transfer off). */
export function setStorePayout(storeId: string, p: { bankCode: string; bankName?: string; branchName?: string; accountName: string; accountNumber: string | null }) {
  return rpc<void>('set_store_payout', {
    p_store_id: storeId,
    p_bank_code: p.bankCode,
    p_bank_name: p.bankName || null,
    p_branch_name: p.branchName || null,
    p_account_name: p.accountName,
    p_account_number: p.accountNumber,
  })
}

// ---------- Group links (LINE / WhatsApp / Telegram) ----------

export interface StoreGroupInfo {
  has_group: boolean
  platform: string | null
  label: string | null
  my_status: 'pending' | 'approved' | 'rejected' | 'revoked' | null
  url: string | null
}

export async function getStoreGroupInfo(storeId: string): Promise<StoreGroupInfo | null> {
  const data = await rpc<StoreGroupInfo[]>('get_store_group_info', { p_store_id: storeId })
  return data?.[0] ?? null
}

export function setStoreGroupLink(storeId: string, platform: string, url: string | null, label?: string | null) {
  return rpc<void>('set_store_group_link', { p_store_id: storeId, p_platform: platform, p_url: url, p_label: label || null })
}

export function requestStoreGroupJoin(storeId: string, dropId?: string | null, message?: string | null) {
  return rpc<string>('request_store_group_join', { p_store_id: storeId, p_drop_id: dropId || null, p_message: message || null })
}

export function decideStoreGroupJoin(requestId: string, decision: 'approved' | 'rejected' | 'revoked') {
  return rpc<void>('decide_store_group_join', { p_request_id: requestId, p_decision: decision })
}

// ---------- Pre-order drops ----------

export type DropOrderMode = 'in_app' | 'form' | 'group'
export const DROP_ORDER_MODES: DropOrderMode[] = ['in_app', 'form', 'group']

/** In-app orders need a direct payment method and a direct delivery method on the store. */
export function storeTakesOrders(store: any): boolean {
  const pays: string[] = store?.payment_methods || []
  const opts = store?.delivery_options
  const has = (m: string) => Array.isArray(opts) ? opts.includes(m) : !!(opts && typeof opts === 'object' && m in opts)
  return DIRECT_PAYMENT_METHODS.some(p => pays.includes(p)) && DIRECT_DELIVERY_METHODS.some(has)
}

/** Store columns shown with a drop or a promo post (all covered by the column grants). */
export const DROP_STORE_COLUMNS = 'id, user_id, name, name_zh, logo_url, seller_type, pickup_note, is_active, payment_methods, delivery_options, order_template'
export const DROP_SELECT = `*, merchant_stores(${DROP_STORE_COLUMNS})`

export interface DropItem {
  product_id: string
  name: string
  name_zh: string | null
  price: number
  images: string[] | null
  quota: number | null
  ordered: number
  remaining: number | null
  sort: number
}

export async function getDropItems(dropId: string): Promise<DropItem[]> {
  return (await rpc<DropItem[]>('get_drop_items', { p_drop_id: dropId })) || []
}

/** Free plan of a store this month. `numbers` is only sent to the store's managers. */
export interface StorePlanUsage {
  /** No more in-app orders this month. */
  full: boolean
  items_left: number
  numbers?: {
    sales: number; max_sales: number
    items: number; max_items: number
    drops: number; max_drops: number
    max_open_drops: number
  }
}

export function getStorePlanUsage(storeId: string) {
  return rpc<StorePlanUsage | null>('get_store_plan_usage', { p_store_id: storeId })
}

/** 'upcoming' | 'open' | 'closed' | 'draft' | 'cancelled' for a drop row. */
export function dropPhase(drop: { status: string; opens_at: string; closes_at: string }, now = Date.now()) {
  if (drop.status === 'draft') return 'draft'
  if (drop.status !== 'published') return 'cancelled'
  if (now < new Date(drop.opens_at).getTime()) return 'upcoming'
  if (now >= new Date(drop.closes_at).getTime()) return 'closed'
  return 'open'
}

/** Short "2d 4h" / "3h 10m" / "12m" text for a time left. */
export function timeLeft(to: string, now = Date.now()) {
  const ms = Math.max(0, new Date(to).getTime() - now)
  const m = Math.floor(ms / 60000)
  const d = Math.floor(m / 1440)
  const h = Math.floor((m % 1440) / 60)
  if (d > 0) return `${d}d ${h}h`
  if (h > 0) return `${h}h ${m % 60}m`
  return `${Math.max(1, m)}m`
}

// ---------- Empty shop: what to show while no products are listed ----------

export interface PublicStore {
  id: string
  name: string
  name_zh: string | null
  description: string | null
  description_zh: string | null
  logo_url: string | null
  seller_type: string | null
}

export async function getActiveStores(limit = 12): Promise<PublicStore[]> {
  const { data, error } = await supabase
    .from('merchant_stores')
    .select('id, name, name_zh, description, description_zh, logo_url, seller_type')
    .eq('is_active', true)
    .order('created_at')
    .limit(limit)
  if (error) throw error
  return (data || []) as PublicStore[]
}

export interface PublicDrop {
  id: string
  title: string
  title_zh: string | null
  cover_images: string[] | null
  opens_at: string
  closes_at: string
  status: string
  merchant_stores: { name: string; name_zh: string | null } | null
}

/** Pre-orders that are open now or open later, soonest first. */
export async function getPublicDrops(limit = 6): Promise<PublicDrop[]> {
  const { data, error } = await supabase
    .from('store_drops')
    .select('id, title, title_zh, cover_images, opens_at, closes_at, status, merchant_stores(name, name_zh)')
    .eq('status', 'published')
    .gt('closes_at', new Date().toISOString())
    .order('opens_at')
    .limit(limit)
  if (error) throw error
  return (data || []) as unknown as PublicDrop[]
}

// ---------- Reviews ----------

/** An order counts as received once it is completed: the buyer tapped Received, or the seller closed it 3 days after handover. */
export const RECEIVED_STATUS = 'completed'

export interface MyReview { id: string; product_id: string; rating: number; comment: string | null }

/** The signed-in user's own reviews of these products. */
export async function getMyReviews(userId: string, productIds: string[]): Promise<MyReview[]> {
  if (!productIds.length) return []
  const { data, error } = await supabase
    .from('store_product_reviews')
    .select('id, product_id, rating, comment')
    .eq('user_id', userId)
    .in('product_id', productIds)
  if (error) throw error
  return (data || []) as MyReview[]
}

/** True when the user has a received order with this product. Only decides what to show: the database checks it again. */
export async function hasReceivedProduct(userId: string, productId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from('store_order_items')
    .select('id, store_orders!inner(id)')
    .eq('product_id', productId)
    .eq('store_orders.user_id', userId)
    .eq('store_orders.status', RECEIVED_STATUS)
    .limit(1)
  if (error) throw error
  return (data || []).length > 0
}

/** Adds a review, or updates the user's existing one. Throws 'review_needs_received_order' when the database refuses a new one. */
export async function saveReview(input: { userId: string; productId: string; rating: number; comment: string | null; existingId?: string | null }): Promise<void> {
  const { userId, productId, rating, comment, existingId } = input
  if (existingId) {
    const { error } = await supabase
      .from('store_product_reviews')
      .update({ rating, comment, updated_at: new Date().toISOString() })
      .eq('id', existingId)
    if (error) throw error
    return
  }
  const { error } = await supabase.from('store_product_reviews').insert({ product_id: productId, user_id: userId, rating, comment })
  // 42501: the row was refused by the insert policy.
  if (error) throw error.code === '42501' ? new Error('review_needs_received_order') : error
}

// ---------- Reels (promo posts) ----------

export interface ReelPost {
  post_id: string
  store_id: string
  store_name: string
  store_name_zh: string | null
  store_logo: string | null
  seller_type: string
  caption: string | null
  caption_zh: string | null
  images: string[]
  external_video_url: string | null
  created_at: string
  drop_id: string | null
  drop_title: string | null
  drop_title_zh: string | null
  opens_at: string | null
  closes_at: string | null
  order_modes: string[] | null
  area_note: string | null
  product_id: string | null
  product_name: string | null
  price_from: number | null
  phase: 'open' | 'upcoming' | 'product'
}

export async function getMarketplaceReels(limit = 20, offset = 0): Promise<ReelPost[]> {
  return (await rpc<ReelPost[]>('get_marketplace_reels', { p_limit: limit, p_offset: offset })) || []
}

export const SOCIAL_VIDEO_RE = /^https:\/\/(www\.)?(instagram\.com\/(reel|reels|p)\/|tiktok\.com\/@[^/]+\/video\/|vt\.tiktok\.com\/|vm\.tiktok\.com\/)/i

/** Images for drops and posts go to the public store_assets bucket under the uploader's folder. */
export async function uploadStoreImage(userId: string, folder: string, original: File): Promise<string> {
  // Resized on the phone like product photos; a picture it can't decode goes up as it is.
  const file = await useImageResizer().resizeImage(original, 1200, 0.8).catch(() => original)
  if (file.size > 5 * 1024 * 1024) throw new Error('image_too_big')
  const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg'
  const path = `${userId}/${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`
  const { error } = await supabase.storage.from('store_assets').upload(path, file, { contentType: file.type || undefined })
  if (error) throw error
  return supabase.storage.from('store_assets').getPublicUrl(path).data.publicUrl
}

/** Store ids the signed-in user runs: their own store plus stores of communities they manage. */
export async function getManagedStores(): Promise<any[]> {
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) return []
  const uid = session.user.id
  const [{ data: own }, { data: managed }] = await Promise.all([
    supabase.from('merchant_stores').select(DROP_STORE_COLUMNS).eq('user_id', uid),
    supabase.from('community_managers').select('community_id').eq('user_id', uid),
  ])
  const stores = new Map<string, any>(((own || []) as any[]).map(s => [s.id, s]))
  const communityIds = ((managed || []) as any[]).map(m => m.community_id).filter(Boolean)
  if (communityIds.length) {
    const { data } = await supabase.from('merchant_stores').select(DROP_STORE_COLUMNS).in('community_id', communityIds)
    for (const s of (data || []) as any[]) stores.set(s.id, s)
  }
  return [...stores.values()]
}

export interface ReelTarget { dropId?: string; productId?: string }

/**
 * A Reels post filled in from what the seller already wrote: the description becomes the caption and the
 * photos come from the pre-order's covers, else its menu, or from the product.
 */
export async function reelPostFrom(target: ReelTarget) {
  const cap = (s: string | null | undefined) => s?.trim().slice(0, 1000) || null
  if (target.dropId) {
    const { data: drop, error } = await supabase.from('store_drops')
      .select('store_id, description, description_zh, cover_images').eq('id', target.dropId).single()
    if (error) throw error
    let images: string[] = drop.cover_images || []
    if (!images.length) {
      const { data: items } = await supabase.from('store_drop_items')
        .select('sort, store_products(images)').eq('drop_id', target.dropId).order('sort')
      images = ((items || []) as any[]).map(i => i.store_products?.images?.[0]).filter(Boolean)
    }
    return {
      store_id: drop.store_id as string, drop_id: target.dropId as string | null, product_id: null as string | null,
      caption: cap(drop.description), caption_zh: cap(drop.description_zh), images: images.slice(0, 5),
    }
  }
  const { data: product, error } = await supabase.from('store_products')
    .select('store_id, description, description_zh, images').eq('id', target.productId!).single()
  if (error) throw error
  return {
    store_id: product.store_id as string, drop_id: null as string | null, product_id: target.productId!,
    caption: cap(product.description), caption_zh: cap(product.description_zh),
    images: ((product.images || []) as string[]).slice(0, 5),
  }
}
