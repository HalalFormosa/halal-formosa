<template>
  <!-- "Rate your order" on the receipt, where every Received button leads. -->
  <section v-if="visible" class="rate-card" data-testid="rate-order-card">
    <h2>{{ $t('marketplace.review.rateTitle') }}</h2>
    <p>{{ $t('marketplace.review.rateBody') }}</p>
    <button v-for="p in products" :key="p.id" type="button" class="rate-row" data-testid="rate-order-item" @click="current = p">
      <img v-if="p.images?.[0]" :src="p.images[0]" alt="" class="thumb" loading="lazy" />
      <span class="name">{{ localized(p.name_zh, p.name) }}</span>
      <span v-if="mine[p.id]" class="rated" :aria-label="`${mine[p.id].rating} / 5`">★ {{ mine[p.id].rating }}</span>
      <span v-else class="rate-label">{{ $t('marketplace.review.rate') }}</span>
    </button>

    <StoreReviewSheet :product="current" :existing="current ? mine[current.id] ?? null : null" :user-id="userId" @close="current = null" @saved="load" />
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import StoreReviewSheet from '@/components/store/StoreReviewSheet.vue'
import { supabase } from '@/plugins/supabaseClient'
import { RECEIVED_STATUS, getMyReviews, type MyReview } from '@/services/MarketplaceService'

interface RateProduct { id: string; name: string | null; name_zh: string | null; images: string[] | null }

/** An order row read with ORDER_SELECT. */
const props = defineProps<{ order: { id: string; status: string; user_id: string | null; store_order_items?: { store_products: RateProduct | null }[] } }>()

const { locale } = useI18n()
const userId = ref<string | null>(null)
const mine = ref<Record<string, MyReview>>({})
const current = ref<RateProduct | null>(null)
// Decided on load: the card shows while something is unrated, and stays for this visit once it did.
const visible = ref(false)

// Products the seller has since taken down can't be opened or read, so they are left out.
const products = computed<RateProduct[]>(() => {
  const found = new Map<string, RateProduct>()
  for (const item of props.order.store_order_items || []) if (item.store_products) found.set(item.store_products.id, item.store_products)
  return [...found.values()]
})

function localized(zh?: string | null, en?: string | null) {
  return (locale.value === 'zh' ? zh || en : en || zh) || ''
}

async function load() {
  if (props.order.status !== RECEIVED_STATUS || !products.value.length) { visible.value = false; return }
  const { data: { session } } = await supabase.auth.getSession()
  userId.value = session?.user.id ?? null
  // Sellers and admins can open the same receipt: only the buyer rates.
  if (!userId.value || userId.value !== props.order.user_id) { visible.value = false; return }
  try {
    const rows = await getMyReviews(userId.value, products.value.map(p => p.id))
    mine.value = Object.fromEntries(rows.map(r => [r.product_id, r]))
    if (products.value.some(p => !mine.value[p.id])) visible.value = true
  } catch (err) {
    console.warn('Own reviews load failed', err)
  }
}

watch(() => [props.order.id, props.order.status], load, { immediate: true })
</script>

<style scoped>
.rate-card { display: flex; flex-direction: column; gap: 8px; padding: 16px; border: 1px solid var(--card-border); border-radius: var(--radius-md); background: var(--card-bg); box-shadow: var(--card-shadow); color: var(--ion-text-color); }
h2 { margin: 0; font-size: 1.05rem; font-weight: 800; }
p { margin: 0 0 4px; font-size: 0.85rem; line-height: 1.45; color: var(--ion-color-medium); }
.rate-row { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 52px; padding: 6px 0; border: 0; border-top: 1px solid var(--card-border); background: none; color: inherit; font: inherit; text-align: start; cursor: pointer; }
.thumb { flex-shrink: 0; width: 40px; height: 40px; border-radius: var(--radius-sm); object-fit: cover; }
.name { flex: 1; min-width: 0; font-size: 0.9rem; font-weight: 600; }
.rate-label { flex-shrink: 0; padding: 7px 16px; border-radius: 999px; background: var(--ion-color-carrot); color: #000; font-size: 0.82rem; font-weight: 700; }
.rated { flex-shrink: 0; padding: 7px 4px; color: var(--ion-text-color); font-size: 0.9rem; font-weight: 700; }
</style>
