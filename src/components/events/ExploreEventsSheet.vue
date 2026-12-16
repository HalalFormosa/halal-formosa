<template>
  <div class="events-sheet" :class="{ full }" data-testid="explore-events-sheet" role="region" :aria-label="$t('events.member.homeTitle')">
    <div class="scroll">
      <div v-if="loading" class="msg"><ion-spinner name="crescent" color="carrot" /></div>
      <p v-else-if="failed" class="msg" data-testid="events-sheet-failed">{{ $t('common.error') }}</p>
      <div v-else-if="!groups.length" class="msg" data-testid="events-sheet-empty">
        <p>{{ filtered ? $t('events.member.emptyRange') : $t('events.member.empty') }}</p>
        <ion-button v-if="filtered" fill="clear" size="small" color="carrot" data-testid="events-sheet-all" @click="$emit('all')">{{ $t('events.member.seeAll') }}</ion-button>
      </div>
      <section v-for="g in groups" :key="g.key">
        <!-- over the map: slim cards, whose date tile already says the day. List view has room for everything -->
        <p v-if="full" class="day">{{ g.label }}</p>
        <EventCard v-for="e in g.items" :key="e.id" :event="e" :compact="!full" />
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { IonSpinner, IonButton } from '@ionic/vue'
import EventCard from '@/components/events/EventCard.vue'
import type { EventListItem } from '@/types/Events'

const props = defineProps<{ events: EventListItem[]; loading: boolean; failed: boolean; filtered: boolean; full?: boolean }>()
defineEmits<{ all: [] }>()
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
  position: absolute; left: 8px; right: 8px; bottom: calc(76px + env(safe-area-inset-bottom)); z-index: 950; max-height: 32%;
  display: flex; flex-direction: column; border-radius: 18px; background: var(--ion-background-color, #fff); color: var(--ion-text-color, #000);
  box-shadow: 0 6px 24px rgba(0, 0, 0, 0.3);
}
/* List view: the whole page under the header (the page passes the header's height as padding) */
.events-sheet.full { top: 0; bottom: 0; left: 0; right: 0; max-height: none; border-radius: 0; box-shadow: none; z-index: 9; }
.full .scroll { padding: 8px 12px; gap: 8px; padding-bottom: calc(100px + env(safe-area-inset-bottom)); }
.scroll { overflow-y: auto; padding: 8px; display: flex; flex-direction: column; gap: 6px; }
.scroll section { display: flex; flex-direction: column; gap: 6px; flex: none; }
@media (max-width: 767px) {
  .scroll { scrollbar-width: none; }
  .scroll::-webkit-scrollbar { display: none; }
}
.msg { margin: 10px 0; text-align: center; color: var(--ion-color-medium); }
.day { margin: 6px 0 6px; font-size: 0.72rem; font-weight: 800; text-transform: uppercase; letter-spacing: 0.05em; color: var(--ion-color-carrot); }
</style>
