<template>
  <button type="button" class="quest-chip" :class="{ compact }" :aria-label="t('discover.quest.openRules')" @click="emit('open-sheet')">
    <svg class="ring" viewBox="0 0 36 36" aria-hidden="true">
      <circle cx="18" cy="18" r="15" class="ring-bg" />
      <circle cx="18" cy="18" r="15" class="ring-fg" :stroke-dasharray="`${pct * 94.2} 94.2`" />
    </svg>
    <span class="text">
      <span v-if="!compact" class="eyebrow">{{ t('discover.quest.eyebrow') }}</span>
      <span class="line">{{ line }}</span>
    </span>
    <span v-if="lastAward" class="award">+{{ lastAward.xp }} XP</span>
  </button>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useDiscoveryQuest } from '@/composables/useDiscoveryQuest'
import { DISCOVERY_MILESTONES } from '@/services/DiscoverService'

defineProps<{ compact?: boolean }>()
const emit = defineEmits<{ (e: 'open-sheet'): void }>()
const { t } = useI18n()
const { progress, lastAward } = useDiscoveryQuest()

const XP: Record<number, number> = { 3: 5, 6: 5, 10: 10 }
const count = computed(() => Math.min(progress.value.countToday, 10))
const pct = computed(() => count.value / 10)
const next = computed(() => DISCOVERY_MILESTONES.find((m) => m > progress.value.countToday) ?? null)
const line = computed(() =>
  next.value === null
    ? t('discover.quest.allDone')
    : t('discover.quest.more', { n: next.value - progress.value.countToday, xp: XP[next.value] }),
)
</script>

<style scoped>
.quest-chip { position: relative; display: flex; align-items: center; gap: 12px; width: 100%; padding: 10px 14px; border-radius: 22px; background: var(--ion-card-background, #fff); border: 1px solid rgba(0, 0, 0, 0.07); color: inherit; text-align: left; font: inherit; cursor: pointer; }
.quest-chip.compact { padding: 6px 12px; border-radius: 999px; }
.ring { width: 36px; height: 36px; transform: rotate(-90deg); flex-shrink: 0; }
.ring-bg { fill: none; stroke: rgba(0, 0, 0, 0.08); stroke-width: 4; }
.ring-fg { fill: none; stroke: var(--ion-color-carrot); stroke-width: 4; stroke-linecap: round; transition: stroke-dasharray 400ms ease; }
.text { display: flex; flex-direction: column; min-width: 0; }
.eyebrow { font-size: 11px; font-weight: 800; letter-spacing: 0.06em; color: var(--ion-color-carrot-shade, #c96718); }
.line { font-size: 14px; font-weight: 600; }
.award { position: absolute; right: 12px; top: 50%; transform: translateY(-50%); background: var(--ion-color-carrot); color: #000; font-size: 12px; font-weight: 800; padding: 4px 10px; border-radius: 999px; }
@media (prefers-reduced-motion: reduce) { .ring-fg { transition: none; } }
</style>
