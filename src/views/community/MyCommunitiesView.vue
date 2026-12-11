<template>
  <ion-page>
    <ion-header class="ion-no-border">
      <app-header :title="$t('events.mine.title')" show-back back-route="/profile" icon="none" />
    </ion-header>

    <ion-content class="ion-padding">
      <ion-refresher slot="fixed" @ionRefresh="refresh">
        <ion-refresher-content />
      </ion-refresher>

      <div class="wrap">
        <div v-if="loading" class="center"><ion-spinner name="crescent" color="carrot" /></div>

        <template v-else>
          <div v-if="!items.length" class="empty" data-testid="mine-empty">
            <ion-icon :icon="peopleOutline" color="carrot" />
            <h3>{{ $t('events.mine.empty') }}</h3>
            <p>{{ $t('events.mine.emptyHint') }}</p>
          </div>

          <button
            v-for="c in items" :key="c.id" type="button" class="card" :data-testid="`mine-${c.slug}`"
            @click="open(c)"
          >
            <span class="avatar">{{ c.name.slice(0, 1).toUpperCase() }}</span>
            <span class="text">
              <strong>{{ c.name }}</strong>
              <span class="sub">{{ $t(`events.type.${c.type}`) }}</span>
              <span v-if="c.review_note && c.status !== 'verified'" class="note">{{ c.review_note }}</span>
            </span>
            <span class="pill" :class="c.status">{{ $t(`events.status.${c.status}`) }}</span>
          </button>

          <ion-button expand="block" color="carrot" mode="md" class="apply" data-testid="mine-apply" @click="router.push('/communities/apply')">
            <ion-icon slot="start" :icon="addOutline" />
            {{ $t('events.mine.apply') }}
          </ion-button>
          <p class="foot">{{ $t('events.mine.foot') }}</p>
        </template>
      </div>
    </ion-content>
  </ion-page>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { IonPage, IonHeader, IonContent, IonButton, IonIcon, IonSpinner, IonRefresher, IonRefresherContent, onIonViewWillEnter } from '@ionic/vue'
import { peopleOutline, addOutline } from 'ionicons/icons'
import AppHeader from '@/components/AppHeader.vue'
import { EventsService } from '@/services/EventsService'
import { useEventsUi } from '@/composables/useEventsUi'
import type { MyCommunity } from '@/types/Events'

const router = useRouter()
const { showError } = useEventsUi()
const items = ref<MyCommunity[]>([])
const loading = ref(true)

async function load() {
  try { items.value = await EventsService.myCommunities() } catch (e) { await showError(e) } finally { loading.value = false }
}
async function refresh(ev: CustomEvent) { await load(); (ev.target as HTMLIonRefresherElement).complete() }
onIonViewWillEnter(load)

function open(c: MyCommunity) {
  // only a verified community has a page and a dashboard; the others just show their status
  if (c.status === 'verified') router.push(`/community/${c.slug}/manage`)
}
</script>

<style scoped>
.wrap { max-width: 560px; margin: 0 auto; display: flex; flex-direction: column; gap: 10px; }
.center { display: flex; justify-content: center; padding: 40px 0; }
.empty { text-align: center; padding: 28px 8px; }
.empty ion-icon { font-size: 54px; }
.empty h3 { margin: 8px 0 4px; font-size: 1.1rem; }
.empty p { margin: 0; color: var(--ion-color-medium); font-size: 0.88rem; }
.card { display: flex; align-items: center; gap: 12px; width: 100%; text-align: left; font: inherit; color: inherit; cursor: pointer;
  background: var(--ion-card-background, #fff); border: 1px solid rgba(127, 127, 127, 0.18); border-radius: 16px; padding: 12px; }
.avatar { flex: 0 0 42px; height: 42px; border-radius: 12px; background: var(--ion-color-carrot); color: #000; font-weight: 800;
  display: inline-flex; align-items: center; justify-content: center; }
.text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.sub { color: var(--ion-color-medium); font-size: 0.78rem; }
.note { color: var(--ion-color-danger); font-size: 0.78rem; }
.pill { font-size: 0.7rem; font-weight: 700; padding: 3px 10px; border-radius: 999px; background: rgba(127, 127, 127, 0.16); white-space: nowrap; }
.pill.pending { background: rgba(var(--ion-color-carrot-rgb), 0.18); color: var(--ion-color-carrot-shade, var(--ion-color-carrot)); }
.pill.verified { background: rgba(var(--ion-color-carrot-rgb), 0.9); color: #000; }
.pill.rejected, .pill.suspended { background: rgba(127, 127, 127, 0.22); }
.apply { margin-top: 8px; }
.foot { margin: 4px 2px 24px; color: var(--ion-color-medium); font-size: 0.78rem; text-align: center; }
</style>
