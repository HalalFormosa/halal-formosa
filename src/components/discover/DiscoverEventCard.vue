<template>
  <article class="event-slide" data-testid="discover-event">
    <EventCover :path="event.cover_path" alt="" class="cover">
      <div class="cover blank" aria-hidden="true"><ion-icon :icon="calendarOutline" /></div>
    </EventCover>
    <div class="info">
      <span class="eyebrow">{{ $t(label) }}</span>
      <h3>{{ event.title }}</h3>
      <p class="when">{{ when }}</p>
      <p v-if="event.venue_text">{{ event.venue_text }}</p>
      <p class="host">{{ event.community.name }}</p>
      <p v-if="event.sponsor" class="host">{{ $t('events.sponsor.by', { name: event.sponsor.name }) }}</p>
      <button type="button" class="open" data-testid="discover-event-open" @click="open">{{ $t('common.details') }}</button>
    </div>
  </article>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { IonIcon } from '@ionic/vue'
import { calendarOutline } from 'ionicons/icons'
import EventCover from '@/components/events/EventCover.vue'
import { eventTiming } from '@/composables/useExploreEvents'
import { ActivityLogService } from '@/services/ActivityLogService'
import { eventPath } from '@/utils/eventLink'
import type { EventListItem } from '@/types/Events'

const props = defineProps<{ event: EventListItem }>()
const router = useRouter()
const { locale } = useI18n()

const label = computed(() => ({ live: 'events.member.liveBadge', today: 'events.member.rangeToday', later: 'events.community.upcoming' })[eventTiming(props.event)])
const when = computed(() => new Date(props.event.starts_at).toLocaleString(locale.value, { weekday: 'long', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }))

function open() {
  ActivityLogService.log('discover_event_open', { event_id: props.event.id })
  router.push(eventPath(props.event))
}
</script>

<style scoped>
.event-slide { position: relative; width: 100%; height: 100%; border-radius: 22px; overflow: hidden; background: #111; color: #fff; }
.cover { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
.blank { display: flex; align-items: center; justify-content: center; font-size: 96px; color: var(--ion-color-carrot); }
.info {
  position: absolute; inset: auto 0 0 0; padding: 60px 14px 16px; display: flex; flex-direction: column; align-items: flex-start; gap: 6px;
  background: linear-gradient(to top, rgba(0, 0, 0, 0.9), rgba(0, 0, 0, 0.6) 65%, transparent);
}
.eyebrow { padding: 3px 10px; border-radius: 999px; background: var(--ion-color-carrot); color: #000; font-size: 0.72rem; font-weight: 800; }
h3 { margin: 0; font-size: 1.3rem; font-weight: 850; line-height: 1.25; }
p { margin: 0; font-size: 13px; line-height: 1.35; }
.when { font-weight: 700; }
.host { color: rgba(255, 255, 255, 0.75); }
.open { margin-top: 4px; padding: 9px 22px; border: 0; border-radius: 999px; background: var(--ion-color-carrot); color: #000; font: inherit; font-size: 0.82rem; font-weight: 700; cursor: pointer; }
</style>
