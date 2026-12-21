<template>
  <ion-page>
    <ion-header>
      <app-header :title="$t('marketplace.sales.title')" :showBack="true" icon="none" />
    </ion-header>

    <ion-content :fullscreen="true">
      <ion-refresher slot="fixed" @ionRefresh="doRefresh($event)">
        <ion-refresher-content />
      </ion-refresher>

      <div class="sales-wrapper">
        <p class="intro">{{ $t('marketplace.sales.intro') }}</p>

        <ion-select v-if="stores.length > 1" v-model="storeId" interface="popover" :label="$t('marketplace.sales.store')" class="store-select" @ionChange="load">
          <ion-select-option v-for="s in stores" :key="s.id" :value="s.id">{{ s.name }}</ion-select-option>
        </ion-select>

        <div class="range" role="tablist">
          <button v-for="d in [7, 30, 90]" :key="d" type="button" role="tab" :aria-selected="days === d" :class="{ active: days === d }" @click="days = d; load()">
            {{ $t('marketplace.sales.lastDays', { n: d }) }}
          </button>
        </div>

        <div v-if="loading" class="ion-text-center ion-padding"><ion-spinner name="dots" /></div>
        <p v-else-if="stores.length === 0" class="empty">{{ $t('marketplace.sellerDrops.noStore') }}</p>

        <template v-else-if="sales">
          <div class="tiles">
            <div class="tile"><span class="tile-label">{{ $t('marketplace.sales.revenue') }}</span><span class="tile-value">{{ $t('store.twd') }}{{ money(sales.revenue) }}</span></div>
            <div class="tile"><span class="tile-label">{{ $t('marketplace.sales.orders') }}</span><span class="tile-value">{{ sales.orders }}</span></div>
            <div class="tile"><span class="tile-label">{{ $t('marketplace.sales.itemsSold') }}</span><span class="tile-value">{{ sales.items }}</span></div>
            <div class="tile"><span class="tile-label">{{ $t('marketplace.sales.buyers') }}</span><span class="tile-value">{{ sales.buyers }}</span></div>
          </div>

          <SellerPlanUsage :usage="plan" />

          <div v-if="sales.open_orders || sales.waiting_received" class="notice" @click="router.push('/merchant/store/orders')">
            <ion-icon :icon="hourglassOutline" />
            <span>{{ $t('marketplace.sales.openNotice', { open: sales.open_orders, waiting: sales.waiting_received }) }}</span>
          </div>

          <p class="note">{{ $t('marketplace.sales.countedNote') }}</p>

          <!-- Sales per day: one bar per day with sales, length = that day's amount. -->
          <div class="card" v-if="sales.days.length">
            <h3 class="section-title">{{ $t('marketplace.sales.perDay') }}</h3>
            <div v-for="d in sales.days" :key="d.day" class="day-row">
              <span class="day-label">{{ formatDay(d.day) }}</span>
              <div class="bar-track"><div class="bar" :style="{ width: barWidth(d.revenue) }"></div></div>
              <span class="day-value">{{ $t('store.twd') }}{{ money(d.revenue) }}</span>
            </div>
          </div>

          <div class="card">
            <h3 class="section-title">{{ $t('marketplace.sales.byProduct') }}</h3>
            <p v-if="!sales.products.length" class="empty small">{{ $t('marketplace.sales.none') }}</p>
            <div v-for="p in sales.products" :key="p.id" class="product-row">
              <div class="product-info">
                <strong>{{ localized(p.name_zh, p.name) }}</strong>
                <span class="meta">{{ $t('marketplace.sales.soldStock', { sold: p.quantity, stock: p.stock ?? 0 }) }}</span>
              </div>
              <span class="product-value">{{ $t('store.twd') }}{{ money(p.revenue) }}</span>
            </div>
          </div>

          <div class="card" v-if="sales.low_stock.length">
            <h3 class="section-title">{{ $t('marketplace.sales.lowStock') }}</h3>
            <div v-for="p in sales.low_stock" :key="p.id" class="product-row" @click="router.push('/merchant/store/product/edit/' + p.id)">
              <div class="product-info"><strong>{{ localized(p.name_zh, p.name) }}</strong></div>
              <span :class="['stock-pill', { out: !p.stock }]">{{ p.stock ? $t('marketplace.sales.leftN', { n: p.stock }) : $t('marketplace.drop.soldOut') }}</span>
            </div>
          </div>
        </template>
      </div>
    </ion-content>
  </ion-page>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import {
  IonPage, IonHeader, IonContent, IonRefresher, IonRefresherContent, IonSpinner, IonSelect, IonSelectOption, IonIcon, toastController
} from '@ionic/vue'
import { hourglassOutline } from 'ionicons/icons'
import { useI18n } from 'vue-i18n'
import AppHeader from '@/components/AppHeader.vue'
import SellerPlanUsage from '@/components/store/SellerPlanUsage.vue'
import { getManagedStores, getStoreSales, getStorePlanUsage, marketplaceErrorMessage, type StorePlanUsage, type StoreSales } from '@/services/MarketplaceService'

const { locale } = useI18n()
const router = useRouter()
const stores = ref<any[]>([])
const storeId = ref<string | null>(null)
const days = ref(30)
const sales = ref<StoreSales | null>(null)
const plan = ref<StorePlanUsage | null>(null)
const loading = ref(true)

function localized(zh?: string | null, en?: string | null) {
  return (locale.value === 'zh' ? zh || en : en || zh) || ''
}
function money(n: number) { return Number(n || 0).toLocaleString() }
function formatDay(d: string) {
  return new Date(d + 'T00:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}
function barWidth(v: number) {
  const max = Math.max(...(sales.value?.days || []).map(d => Number(d.revenue)), 1)
  return Math.max(4, Math.round((Number(v) / max) * 100)) + '%'
}

async function load() {
  if (!storeId.value) return
  loading.value = true
  try {
    const [s, u] = await Promise.all([
      getStoreSales(storeId.value, days.value),
      getStorePlanUsage(storeId.value).catch(() => null),
    ])
    sales.value = s
    plan.value = u
  } catch (err) {
    const el = await toastController.create({ message: marketplaceErrorMessage(err), duration: 2500, color: 'danger' })
    el.present()
  } finally {
    loading.value = false
  }
}

async function doRefresh(e: any) {
  await load()
  e.target.complete()
}

onMounted(async () => {
  stores.value = await getManagedStores()
  storeId.value = stores.value[0]?.id || null
  if (storeId.value) await load()
  else loading.value = false
})
</script>

<style scoped>
.sales-wrapper { padding: 16px; display: flex; flex-direction: column; gap: 12px; }
.intro, .note { font-size: 0.82rem; color: var(--ion-color-medium); margin: 0; }
.store-select { background: var(--ion-card-background, #fff); border-radius: 12px; padding: 0 12px; }
.range { display: flex; gap: 6px; }
.range button { flex: 1; height: 36px; border-radius: 18px; border: 1px solid rgba(0, 0, 0, 0.1); background: transparent; color: var(--ion-color-medium); font: inherit; font-size: 0.8rem; font-weight: 600; cursor: pointer; }
.range button.active { background: var(--ion-color-carrot); border-color: var(--ion-color-carrot); color: #000; font-weight: 700; }
.tiles { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.tile, .card { background: var(--card-bg, var(--ion-card-background, #fff)); border: 1px solid var(--card-border, transparent); box-shadow: var(--card-shadow); border-radius: 14px; padding: 12px 14px; }
.tile { display: flex; flex-direction: column; gap: 4px; }
.tile-label { font-size: 0.75rem; color: var(--ion-color-medium); }
.tile-value { font-size: 1.3rem; font-weight: 800; color: var(--ion-text-color); font-variant-numeric: tabular-nums; }
.notice { display: flex; align-items: center; gap: 8px; padding: 10px 12px; border-radius: 12px; background: rgba(230, 126, 34, 0.12); color: var(--ion-text-color); font-size: 0.85rem; cursor: pointer; }
.notice ion-icon { color: var(--ion-color-carrot); font-size: 18px; flex-shrink: 0; }
.section-title { margin: 0 0 8px; font-size: 0.95rem; font-weight: 700; color: var(--ion-text-color); }
.day-row { display: grid; grid-template-columns: 60px 1fr auto; align-items: center; gap: 8px; padding: 3px 0; font-size: 0.8rem; }
.day-label { color: var(--ion-color-medium); }
.bar-track { height: 10px; border-radius: 5px; background: rgba(0, 0, 0, 0.06); overflow: hidden; }
.bar { height: 100%; border-radius: 5px; background: var(--ion-color-carrot); }
.day-value { font-variant-numeric: tabular-nums; color: var(--ion-text-color); }
.product-row { display: flex; align-items: center; gap: 10px; padding: 8px 0; border-top: 1px solid rgba(0, 0, 0, 0.05); cursor: default; }
.product-row:first-of-type { border-top: 0; }
.product-info { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.product-info strong { font-size: 0.88rem; color: var(--ion-text-color); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.meta { font-size: 0.75rem; color: var(--ion-color-medium); }
.product-value { font-weight: 700; font-variant-numeric: tabular-nums; color: var(--ion-text-color); }
.stock-pill { font-size: 0.72rem; font-weight: 700; padding: 3px 8px; border-radius: 10px; background: rgba(230, 126, 34, 0.15); color: var(--ion-color-carrot-shade, #b35f12); }
.stock-pill.out { background: rgba(220, 53, 69, 0.12); color: #b02a37; }
.empty { text-align: center; color: var(--ion-color-medium); padding: 24px 0; }
.empty.small { padding: 8px 0; font-size: 0.85rem; }
.ion-palette-dark .range button { border-color: rgba(255, 255, 255, 0.15); }
.ion-palette-dark .bar-track { background: rgba(255, 255, 255, 0.08); }
.ion-palette-dark .stock-pill { color: #f5a65b; }
.ion-palette-dark .stock-pill.out { color: #ff8a95; }
</style>
