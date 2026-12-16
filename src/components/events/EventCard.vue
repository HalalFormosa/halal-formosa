<template>
  <button type="button" class="event-card" :data-testid="`event-card-${event.id}`" @click="open">
    <span class="day">
      <b>{{ dayNum }}</b>
      <small>{{ monthName }}</small>
    </span>
    <span class="body">
      <strong class="title">{{ event.title }}</strong>
      <span class="when">{{ time }}</span>
      <span v-if="event.venue_text" class="where">{{ event.venue_text }}</span>
      <span class="host">{{ event.community.name }}</span>
      <span class="tags">
        <span class="chip">{{ $t(`events.audience.${event.audience}`) }}</span>
        <span class="chip">{{ $t(`events.food.${event.food}`) }}</span>
        <span v-if="event.sponsor" class="chip sponsor" data-testid="card-sponsor">{{ $t('events.sponsor.by', { name: event.sponsor.name }) }}</span>
        <span v-if="event.going" class="chip count">{{ $t('events.member.goingCount', { n: event.going }) }}</span>
      </span>
    </span>
    <!-- decorative here: the card already says the title, date and place -->
    <EventCover :path="event.cover_path" alt="" class="thumb" />
  </button>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import EventCover from '@/components/events/EventCover.vue'
import type { EventListItem } from '@/types/Events'

const props = defineProps<{ event: EventListItem }>()
const router = useRouter()
const { locale } = useI18n()

const start = computed(() => new Date(props.event.starts_at))
const dayNum = computed(() => start.value.getDate())
const monthName = computed(() => start.value.toLocaleDateString(locale.value, { month: 'short' }))
const time = computed(() => {
  const s = start.value
  const day = s.toLocaleDateString(locale.value, { weekday: 'short' })
  return `${day} · ${s.toLocaleTimeString(locale.value, { hour: '2-digit', minute: '2-digit' })}`
})

function open() {
  router.push(`/event/${props.event.id}`)
}
</script>

<style scoped>
.event-card {
  display: flex; gap: 12px; width: 100%; text-align: start; padding: 12px; border-radius: 16px; cursor: pointer;
  border: 1px solid rgba(127, 127, 127, 0.18); background: var(--ion-card-background, #fff); color: inherit; font: inherit;
}
.day {
  flex: 0 0 48px; height: 52px; border-radius: 12px; background: var(--ion-color-carrot); color: #000;
  display: flex; flex-direction: column; align-items: center; justify-content: center; line-height: 1.1;
}
.day b { font-size: 1.15rem; font-weight: 800; }
.day small { font-size: 0.66rem; font-weight: 700; text-transform: uppercase; }
.body { display: flex; flex: 1; flex-direction: column; gap: 2px; min-width: 0; }
.thumb { flex: 0 0 56px; width: 56px; height: 70px; object-fit: contain; border-radius: 8px; background: rgba(127, 127, 127, 0.12); }
.title { font-size: 0.95rem; font-weight: 800; overflow-wrap: anywhere; }
.when { font-size: 0.8rem; font-weight: 600; }
.where, .host { font-size: 0.78rem; color: var(--ion-color-medium); overflow-wrap: anywhere; }
.tags { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 4px; }
.chip { padding: 2px 9px; border-radius: 999px; background: rgba(var(--ion-color-carrot-rgb), 0.12); font-size: 0.7rem; font-weight: 600; }
.chip.sponsor { border: 1px dashed rgba(var(--ion-color-carrot-rgb), 0.6); background: transparent; }
.chip.count { background: transparent; border: 1px solid rgba(var(--ion-color-carrot-rgb), 0.5); }
</style>
