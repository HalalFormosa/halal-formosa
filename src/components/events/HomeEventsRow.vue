<template>
  <ion-card v-if="events.length" class="events-row" data-testid="home-events-row">
    <ion-card-header>
      <div class="card-header-row">
        <ion-card-title>{{ $t('events.member.homeTitle') }}</ion-card-title>
        <ion-button fill="clear" size="small" color="carrot" @click="router.push('/explore?events=1')">
          {{ $t('home.viewMore') }}
        </ion-button>
      </div>
    </ion-card-header>
    <ion-card-content>
      <div class="scroller">
        <EventCard v-for="e in events" :key="e.id" :event="e" compact class="item" />
        <button v-if="sponsor" type="button" class="item sponsor-card" data-testid="home-sponsor" @click="openSponsor">
          <span class="label">{{ $t('events.sponsor.label') }}</span>
          <img v-if="sponsor.logo_url" :src="sponsor.logo_url" alt="" />
          <strong>{{ sponsor.name }}</strong>
        </button>
      </div>
    </ion-card-content>
  </ion-card>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { IonCard, IonCardHeader, IonCardTitle, IonCardContent, IonButton } from '@ionic/vue'
import EventCard from '@/components/events/EventCard.vue'
import { EventsService } from '@/services/EventsService'
import type { EventListItem, HomeSponsor } from '@/types/Events'

const router = useRouter()
const events = ref<EventListItem[]>([])
const sponsor = ref<HomeSponsor | null>(null)

function openSponsor() {
  const s = sponsor.value
  if (!s) return
  if (s.location_id) router.push(`/place/${s.location_id}`)
  else if (s.link_url) window.open(s.link_url, '_blank', 'noopener')
}

onMounted(async () => {
  try {
    // Hidden when there is nothing: a quiet week must not leave an empty card on Home.
    events.value = await EventsService.listEvents({ to: new Date(Date.now() + 7 * 86400000).toISOString(), limit: 8 })
    // one sponsored card per week, only next to real events and always labelled
    if (events.value.length) sponsor.value = await EventsService.homeSponsor().catch(() => null)
  } catch (e) {
    console.warn('[events] home row', e)
  }
})
</script>

<style scoped>
.scroller { display: flex; gap: 10px; overflow-x: auto; scroll-snap-type: x proximity; padding-bottom: 4px; }
@media (max-width: 767px) {
  .scroller { scrollbar-width: none; }
  .scroller::-webkit-scrollbar { display: none; }
}
.sponsor-card { display: flex; flex-direction: column; align-items: flex-start; justify-content: center; gap: 6px; padding: 12px; border-radius: 16px; border: 1px dashed rgba(var(--ion-color-carrot-rgb), 0.6); background: transparent; color: inherit; font: inherit; text-align: start; cursor: pointer; }
.sponsor-card .label { font-size: 0.68rem; font-weight: 800; text-transform: uppercase; letter-spacing: 0.05em; color: var(--ion-color-carrot); }
.sponsor-card img { width: 44px; height: 44px; border-radius: 10px; object-fit: cover; }
.item { flex: 0 0 min(300px, 82%); scroll-snap-align: start; }
.item:only-child { flex-basis: 100%; }
</style>
