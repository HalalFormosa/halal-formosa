<template>
  <div class="quest-anchor">
    <!-- 10/10, full size: the day's completion card (storyboard "Done"). -->
    <button v-if="allDone && !compact" type="button" class="quest-done" @click="emit('open-sheet')">
      <span class="confetti" aria-hidden="true"><i v-for="n in 6" :key="n" :class="'c' + n"></i></span>
      <span class="done-ring" aria-hidden="true"><span>10</span></span>
      <span class="done-title">{{ t('discover.quest.complete', { n: progress.countToday }) }}</span>
      <span class="done-body">{{ t('discover.quest.completeBody', { xp: DAILY_XP }) }}</span>
    </button>

    <!-- Scrolled: a small pill with the ring and n/10. Once the day's 10 are done it goes away: nothing left to track. -->
    <button v-else-if="compact && !allDone" type="button" class="quest-pill" :aria-label="t('discover.quest.eyebrow') + ' ' + count + '/10'" @click="emit('open-sheet')">
      <span class="ring sm" :class="{ full: allDone }" :style="ringStyle" aria-hidden="true">
        <ion-icon v-if="allDone" :icon="checkmark" />
        <span v-else class="hole"></span>
      </span>
      <span class="pill-count">{{ count }}/10</span>
    </button>

    <!-- Top of the feed: ring with n/10, next milestone, and one dot per milestone. -->
    <button v-else-if="!compact" type="button" class="quest-chip" @click="emit('open-sheet')">
      <span class="ring" :style="ringStyle" aria-hidden="true"><span class="hole">{{ count }}/10</span></span>
      <span class="text">
        <span class="eyebrow">{{ t('discover.quest.eyebrow') }}</span>
        <span class="line">{{ line }}</span>
      </span>
      <span class="dots" aria-hidden="true">
        <span v-for="m in DISCOVERY_MILESTONES" :key="m" class="dot" :class="{ hit: progress.milestonesHit.includes(m) }"></span>
      </span>
    </button>

    <span v-if="lastAward" class="award" role="status">{{ t('discover.quest.xpChip', { xp: lastAward.xp }) }}</span>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { IonIcon } from '@ionic/vue'
import { checkmark } from 'ionicons/icons'
import { useI18n } from 'vue-i18n'
import { useDiscoveryQuest } from '@/composables/useDiscoveryQuest'
import { DISCOVERY_MILESTONES } from '@/services/DiscoverService'

defineProps<{ compact?: boolean }>()
const emit = defineEmits<{ (e: 'open-sheet'): void }>()
const { t } = useI18n()
const { progress, lastAward } = useDiscoveryQuest()

const XP: Record<number, number> = { 3: 5, 6: 5, 10: 10 }
const DAILY_XP = 20
const count = computed(() => Math.min(progress.value.countToday, 10))
const allDone = computed(() => count.value >= 10)
const ringStyle = computed(() => ({ '--pct': `${(count.value / 10) * 100}%` }))
const next = computed(() => DISCOVERY_MILESTONES.find((m) => m > progress.value.countToday) ?? null)
const line = computed(() =>
  next.value === null
    ? t('discover.quest.done')
    : t('discover.quest.moreFor', { n: next.value - progress.value.countToday, xp: XP[next.value] }),
)
</script>

<style scoped>
.quest-anchor { position: relative; }
button { font: inherit; color: inherit; cursor: pointer; }

.quest-chip { display: flex; align-items: center; gap: 12px; width: 100%; padding: 12px 14px; border-radius: 16px; background: var(--ion-card-background, #fff); border: 1px solid rgba(0, 0, 0, 0.07); text-align: left; }
.ring { width: 44px; height: 44px; border-radius: 50%; flex-shrink: 0; display: flex; align-items: center; justify-content: center; background: conic-gradient(var(--ion-color-carrot) 0 var(--pct), #f1e3d5 var(--pct) 100%); }
.ring .hole { width: 34px; height: 34px; border-radius: 50%; background: var(--ion-card-background, #fff); display: flex; align-items: center; justify-content: center; font-size: 12px; font-weight: 800; }
.text { flex-grow: 1; display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.eyebrow { font-size: 11px; font-weight: 800; letter-spacing: 0.06em; color: var(--ion-color-carrot-shade, #c96718); }
.line { font-size: 14px; font-weight: 600; }
.dots { display: flex; gap: 6px; align-items: center; }
.dot { width: 10px; height: 10px; border-radius: 50%; border: 2px solid var(--ion-color-carrot); box-sizing: border-box; }
.dot.hit { background: var(--ion-color-carrot); }

.quest-pill { display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px 4px 4px; border-radius: 999px; background: var(--ion-card-background, #fff); border: 1px solid rgba(0, 0, 0, 0.07); }
.ring.sm { width: 26px; height: 26px; }
.ring.sm .hole { width: 19px; height: 19px; }
.ring.sm.full { background: var(--ion-color-carrot); color: #000; font-size: 14px; }
.pill-count { font-size: 13px; font-weight: 700; }

.quest-done { position: relative; overflow: hidden; width: 100%; padding: 26px 20px 20px; border-radius: 22px; background: var(--ion-card-background, #fff); border: 1px solid rgba(0, 0, 0, 0.07); display: flex; flex-direction: column; align-items: center; gap: 10px; text-align: center; }
.done-ring { position: relative; width: 84px; height: 84px; border-radius: 50%; background: var(--ion-color-carrot); display: flex; align-items: center; justify-content: center; }
.done-ring span { width: 68px; height: 68px; border-radius: 50%; background: var(--ion-card-background, #fff); display: flex; align-items: center; justify-content: center; font-size: 20px; font-weight: 800; }
.done-title { position: relative; font-size: 20px; font-weight: 800; }
.done-body { position: relative; font-size: 14px; color: var(--ion-color-medium); }
.confetti i { position: absolute; border-radius: 2px; }
.confetti .c1 { left: 30px; top: 18px; width: 8px; height: 14px; background: var(--ion-color-carrot); transform: rotate(25deg); }
.confetti .c2 { left: 80px; top: 52px; width: 7px; height: 7px; border-radius: 50%; background: #ea9550; }
.confetti .c3 { right: 40px; top: 24px; width: 8px; height: 14px; background: #c96718; transform: rotate(-30deg); }
.confetti .c4 { right: 86px; top: 64px; width: 6px; height: 12px; background: #3a3a3f; transform: rotate(60deg); }
.confetti .c5 { left: 52px; top: 110px; width: 6px; height: 6px; border-radius: 50%; background: var(--ion-color-carrot); }
.confetti .c6 { right: 30px; top: 120px; width: 7px; height: 13px; background: #ea9550; transform: rotate(15deg); }

/* "+5 XP" floats just under the chip for a moment. */
.award { position: absolute; right: 0; top: calc(100% + 6px); z-index: 6; background: var(--ion-color-carrot); color: #000; font-size: 13px; font-weight: 800; padding: 6px 12px; border-radius: 999px; box-shadow: 0 6px 16px rgba(230, 126, 34, 0.35); animation: award-in 200ms ease-out; }
@keyframes award-in { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: none; } }
@media (prefers-reduced-motion: reduce) { .award { animation: none; } }
</style>
