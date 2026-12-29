<template>
  <!-- Over the map, built like the place cards: a tap on the card shows the pin, only Details opens the event -->
  <div class="event-strip-card" :class="timing" :data-testid="`event-card-${event.id}`" @click="focus?.(event)">
    <div class="picture">
      <EventCover :path="event.cover_path" alt="" class="cover">
        <span class="cover blank" aria-hidden="true"><ion-icon :icon="calendarOutline" /></span>
      </EventCover>
      <span class="day"><b>{{ dayNum }}</b><small>{{ monthName }}</small></span>
      <span v-if="timing !== 'later'" class="badge" data-testid="card-timing">
        <i v-if="timing === 'live'" aria-hidden="true" />{{ $t(timing === 'live' ? 'events.member.liveBadge' : 'events.member.rangeToday') }}
      </span>
    </div>
    <div class="info">
      <h5 class="title">{{ event.title }}</h5>
      <p class="line">{{ time }}<template v-if="event.is_weekly"> · {{ $t('events.manage.weekly') }}</template></p>
      <p class="line muted">
        <span v-if="distanceKm !== undefined" data-testid="card-distance">{{ distanceKm.toFixed(2) }} {{ $t('ui.explore.km') }}<template v-if="venueName"> · </template></span>{{ venueName }}
      </p>
      <p v-if="event.sponsor" class="line sponsor" data-testid="card-sponsor">{{ $t('events.sponsor.by', { name: event.sponsor.name }) }}</p>
      <div class="actions">
        <ion-button fill="clear" size="small" color="carrot" class="icon-btn" data-testid="card-share" :aria-label="$t('search.details.share')" @click.stop="shareEvent(event, locale)">
          <ion-icon slot="icon-only" :icon="shareSocialOutline" />
        </ion-button>
        <ion-button v-if="mapsUrl" fill="clear" size="small" color="carrot" class="icon-btn" data-testid="card-directions" :aria-label="$t('events.member.openMaps')" @click.stop="openMaps">
          <ion-icon slot="icon-only" :icon="navigateOutline" />
        </ion-button>
        <ion-button fill="clear" size="small" color="carrot" class="detail-btn" data-testid="card-details" @click.stop="router.push(eventPath(event))">
          {{ $t('common.details') }}
        </ion-button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { IonButton, IonIcon } from '@ionic/vue'
import { calendarOutline, navigateOutline, shareSocialOutline } from 'ionicons/icons'
import EventCover from '@/components/events/EventCover.vue'
import { eventTiming } from '@/composables/useExploreEvents'
import { eventPath } from '@/utils/eventLink'
import { venueMapsUrl } from '@/utils/mapsLink'
import { shareEvent } from '@/utils/shareEvent'
import type { EventListItem } from '@/types/Events'

const props = defineProps<{ event: EventListItem; distanceKm?: number; focus?: (e: EventListItem) => unknown }>()
const router = useRouter()
const { locale } = useI18n()

const timing = computed(() => eventTiming(props.event))
const start = computed(() => new Date(props.event.starts_at))
const dayNum = computed(() => start.value.getDate())
const monthName = computed(() => start.value.toLocaleDateString(locale.value, { month: 'short' }))
const time = computed(() => `${start.value.toLocaleDateString(locale.value, { weekday: 'short' })} · ${start.value.toLocaleTimeString(locale.value, { hour: '2-digit', minute: '2-digit' })}`)
const venueName = computed(() => props.event.venue_text?.split(',')[0])
const mapsUrl = computed(() => venueMapsUrl(props.event))

function openMaps() {
  window.open(mapsUrl.value, '_blank')
}
</script>

<style scoped>
.event-strip-card {
  /* the same size and surface as a place card (.modern-location-card in ExploreView) */
  display: flex; width: 100%; box-sizing: border-box; height: calc(var(--explore-card-height, 160px) + 2px); /* + its border, which a place card adds outside */ overflow: hidden; border-radius: var(--radius-lg, 20px); cursor: pointer;
  background: rgba(var(--card-bg-rgb), 0.88); backdrop-filter: blur(20px) saturate(180%); border: 1px solid var(--card-border); box-shadow: var(--card-shadow-hover); color: var(--ion-text-color, #000);
}
.event-strip-card.today, .event-strip-card.live { border-color: var(--ion-color-carrot); }
.picture { position: relative; flex: 0 0 100px; }
.picture .cover { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
.picture .blank { display: flex; align-items: center; justify-content: center; font-size: 34px; color: var(--ion-color-carrot); background: rgba(var(--ion-color-carrot-rgb), 0.14); }
.day, .badge { position: absolute; left: 8px; border-radius: 10px; font-weight: 800; }
.day { top: 8px; display: flex; flex-direction: column; align-items: center; min-width: 38px; padding: 4px 6px; background: var(--ion-color-carrot); color: #000; line-height: 1.1; }
.day b { font-size: 1.05rem; }
.day small { font-size: 0.62rem; text-transform: uppercase; }
.badge { bottom: 8px; display: flex; align-items: center; gap: 4px; padding: 3px 8px; background: #000; color: #fff; font-size: 0.66rem; text-transform: uppercase; }
.badge i { width: 6px; height: 6px; border-radius: 50%; background: var(--ion-color-carrot); }
.info { flex: 1; min-width: 0; display: flex; flex-direction: column; padding: 10px 10px 6px 12px; text-align: start; }
.title { margin: 0 0 3px; font-size: 0.98rem; font-weight: 800; line-height: 1.25; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.line { margin: 1px 0; font-size: 0.74rem; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.muted, .sponsor { color: var(--ion-color-medium); }
.actions { margin-top: auto; display: flex; align-items: center; justify-content: flex-end; gap: 4px; }
.icon-btn { --padding-start: 6px; --padding-end: 6px; --border-radius: 50%; width: 32px; height: 32px; margin: 0; }
.icon-btn ion-icon { font-size: 18px; }
.detail-btn { --padding-start: 12px; --padding-end: 12px; height: 32px; margin: 0; font-size: 0.8rem; font-weight: 700; }
</style>
