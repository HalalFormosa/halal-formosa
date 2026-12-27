<template>
  <!-- Free plan this month: pre-orders, items and sales used, each with a bar, and a warning from 75%. -->
  <div v-if="n" class="plan-card">
    <div class="plan-head">
      <strong class="plan-title">{{ $t('marketplace.plan.title') }}</strong>
      <span :class="['plan-pill', level]">{{ level === 'full' ? $t('marketplace.plan.reached') : $t('marketplace.plan.percent', { n: percent }) }}</span>
    </div>
    <div v-for="m in meters" :key="m.key" class="meter">
      <div class="meter-row">
        <span>{{ $t('marketplace.plan.' + m.key) }}</span>
        <span class="meter-value">{{ $t(m.key === 'sales' ? 'marketplace.plan.usedMoney' : 'marketplace.plan.used', { used: m.used.toLocaleString(), max: m.max.toLocaleString() }) }}</span>
      </div>
      <ion-progress-bar :value="Math.min(1, m.used / m.max)" :color="m.used >= m.max && m.key !== 'drops' ? 'danger' : 'carrot'" />
    </div>
    <p v-if="level === 'near'" class="plan-alert">{{ $t('marketplace.plan.near', { items: (n.max_items - n.items).toLocaleString(), sales: (n.max_sales - Number(n.sales)).toLocaleString() }) }}</p>
    <p v-if="n.drops >= n.max_drops" class="plan-alert">{{ $t('marketplace.plan.dropsUsed') }}</p>
    <p v-if="trialActive" class="plan-note plan-trial" data-testid="plan-trial">{{ $t('marketplace.plan.trial') }}</p>
    <p :class="usage?.full ? 'plan-alert' : 'plan-note'">{{ usage?.full ? $t('marketplace.plan.full') : $t('marketplace.plan.hint', { open: n.max_open_drops }) }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { IonProgressBar } from '@ionic/vue'
import type { StorePlanUsage } from '@/services/MarketplaceService'

const props = defineProps<{ usage: StorePlanUsage | null }>()
// The launch trial ends 1 April 2027 00:00 Taipei; the database switches back at the same moment (20261221010000).
const trialActive = Date.now() < Date.parse('2027-04-01T00:00:00+08:00')
const n = computed(() => props.usage?.numbers)
const meters = computed(() => n.value ? [
  { key: 'drops', used: n.value.drops, max: n.value.max_drops },
  { key: 'items', used: n.value.items, max: n.value.max_items },
  { key: 'sales', used: Number(n.value.sales), max: n.value.max_sales },
] : [])

// Whichever of items and sales is further along: that one stops new orders first.
// 75% is also when the server sends the seller a notice (mp_after_order_completed).
const percent = computed(() => n.value
  ? Math.min(100, Math.floor(Math.max(n.value.items / n.value.max_items, Number(n.value.sales) / n.value.max_sales) * 100))
  : 0)
const level = computed(() => props.usage?.full ? 'full' : percent.value >= 75 ? 'near' : 'ok')
</script>

<style scoped>
.plan-card { background: var(--card-bg, var(--ion-card-background, #fff)); border: 1px solid var(--card-border, transparent); box-shadow: var(--card-shadow); border-radius: 14px; padding: 12px 14px; color: var(--ion-text-color); }
.plan-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 8px; }
.plan-title { font-size: 0.95rem; }
.plan-pill { flex-shrink: 0; font-size: 0.75rem; font-weight: 700; padding: 3px 10px; border-radius: 10px; background: rgba(230, 126, 34, 0.12); color: var(--ion-text-color); }
.plan-pill.near { background: var(--ion-color-carrot); color: #000; }
.plan-pill.full { background: #b02a37; color: #fff; }
.plan-alert { font-size: 0.85rem; line-height: 1.45; margin: 0 0 8px; }
.plan-alert:last-child { margin-bottom: 0; }
.meter { margin-bottom: 10px; }
.meter-row { display: flex; justify-content: space-between; gap: 8px; font-size: 0.85rem; margin-bottom: 4px; }
.meter-value { font-weight: 700; font-variant-numeric: tabular-nums; }
.plan-trial { margin-bottom: 6px; color: var(--ion-text-color); font-weight: 600; }
.plan-note { font-size: 0.82rem; line-height: 1.45; color: var(--ion-color-medium); margin: 0; }
</style>
