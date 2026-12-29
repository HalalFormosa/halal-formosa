<template>
  <!-- The whole catalogue is empty (not a search or filter without results): show the shops, their
       pre-orders and a way to start selling, so a first visitor has somewhere to go. -->
  <div class="empty-shop" data-testid="store-empty-shop">
    <header class="intro">
      <h2>{{ $t('marketplace.emptyShop.title') }}</h2>
      <p>{{ $t('marketplace.emptyShop.body') }}</p>
    </header>

    <section v-if="drops.length">
      <h3>{{ $t('marketplace.drop.storeSection') }}</h3>
      <button v-for="d in drops" :key="d.id" type="button" class="row-card" data-testid="empty-shop-drop" @click="openDrop(d)">
        <img v-if="d.cover_images?.[0]" :src="d.cover_images[0]" alt="" class="thumb" loading="lazy" />
        <span v-else class="thumb thumb-fallback"><ion-icon :icon="calendarOutline" /></span>
        <span class="row-text">
          <strong>{{ localized(d.title_zh, d.title) }}</strong>
          <small>{{ localized(d.merchant_stores?.name_zh, d.merchant_stores?.name) }}</small>
          <small class="when">{{ dropPhase(d) === 'open' ? $t('marketplace.drop.closesIn', { time: timeLeft(d.closes_at) }) : $t('marketplace.drop.opensIn', { time: timeLeft(d.opens_at) }) }}</small>
        </span>
        <ion-icon :icon="chevronForwardOutline" class="chevron" aria-hidden="true" />
      </button>
    </section>

    <section v-if="stores.length">
      <h3>{{ $t('marketplace.emptyShop.shops') }}</h3>
      <button v-for="s in stores" :key="s.id" type="button" class="row-card" data-testid="empty-shop-store" @click="openStore(s)">
        <img v-if="s.logo_url" :src="s.logo_url" alt="" class="thumb round" loading="lazy" />
        <span v-else class="thumb round thumb-fallback"><ion-icon :icon="storefrontOutline" /></span>
        <span class="row-text">
          <strong>{{ localized(s.name_zh, s.name) }}</strong>
          <small v-if="localized(s.description_zh, s.description)" class="clamp">{{ localized(s.description_zh, s.description) }}</small>
          <small v-else-if="s.seller_type">{{ $t('marketplace.sellerType.' + s.seller_type) }}</small>
        </span>
        <ion-icon :icon="chevronForwardOutline" class="chevron" aria-hidden="true" />
      </button>
    </section>

    <section class="sell-card">
      <h3>{{ $t('marketplace.emptyShop.sellTitle') }}</h3>
      <p>{{ $t('marketplace.emptyShop.sellBody') }}</p>
      <ion-button expand="block" color="carrot" class="sell-btn" data-testid="empty-shop-sell" @click="sellWithUs">
        {{ $t('marketplace.emptyShop.sellButton') }}
      </ion-button>
    </section>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { IonButton, IonIcon } from '@ionic/vue'
import { calendarOutline, chevronForwardOutline, storefrontOutline } from 'ionicons/icons'
import { useI18n } from 'vue-i18n'
import { ActivityLogService } from '@/services/ActivityLogService'
import { dropPhase, getActiveStores, getPublicDrops, timeLeft, type PublicDrop, type PublicStore } from '@/services/MarketplaceService'

const { locale } = useI18n()
const router = useRouter()
const stores = ref<PublicStore[]>([])
const drops = ref<PublicDrop[]>([])

function localized(zh?: string | null, en?: string | null) {
  return (locale.value === 'zh' ? zh || en : en || zh) || ''
}

function go(path: string) {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  router.push(path)
}
function openStore(s: PublicStore) {
  ActivityLogService.log('store_empty_shop_open_store', { store_id: s.id })
  go('/store/merchant/' + s.id)
}
function openDrop(d: PublicDrop) {
  ActivityLogService.log('store_empty_shop_open_drop', { drop_id: d.id })
  go('/store/drop/' + d.id)
}
function sellWithUs() {
  ActivityLogService.log('store_empty_shop_sell_click')
  go('/merchant/register')
}

onMounted(() => {
  // Separate loads: if one fails, the other part and the button still show.
  getActiveStores().then((rows) => { stores.value = rows }).catch((err) => console.warn('Shops load failed', err))
  getPublicDrops().then((rows) => { drops.value = rows }).catch((err) => console.warn('Pre-orders load failed', err))
})
</script>

<style scoped>
.empty-shop { display: flex; flex-direction: column; gap: 22px; max-width: 640px; margin: 0 auto; padding: 8px 16px 40px; }
.intro h2 { margin: 0; font-size: 1.25rem; font-weight: 800; letter-spacing: -0.01em; color: var(--ion-text-color); }
.intro p { margin: 6px 0 0; font-size: 0.9rem; line-height: 1.5; color: var(--ion-color-medium); }
section { display: flex; flex-direction: column; gap: 10px; }
section > h3 { margin: 0; font-size: 1rem; font-weight: 700; color: var(--ion-text-color); }
.row-card { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 72px; padding: 12px; border: 1px solid var(--card-border); border-radius: var(--radius-lg); background: var(--card-bg); box-shadow: var(--card-shadow); color: var(--ion-text-color); font: inherit; text-align: start; cursor: pointer; }
.thumb { flex-shrink: 0; width: 52px; height: 52px; border-radius: var(--radius-sm); object-fit: cover; }
.thumb.round { border-radius: 50%; }
.thumb-fallback { display: flex; align-items: center; justify-content: center; font-size: 24px; color: var(--ion-color-medium); background: rgba(128, 128, 128, 0.16); }
.row-text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.row-text strong { font-size: 0.95rem; font-weight: 700; }
.row-text small { font-size: 0.8rem; line-height: 1.4; color: var(--ion-color-medium); }
.row-text small.when { font-weight: 600; color: var(--ion-text-color); }
.clamp { display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.chevron { flex-shrink: 0; font-size: 18px; color: var(--ion-color-medium); }
[dir='rtl'] .chevron { transform: scaleX(-1); }
.sell-card { gap: 6px; padding: 18px 16px; border: 1px solid var(--card-border); border-radius: var(--radius-lg); background: var(--card-bg); box-shadow: var(--card-shadow); }
.sell-card p { margin: 0 0 8px; font-size: 0.88rem; line-height: 1.5; color: var(--ion-color-medium); }
.sell-btn { --color: #000; margin: 0; font-weight: 700; text-transform: none; letter-spacing: 0; }
</style>
