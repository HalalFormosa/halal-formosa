<template>
  <div v-if="sameShop.length || alsoLike.length" class="related">
    <section v-if="sameShop.length">
      <div class="related-head">
        <h3>{{ $t('store.fromSameShop') }}</h3>
        <button type="button" class="see-all" @click="pushOrBack(router, '/store/merchant/' + storeId)">
          {{ $t('store.seeAll') }} <ion-icon :icon="chevronForwardOutline" />
        </button>
      </div>
      <div class="row">
        <button v-for="p in sameShop" :key="p.id" type="button" class="card" @click="open(p.id)">
          <span class="photo">
            <img :src="p.images?.[0] || '/favicon-32x32.png'" alt="" loading="lazy" />
            <StoreLogoBadge :src="p.merchant_stores?.logo_url" :name="p.merchant_stores?.name" />
          </span>
          <span class="name">{{ name(p) }}</span>
          <HalalProofLabel :product="p" class="proof" />
          <OriginalPrice :product="p" />
          <span class="price">{{ $t('store.twd') }}{{ Number(p.price).toLocaleString() }}</span>
          <span class="meta">
            <span v-if="p.avg_rating > 0">★ {{ p.avg_rating }}</span>
            <span v-if="p.sale_count > 0">{{ $t('store.sold', { count: p.sale_count }) }}</span>
          </span>
        </button>
      </div>
    </section>

    <section v-if="alsoLike.length">
      <div class="related-head">
        <h3>{{ $t('store.youMayAlsoLike') }}</h3>
      </div>
      <div class="grid">
        <button v-for="p in alsoLike" :key="p.id" type="button" class="card" @click="open(p.id)">
          <span class="photo">
            <img :src="p.images?.[0] || '/favicon-32x32.png'" alt="" loading="lazy" />
            <StoreLogoBadge :src="p.merchant_stores?.logo_url" :name="p.merchant_stores?.name" />
          </span>
          <span class="name">{{ name(p) }}</span>
          <HalalProofLabel :product="p" class="proof" />
          <OriginalPrice :product="p" />
          <span class="price">{{ $t('store.twd') }}{{ Number(p.price).toLocaleString() }}</span>
          <span class="meta">
            <span v-if="p.avg_rating > 0">★ {{ p.avg_rating }}</span>
            <span v-if="p.sale_count > 0">{{ $t('store.sold', { count: p.sale_count }) }}</span>
          </span>
        </button>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { pushOrBack } from '@/utils/pushOrBack'
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { IonIcon } from '@ionic/vue'
import { chevronForwardOutline } from 'ionicons/icons'
import { useI18n } from 'vue-i18n'
import { supabase } from '@/plugins/supabaseClient'
import HalalProofLabel from '@/components/store/HalalProofLabel.vue'
import StoreLogoBadge from '@/components/store/StoreLogoBadge.vue'
import OriginalPrice from '@/components/store/OriginalPrice.vue'

const props = defineProps<{ productId: string; storeId: string | null; categoryId: number | null }>()
const router = useRouter()
const { locale } = useI18n()

interface Related {
  id: string
  name: string | null
  name_zh: string | null
  price: number
  images: string[] | null
  avg_rating: number
  sale_count: number
  category_id: number | null
  has_halal_proof?: boolean | null
  merchant_stores?: { name: string; logo_url: string | null } | null
}

const SHOP_LIMIT = 10
const LIKE_LIMIT = 8
const sameShop = ref<Related[]>([])
const alsoLike = ref<Related[]>([])

function name(p: Related) {
  return (locale.value === 'zh' ? p.name_zh || p.name : p.name || p.name_zh) || ''
}
// Takes this product's place in the history, so Back leaves the products for the screen they were
// opened from instead of walking through every one looked at.
function open(id: string) {
  router.replace('/store/product/' + id)
}

function bestSellers() {
  return supabase
    .from('store_products')
    // Not by name: asking for has_halal_proof fails the whole query on a database without that column.
    .select('*, merchant_stores(name, logo_url)')
    .eq('is_active', true)
    .neq('id', props.productId)
    .order('sale_count', { ascending: false })
}

onMounted(async () => {
  if (props.storeId) {
    const { data } = await bestSellers().eq('store_id', props.storeId).limit(SHOP_LIMIT)
    sameShop.value = (data as Related[]) || []
  }
  // Same category first, then other best sellers until the grid is full. Nothing already in the shop row.
  const picked: Related[] = []
  const skip = new Set(sameShop.value.map(p => p.id))
  const take = (rows: Related[] | null) => {
    for (const p of rows || []) {
      if (picked.length >= LIKE_LIMIT) return
      if (skip.has(p.id)) continue
      skip.add(p.id)
      picked.push(p)
    }
  }
  const enough = LIKE_LIMIT + SHOP_LIMIT
  if (props.categoryId !== null) take((await bestSellers().eq('category_id', props.categoryId).limit(enough)).data as Related[])
  if (picked.length < LIKE_LIMIT) take((await bestSellers().limit(enough + LIKE_LIMIT)).data as Related[])
  alsoLike.value = picked
})
</script>

<style scoped>
.related { margin-top: 24px; }
.related-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 20px 0 10px; }
.related-head h3 { margin: 0; font-size: 1rem; font-weight: 700; }
.see-all { display: inline-flex; align-items: center; gap: 2px; padding: 4px 0; border: 0; background: none; color: var(--ion-color-carrot); font: inherit; font-size: 13px; font-weight: 600; cursor: pointer; }
.row { display: flex; gap: 10px; overflow-x: auto; scrollbar-width: none; }
.row::-webkit-scrollbar { display: none; }
.row .card { flex: 0 0 132px; }
.grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.card { display: flex; flex-direction: column; min-width: 0; padding: 0; border: 1px solid rgba(128, 128, 128, 0.18); border-radius: 14px; overflow: hidden; background: var(--ion-card-background, #fff); color: var(--ion-text-color); font: inherit; text-align: left; cursor: pointer; }
.photo { position: relative; display: block; }
.card img { width: 100%; aspect-ratio: 1; object-fit: cover; display: block; }
.name { margin: 8px 8px 4px; font-size: 13px; line-height: 1.3; min-height: 2.6em; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.proof { margin: 0 8px 4px; }
.price { margin: auto 8px 0; font-size: 14px; font-weight: 800; color: var(--ion-color-carrot); }
.meta { display: flex; justify-content: space-between; gap: 6px; margin: 4px 8px 8px; min-height: 16px; font-size: 11px; color: var(--ion-color-medium); }
</style>
