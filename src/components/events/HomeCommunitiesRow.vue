<template>
  <ion-card v-if="communities.length" class="communities-row" data-testid="home-communities-row">
    <ion-card-header>
      <div class="card-header-row">
        <ion-card-title>{{ $t('events.member.communitiesTitle') }}</ion-card-title>
      </div>
    </ion-card-header>
    <ion-card-content>
      <p class="intro">{{ $t('events.member.communitiesIntro') }}</p>
      <div class="scroller">
        <button
          v-for="c in communities" :key="c.id" type="button" class="item"
          :data-testid="`home-community-${c.slug}`" @click="router.push(`/community/${c.slug}`)"
        >
          <img v-if="c.logo_url" :src="c.logo_url" class="logo" alt="" loading="lazy" />
          <span v-else class="logo initial" aria-hidden="true">{{ c.name.slice(0, 1).toUpperCase() }}</span>
          <b class="name">{{ c.name }}</b>
          <small class="meta">{{ $t(`events.type.${c.type}`) }}</small>
          <small v-if="c.city || c.campus" class="meta">{{ c.campus || c.city }}</small>
        </button>
      </div>
    </ion-card-content>
  </ion-card>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { IonCard, IonCardHeader, IonCardTitle, IonCardContent } from '@ionic/vue'
import { EventsService } from '@/services/EventsService'
import type { PublicCommunity } from '@/types/Events'

const router = useRouter()
const communities = ref<PublicCommunity[]>([])

onMounted(async () => {
  try {
    // Hidden when there are none: no empty card on Home.
    communities.value = await EventsService.listVerifiedCommunities()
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
.item {
  flex: 0 0 150px; width: 150px; min-width: 0; max-width: 150px; overflow: hidden; scroll-snap-align: start; display: flex; flex-direction: column; align-items: center; gap: 4px;
  padding: 14px 10px; border-radius: 16px; border: 1px solid var(--card-border, rgba(0, 0, 0, 0.08));
  background: var(--card-inner-bg, transparent); color: inherit; font: inherit; text-align: center; cursor: pointer;
}
.logo { width: 64px; height: 64px; border-radius: 16px; object-fit: cover; background: #fff; }
.logo.initial { display: flex; align-items: center; justify-content: center; font-size: 1.6rem; font-weight: 800; background: var(--ion-color-carrot); color: #000; }
.name { font-size: 0.88rem; line-height: 1.25; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.meta { max-width: 100%; font-size: 0.7rem; color: var(--ion-color-medium); display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; }
</style>
