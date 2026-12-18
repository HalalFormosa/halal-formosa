<template>
  <!-- Free plan this month: pre-orders, items and sales used, each with a bar. -->
  <div v-if="n" class="plan-card">
    <strong class="plan-title">{{ $t('marketplace.plan.title') }}</strong>
    <div v-for="m in meters" :key="m.key" class="meter">
      <div class="meter-row">
        <span>{{ $t('marketplace.plan.' + m.key) }}</span>
        <span class="meter-value">{{ $t(m.key === 'sales' ? 'marketplace.plan.usedMoney' : 'marketplace.plan.used', { used: m.used.toLocaleString(), max: m.max.toLocaleString() }) }}</span>
      </div>
      <ion-progress-bar :value="Math.min(1, m.used / m.max)" :color="m.used >= m.max && m.key !== 'drops' ? 'danger' : 'carrot'" />
    </div>
    <p class="plan-note">{{ usage?.full ? $t('marketplace.plan.full') : $t('marketplace.plan.hint', { open: n.max_open_drops }) }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { IonProgressBar } from '@ionic/vue'
import type { StorePlanUsage } from '@/services/MarketplaceService'

const props = defineProps<{ usage: StorePlanUsage | null }>()
const n = computed(() => props.usage?.numbers)
const meters = computed(() => n.value ? [
  { key: 'drops', used: n.value.drops, max: n.value.max_drops },
  { key: 'items', used: n.value.items, max: n.value.max_items },
  { key: 'sales', used: Number(n.value.sales), max: n.value.max_sales },
] : [])
</script>

<style scoped>
.plan-card { background: var(--card-bg, var(--ion-card-background, #fff)); border: 1px solid var(--card-border, transparent); box-shadow: var(--card-shadow); border-radius: 14px; padding: 12px 14px; color: var(--ion-text-color); }
.plan-title { display: block; font-size: 0.95rem; margin-bottom: 8px; }
.meter { margin-bottom: 10px; }
.meter-row { display: flex; justify-content: space-between; gap: 8px; font-size: 0.85rem; margin-bottom: 4px; }
.meter-value { font-weight: 700; font-variant-numeric: tabular-nums; }
.plan-note { font-size: 0.82rem; line-height: 1.45; color: var(--ion-color-medium); margin: 0; }
</style>
