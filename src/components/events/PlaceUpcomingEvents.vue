<template>
  <div v-if="events.length" class="upcoming" data-testid="place-upcoming-events">
    <h3 class="section-heading">{{ $t('events.member.upcomingHere') }}</h3>
    <EventCard v-for="e in events" :key="e.id" :event="e" compact />
  </div>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import EventCard from '@/components/events/EventCard.vue'
import { EventsService } from '@/services/EventsService'
import type { EventListItem } from '@/types/Events'

const props = defineProps<{ locationId: number | string | null | undefined }>()
const events = ref<EventListItem[]>([])

watch(() => props.locationId, async (id) => {
  events.value = []
  const n = Number(id)
  if (!id || !Number.isFinite(n)) return
  try {
    events.value = await EventsService.listEvents({ locationId: n, to: new Date(Date.now() + 30 * 86400000).toISOString(), limit: 5 })
  } catch (e) {
    console.warn('[events] place block', e)
  }
}, { immediate: true })
</script>

<style scoped>
.upcoming { display: flex; flex-direction: column; gap: 8px; margin: 14px 0; }
.section-heading { margin: 0 0 2px; }
</style>
