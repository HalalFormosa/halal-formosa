<template>
  <div class="events-sheet" data-testid="explore-events-sheet" role="region" :aria-label="$t('events.member.homeTitle')">
    <div class="bar">
      <strong>{{ $t('events.member.listTitle') }}</strong>
      <button type="button" class="close" :aria-label="$t('common.close')" data-testid="events-sheet-close" @click="$emit('close')">✕</button>
    </div>
    <div class="scroll">
      <div v-if="loading" class="msg"><ion-spinner name="crescent" color="carrot" /></div>
      <p v-else-if="failed" class="msg" data-testid="events-sheet-failed">{{ $t('common.error') }}</p>
      <p v-else-if="!groups.length" class="msg" data-testid="events-sheet-empty">{{ $t('events.member.empty') }}</p>
      <section v-for="g in groups" :key="g.key">
        <p class="day">{{ g.label }}</p>
        <EventCard v-for="e in g.items" :key="e.id" :event="e" />
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { IonSpinner } from '@ionic/vue'
import EventCard from '@/components/events/EventCard.vue'
import type { EventListItem } from '@/types/Events'

const props = defineProps<{ events: EventListItem[]; loading: boolean; failed: boolean }>()
defineEmits<{ close: [] }>()
const { locale } = useI18n()

const groups = computed(() => {
  const map = new Map<string, { key: string; label: string; items: EventListItem[] }>()
  for (const e of props.events) {
    const d = new Date(e.starts_at)
    const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
    if (!map.has(key)) map.set(key, { key, label: d.toLocaleDateString(locale.value, { weekday: 'long', month: 'long', day: 'numeric' }), items: [] })
    map.get(key)!.items.push(e)
  }
  return [...map.values()]
})
</script>

<style scoped>
.events-sheet {
  position: absolute; left: 8px; right: 8px; bottom: calc(76px + env(safe-area-inset-bottom)); z-index: 950; max-height: 40%;
  display: flex; flex-direction: column; border-radius: 18px; background: var(--ion-background-color, #fff); color: var(--ion-text-color, #000);
  box-shadow: 0 6px 24px rgba(0, 0, 0, 0.3);
}
.bar { display: flex; align-items: center; justify-content: space-between; padding: 10px 14px 4px; }
.close { background: none; border: 0; color: inherit; font-size: 1rem; padding: 6px; cursor: pointer; }
.scroll { overflow-y: auto; padding: 0 12px 12px; display: flex; flex-direction: column; gap: 8px; }
.msg { margin: 10px 0; text-align: center; color: var(--ion-color-medium); }
.day { margin: 6px 0 6px; font-size: 0.72rem; font-weight: 800; text-transform: uppercase; letter-spacing: 0.05em; color: var(--ion-color-carrot); }
</style>
