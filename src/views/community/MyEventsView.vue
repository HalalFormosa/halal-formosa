<template>
  <ion-page>
    <ion-header class="ion-no-border">
      <app-header :title="$t('events.member.myEvents')" show-back back-route="/profile" icon="none" />
    </ion-header>

    <ion-content class="ion-padding">
      <div class="wrap">
        <div v-if="loading" class="center"><ion-spinner name="crescent" color="carrot" /></div>
        <template v-else>
          <p class="section">{{ $t('events.member.myEvents') }}</p>
          <p v-if="!events.length" class="muted" data-testid="my-events-empty">{{ $t('events.member.empty') }}</p>
          <EventCard v-for="e in events" :key="e.id" :event="e" />

          <p class="section">{{ $t('events.member.following') }}</p>
          <p v-if="!communities.length" class="muted">{{ $t('events.mine.empty') }}</p>
          <router-link v-for="c in communities" :key="c.id" :to="`/community/${c.slug}`" class="comm" :data-testid="`followed-${c.slug}`">
            <img v-if="c.logo_url" :src="c.logo_url" class="logo" alt="" />
            <span v-else class="logo">{{ c.name.slice(0, 1).toUpperCase() }}</span>
            <span><b>{{ c.name }}</b><small>{{ $t(`events.type.${c.type}`) }}</small></span>
          </router-link>
        </template>
      </div>
    </ion-content>
  </ion-page>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { IonPage, IonHeader, IonContent, IonSpinner, onIonViewWillEnter } from '@ionic/vue'
import AppHeader from '@/components/AppHeader.vue'
import EventCard from '@/components/events/EventCard.vue'
import { EventsService } from '@/services/EventsService'
import { useEventsUi } from '@/composables/useEventsUi'
import type { EventListItem, FollowedCommunity } from '@/types/Events'

const { showError } = useEventsUi()
const events = ref<EventListItem[]>([])
const communities = ref<FollowedCommunity[]>([])
const loading = ref(true)

onIonViewWillEnter(async () => {
  try {
    ;[events.value, communities.value] = await Promise.all([EventsService.myEvents(), EventsService.followedCommunities()])
  } catch (e) {
    await showError(e)
  } finally {
    loading.value = false
  }
})
</script>

<style scoped>
.wrap { max-width: 560px; margin: 0 auto; display: flex; flex-direction: column; gap: 10px; padding-bottom: 32px; }
.center { display: flex; justify-content: center; padding: 30px 0; }
.muted { margin: 0; color: var(--ion-color-medium); font-size: 0.85rem; }
.section { margin: 10px 0 0; font-size: 0.74rem; font-weight: 800; text-transform: uppercase; letter-spacing: 0.05em; color: var(--ion-color-carrot); }
.comm { display: flex; align-items: center; gap: 10px; padding: 10px; border-radius: 14px; border: 1px solid rgba(127, 127, 127, 0.18); color: inherit; text-decoration: none; }
.comm small { display: block; font-size: 0.72rem; color: var(--ion-color-medium); }
.logo { width: 38px; height: 38px; border-radius: 12px; background: var(--ion-color-carrot); color: #000; font-weight: 800; display: inline-flex; align-items: center; justify-content: center; object-fit: cover; flex: none; }
</style>
