<template>
  <ion-page>
    <ion-header class="ion-no-border">
      <app-header :title="$t('events.member.listTitle')" show-back back-route="/home" icon="none" />
    </ion-header>

    <ion-content class="ion-padding">
      <div class="wrap">
        <div class="filters" role="group" :aria-label="$t('events.member.audienceFilter')">
          <button type="button" class="pill" :class="{ on: !audience }" data-testid="aud-all" @click="setAudience(null)">{{ $t('events.member.all') }}</button>
          <button
            v-for="a in EVENT_AUDIENCES" :key="a" type="button" class="pill" :class="{ on: audience === a }"
            :data-testid="`aud-${a}`" @click="setAudience(a)"
          >{{ $t(`events.audience.${a}`) }}</button>
        </div>

        <div v-if="loading" class="center"><ion-spinner name="crescent" color="carrot" /></div>
        <p v-else-if="!groups.length" class="muted" data-testid="events-empty">{{ $t('events.member.empty') }}</p>

        <section v-for="g in groups" :key="g.key" class="group">
          <p class="day">{{ g.label }}</p>
          <EventCard v-for="e in g.items" :key="e.id" :event="e" />
        </section>
      </div>
    </ion-content>
  </ion-page>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { IonPage, IonHeader, IonContent, IonSpinner, onIonViewWillEnter } from '@ionic/vue'
import AppHeader from '@/components/AppHeader.vue'
import EventCard from '@/components/events/EventCard.vue'
import { EventsService } from '@/services/EventsService'
import { useEventsUi } from '@/composables/useEventsUi'
import { EVENT_AUDIENCES, type EventAudience, type EventListItem } from '@/types/Events'

const { locale } = useI18n()
const { showError } = useEventsUi()

const events = ref<EventListItem[]>([])
const audience = ref<EventAudience | null>(null)
const loading = ref(true)

const groups = computed(() => {
  const map = new Map<string, { key: string; label: string; items: EventListItem[] }>()
  for (const e of events.value) {
    const d = new Date(e.starts_at)
    const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
    if (!map.has(key)) {
      map.set(key, { key, label: d.toLocaleDateString(locale.value, { weekday: 'long', month: 'long', day: 'numeric' }), items: [] })
    }
    map.get(key)!.items.push(e)
  }
  return [...map.values()]
})

async function load() {
  loading.value = true
  try {
    events.value = await EventsService.listEvents({
      to: new Date(Date.now() + 60 * 86400000).toISOString(), audience: audience.value ?? undefined,
    })
  } catch (e) {
    await showError(e)
  } finally {
    loading.value = false
  }
}
onIonViewWillEnter(load)

function setAudience(a: EventAudience | null) {
  audience.value = a
  load()
}
</script>

<style scoped>
.wrap { max-width: 560px; margin: 0 auto; display: flex; flex-direction: column; gap: 10px; padding-bottom: 32px; }
.center { display: flex; justify-content: center; padding: 30px 0; }
.muted { color: var(--ion-color-medium); text-align: center; }
.filters { display: flex; gap: 6px; overflow-x: auto; padding-bottom: 2px; }
.pill { flex: 0 0 auto; padding: 6px 14px; border-radius: 999px; border: 1px solid rgba(127, 127, 127, 0.3); background: transparent; color: inherit; font: inherit; font-size: 0.8rem; font-weight: 600; cursor: pointer; }
.pill.on { background: var(--ion-color-carrot); border-color: var(--ion-color-carrot); color: #000; }
.group { display: flex; flex-direction: column; gap: 8px; }
.day { margin: 8px 0 0; font-size: 0.74rem; font-weight: 800; text-transform: uppercase; letter-spacing: 0.05em; color: var(--ion-color-carrot); }
</style>
