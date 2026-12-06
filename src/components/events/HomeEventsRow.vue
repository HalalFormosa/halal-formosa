<template>
  <ion-card v-if="events.length" class="events-row" data-testid="home-events-row">
    <ion-card-header>
      <div class="head">
        <ion-card-title>{{ $t('events.member.homeTitle') }}</ion-card-title>
        <ion-button fill="clear" size="small" color="carrot" @click="router.push('/events')">
          {{ $t('home.viewMore') }}
        </ion-button>
      </div>
    </ion-card-header>
    <ion-card-content>
      <div class="scroller">
        <EventCard v-for="e in events" :key="e.id" :event="e" class="item" />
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
import type { EventListItem } from '@/types/Events'

const router = useRouter()
const events = ref<EventListItem[]>([])

onMounted(async () => {
  try {
    // Hidden when there is nothing: a quiet week must not leave an empty card on Home.
    events.value = await EventsService.listEvents({ to: new Date(Date.now() + 7 * 86400000).toISOString(), limit: 8 })
  } catch (e) {
    console.warn('[events] home row', e)
  }
})
</script>

<style scoped>
.head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.scroller { display: flex; gap: 10px; overflow-x: auto; scroll-snap-type: x proximity; padding-bottom: 4px; }
.item { flex: 0 0 min(300px, 82%); scroll-snap-align: start; }
</style>
