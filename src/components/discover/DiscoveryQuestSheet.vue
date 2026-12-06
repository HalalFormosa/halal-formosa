<template>
  <ion-modal :is-open="isOpen" :initial-breakpoint="0.6" :breakpoints="[0, 0.6, 0.9]" @didDismiss="emit('dismiss')">
    <div class="sheet">
      <h2>{{ guest ? t('discover.quest.eyebrow') : t('discover.quest.title', { n: progress.countToday }) }}</h2>
      <p v-if="guest" class="guest">{{ t('discover.quest.guest') }}</p>
      <template v-else>
        <p class="intro">{{ t('discover.quest.how') }}</p>
        <ul class="steps">
          <li v-for="m in steps" :key="m.at" :class="{ done: progress.milestonesHit.includes(m.at) }">
            <span class="at">{{ t('discover.quest.step', { n: m.at }) }}</span>
            <span class="xp">+{{ m.xp }} XP</span>
          </li>
        </ul>
        <p class="cap">{{ t('discover.quest.limit') }}</p>
      </template>
    </div>
  </ion-modal>
</template>

<script setup lang="ts">
import { IonModal } from '@ionic/vue'
import { useI18n } from 'vue-i18n'
import { useDiscoveryQuest } from '@/composables/useDiscoveryQuest'

defineProps<{ isOpen: boolean; guest?: boolean }>()
const emit = defineEmits<{ (e: 'dismiss'): void }>()
const { t } = useI18n()
const { progress } = useDiscoveryQuest()
const steps = [{ at: 3, xp: 5 }, { at: 6, xp: 5 }, { at: 10, xp: 10 }]
</script>

<style scoped>
.sheet { padding: 24px 20px 32px; }
h2 { margin: 0 0 8px; font-size: 20px; font-weight: 800; }
.intro, .cap, .guest { font-size: 14px; color: var(--ion-color-medium); line-height: 1.45; }
.steps { list-style: none; margin: 16px 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
.steps li { display: flex; justify-content: space-between; padding: 12px 14px; border-radius: 16px; background: var(--ion-background-color); font-weight: 600; }
.steps li.done { background: rgba(230, 126, 34, 0.14); }
.xp { font-weight: 800; }
</style>
