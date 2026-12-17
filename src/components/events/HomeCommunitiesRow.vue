<template>
  <ion-card v-if="communities.length" class="communities-row" data-testid="home-communities-row">
    <ion-card-header>
      <div class="card-header-row">
        <ion-card-title>{{ $t('events.member.communitiesTitle') }}</ion-card-title>
        <ion-button fill="clear" size="small" color="carrot" data-testid="home-communities-more" @click="router.push('/communities/all')">
          {{ $t('home.viewMore') }}
        </ion-button>
      </div>
    </ion-card-header>
    <ion-card-content>
      <p class="intro">{{ $t('events.member.communitiesIntro') }}</p>
      <div class="scroller">
        <community-card v-for="c in communities" :key="c.id" :community="c" />
      </div>
    </ion-card-content>
  </ion-card>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { IonCard, IonCardHeader, IonCardTitle, IonCardContent, IonButton } from '@ionic/vue'
import CommunityCard from '@/components/events/CommunityCard.vue'
import { EventsService, orderCommunities } from '@/services/EventsService'
import type { PublicCommunity } from '@/types/Events'

const SHOWN = 10
const router = useRouter()
const communities = ref<PublicCommunity[]>([])

onMounted(async () => {
  try {
    // Hidden when there are none: no empty card on Home. A new order on every visit; Plus and Campus communities lead.
    communities.value = orderCommunities(await EventsService.listVerifiedCommunities()).slice(0, SHOWN)
  } catch (e) {
    console.warn('[communities] home row', e)
  }
})
</script>

<style scoped>
.intro { margin: 0 0 10px; font-size: 0.82rem; color: var(--ion-color-medium); }
.scroller { display: flex; gap: 10px; overflow-x: auto; scroll-snap-type: x proximity; padding-bottom: 4px; }
@media (max-width: 767px) {
  .scroller { scrollbar-width: none; }
  .scroller::-webkit-scrollbar { display: none; }
}
</style>
