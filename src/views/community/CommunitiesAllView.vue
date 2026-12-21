<template>
  <ion-page>
    <ion-header class="ion-no-border">
      <app-header :title="$t('events.member.communitiesTitle')" show-back back-route="/home" icon="none" />
    </ion-header>
    <ion-content class="ion-padding">
      <div v-if="loading" class="center"><ion-spinner name="crescent" color="carrot" /></div>
      <div v-else class="wrap" data-testid="communities-all">
        <p class="intro">{{ $t('events.member.communitiesIntro') }}</p>
        <div class="grid"><community-card v-for="c in communities" :key="c.id" :community="c" tile /></div>
      </div>
    </ion-content>
  </ion-page>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { IonPage, IonHeader, IonContent, IonSpinner, onIonViewWillEnter } from '@ionic/vue'
import AppHeader from '@/components/AppHeader.vue'
import CommunityCard from '@/components/events/CommunityCard.vue'
import { EventsService, orderCommunities } from '@/services/EventsService'
import type { PublicCommunity } from '@/types/Events'

const communities = ref<PublicCommunity[]>([])
const loading = ref(true)

// a new order each time the page opens; Plus and Campus communities lead
onIonViewWillEnter(async () => {
  try {
    communities.value = orderCommunities(await EventsService.listVerifiedCommunities())
  } catch (e) {
    console.warn('[communities] all', e)
  } finally {
    loading.value = false
  }
})
</script>

<style scoped>
.center { display: flex; justify-content: center; padding: 40px 0; }
.wrap { max-width: 560px; margin: 0 auto; display: flex; flex-direction: column; gap: 10px; padding-bottom: 32px; }
.grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.intro { margin: 0 0 4px; font-size: 0.85rem; color: var(--ion-color-medium); }
</style>
