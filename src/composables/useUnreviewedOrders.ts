import { computed, ref } from 'vue'
import { supabase } from '@/plugins/supabaseClient'

// Shared by the header bell, My Orders and Notifications, so they always agree.
const orderIds = ref<string[]>([])
let loadedFor: string | null = null
let loadedAt = 0

/** Received orders that still have a product the buyer hasn't rated. */
async function refreshUnreviewed(force = false) {
  const { data: { session } } = await supabase.auth.getSession()
  const uid = session && !session.user.is_anonymous ? session.user.id : null
  if (!uid) { orderIds.value = []; loadedFor = null; return }
  if (!force && loadedFor === uid && Date.now() - loadedAt < 60_000) return
  loadedFor = uid
  loadedAt = Date.now()
  try {
    // Loaded on demand: the header uses this, and the marketplace code shouldn't ride along at launch.
    const { getMyReviews, RECEIVED_STATUS } = await import('@/services/MarketplaceService')
    const { data, error } = await supabase.from('store_orders')
      .select('id, store_order_items(store_products(id))')
      .eq('user_id', uid).eq('status', RECEIVED_STATUS)
      .order('created_at', { ascending: false }).limit(50)
    if (error) throw error
    // Products the seller has since taken down can't be rated, so they don't count.
    const orders = ((data || []) as any[]).map(o => ({
      id: o.id as string,
      products: (o.store_order_items || []).map((i: any) => i.store_products?.id).filter(Boolean) as string[],
    }))
    const all = [...new Set(orders.flatMap(o => o.products))]
    const rated = new Set((await getMyReviews(uid, all)).map(r => r.product_id))
    orderIds.value = orders.filter(o => o.products.some(p => !rated.has(p))).map(o => o.id)
  } catch (err) {
    loadedAt = 0
    console.warn('Unreviewed orders load failed', err)
  }
}

export function useUnreviewedOrders() {
  return { unreviewedIds: orderIds, unreviewedCount: computed(() => orderIds.value.length), refreshUnreviewed }
}
