<template>
  <ion-modal :is-open="isOpen" :initial-breakpoint="0.75" :breakpoints="[0, 0.75, 0.95]" @didDismiss="emit('dismiss')">
    <section class="sheet" :aria-label="t('discover.quest.eyebrow')">
      <div class="head">
        <span class="eyebrow">{{ t('discover.quest.eyebrow') }}</span>
        <h2 v-if="!guest">{{ t('discover.quest.title', { n: progress.countToday }) }}</h2>
        <p class="how">{{ t('discover.quest.how') }}</p>
      </div>

      <ol v-if="!guest" class="steps">
        <li v-for="m in steps" :key="m.at" :class="{ done: hit(m.at) }">
          <span class="mark" aria-hidden="true">
            <ion-icon v-if="hit(m.at)" :icon="checkmark" />
            <template v-else>{{ m.at }}</template>
          </span>
          <span class="at">{{ t('discover.quest.step', { n: m.at }) }}</span>
          <span class="xp">{{ t('discover.quest.xpChip', { xp: m.xp }) }}</span>
        </li>
      </ol>

      <div class="notes">
        <span>{{ t('discover.quest.limit') }}</span>
        <span :class="{ guest }">{{ t('discover.quest.guest') }}</span>
      </div>

      <button type="button" class="keep" @click="emit('dismiss')">{{ t('discover.quest.keepGoing') }}</button>
    </section>
  </ion-modal>
</template>

<script setup lang="ts">
import { IonModal, IonIcon } from '@ionic/vue'
import { checkmark } from 'ionicons/icons'
import { useI18n } from 'vue-i18n'
import { useDiscoveryQuest } from '@/composables/useDiscoveryQuest'

defineProps<{ isOpen: boolean; guest?: boolean }>()
const emit = defineEmits<{ (e: 'dismiss'): void }>()
const { t } = useI18n()
const { progress } = useDiscoveryQuest()
const steps = [{ at: 3, xp: 5 }, { at: 6, xp: 5 }, { at: 10, xp: 10 }]
const hit = (m: number) => progress.value.milestonesHit.includes(m)
</script>

<style scoped>
.sheet { padding: 20px 20px 28px; display: flex; flex-direction: column; gap: 16px; }
.head { display: flex; flex-direction: column; gap: 4px; }
.eyebrow { font-size: 11px; font-weight: 800; letter-spacing: 0.06em; color: var(--ion-color-carrot-shade, #c96718); }
h2 { margin: 0; font-size: 20px; font-weight: 800; }
.how { margin: 0; font-size: 14px; color: var(--ion-color-medium); line-height: 1.45; }
.steps { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 10px; }
.steps li { display: flex; align-items: center; gap: 12px; padding: 12px 14px; border-radius: 16px; border: 1px solid rgba(0, 0, 0, 0.08); }
.steps li.done { border-color: transparent; background: rgba(230, 126, 34, 0.1); }
.mark { width: 32px; height: 32px; border-radius: 50%; border: 2px solid var(--ion-color-carrot); box-sizing: border-box; display: flex; align-items: center; justify-content: center; font-size: 12px; font-weight: 800; flex-shrink: 0; }
.done .mark { border: 0; background: var(--ion-color-carrot); color: #000; font-size: 18px; }
.at { flex-grow: 1; font-size: 15px; font-weight: 600; }
.xp { font-size: 14px; font-weight: 800; }
.notes { display: flex; flex-direction: column; gap: 6px; font-size: 13px; color: var(--ion-color-medium); line-height: 1.4; }
.notes .guest { color: var(--ion-text-color); font-weight: 600; }
.keep { height: 52px; border-radius: 999px; border: 0; background: var(--ion-color-carrot); color: #000; font: inherit; font-size: 16px; font-weight: 700; cursor: pointer; }
</style>
