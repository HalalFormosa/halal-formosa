<template>
  <div class="nb">
    <span class="nb-title">{{ title }}</span>
    <ul v-if="data.enough">
      <li v-for="row in rows" :key="row.label">
        <span class="nb-name">{{ row.label }}</span>
        <span class="nb-track"><i :style="{ width: `${Math.round((row.count / max) * 100)}%` }"></i></span>
        <b>{{ row.count }}</b>
      </li>
    </ul>
    <p v-else>{{ t('offers.report.audienceNotEnough') }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { countryName } from '@/lib/countryName'
import type { NationalityGroups } from '@/services/OfferService'

const props = defineProps<{ title: string; data: NationalityGroups }>()
const { t, locale } = useI18n()

const rows = computed(() => [
  ...props.data.groups.map((g) => ({ label: countryName(g.code, locale.value), count: g.count })),
  ...(props.data.other ? [{ label: t('offers.report.audienceOther'), count: props.data.other }] : []),
  ...(props.data.not_stated ? [{ label: t('offers.report.audienceNotStated'), count: props.data.not_stated }] : []),
])
const max = computed(() => Math.max(1, ...rows.value.map((r) => r.count)))
</script>

<style scoped>
.nb { margin-top: 12px; }
.nb-title { font-size: 12px; font-weight: 600; }
.nb ul { list-style: none; margin: 6px 0 0; padding: 0; display: flex; flex-direction: column; gap: 4px; }
.nb li { display: grid; grid-template-columns: 96px 1fr 28px; align-items: center; gap: 8px; font-size: 12px; }
.nb-track { height: 6px; border-radius: 999px; background: rgba(128,128,128,0.2); overflow: hidden; }
.nb-track i { display: block; height: 100%; background: var(--ion-color-carrot, #ff7a00); }
.nb li b { text-align: right; }
.nb p { margin: 4px 0 0; font-size: 12px; opacity: 0.7; }
</style>
