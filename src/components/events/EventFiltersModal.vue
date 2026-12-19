<template>
  <ion-modal :is-open="isOpen" :initial-breakpoint="0.75" :breakpoints="[0, 0.75, 1]" @didDismiss="$emit('dismiss')">
    <ion-content class="ion-padding">
      <div class="head">
        <h2>{{ $t('events.member.filtersTitle') }}</h2>
        <ion-button fill="clear" size="small" color="carrot" data-testid="event-filters-reset" @click="$emit('reset')">{{ $t('events.member.filtersReset') }}</ion-button>
      </div>
      <template v-for="g in groups" :key="g.key">
        <p class="label">{{ $t(g.label) }}</p>
        <div class="chips">
          <button
            v-for="v in g.values" :key="v" type="button" :data-testid="`event-filter-${g.key}-${v}`"
            :aria-pressed="has(g.key, v)" :class="{ active: has(g.key, v) }" @click="toggle(g.key, v)"
          >{{ $t(`events.${g.key}.${v}`) }}</button>
        </div>
      </template>
      <ion-button expand="block" color="carrot" class="done" @click="$emit('dismiss')">{{ $t('events.member.filtersShow', { n: count }) }}</ion-button>
    </ion-content>
  </ion-modal>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { IonModal, IonContent, IonButton } from '@ionic/vue'
import type { EventFilters } from '@/composables/useExploreEvents'
import { EVENT_AUDIENCES, EVENT_FOODS, EVENT_LANGUAGES, type EventCategory } from '@/types/Events'

const props = defineProps<{ isOpen: boolean; filters: EventFilters; count: number; categories: EventCategory[] }>()
const emit = defineEmits<{ dismiss: []; reset: []; change: [EventFilters] }>()

const groups = computed(() => [
  // only kinds that are coming up, so no choice leads to an empty list
  ...(props.categories.length > 1 ? [{ key: 'category', label: 'events.member.filterCategory', values: props.categories }] as const : []),
  { key: 'audience', label: 'events.member.filterAudience', values: EVENT_AUDIENCES },
  { key: 'food', label: 'events.member.filterFood', values: EVENT_FOODS },
  { key: 'language', label: 'events.member.filterLanguage', values: EVENT_LANGUAGES },
] as const)

const has = (key: keyof EventFilters, v: string) => (props.filters[key] as string[]).includes(v)
function toggle(key: keyof EventFilters, v: string) {
  const list = props.filters[key] as string[]
  emit('change', { ...props.filters, [key]: list.includes(v) ? list.filter((x) => x !== v) : [...list, v] })
}
</script>

<style scoped>
.head { display: flex; align-items: center; justify-content: space-between; }
h2 { margin: 0; font-size: 1.15rem; font-weight: 800; }
.label { margin: 16px 0 8px; font-size: 0.72rem; font-weight: 800; text-transform: uppercase; letter-spacing: 0.05em; color: var(--ion-color-medium); }
.chips { display: flex; flex-wrap: wrap; gap: 8px; }
.chips button {
  height: 32px; padding: 4px 16px; border-radius: 999px; border: 1px solid var(--card-border); background: var(--card-bg);
  color: var(--ion-color-medium); font: inherit; font-size: 13px; font-weight: 600; cursor: pointer;
}
.chips button.active { background: var(--ion-color-carrot); border-color: transparent; color: #000; }
.done { margin-top: 24px; }
</style>
