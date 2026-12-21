<template>
  <ion-page>
    <ion-header>
      <app-header :title="$t('events.admin.sponsorsTitle')" :icon="ribbonOutline" :showBack="true" />
    </ion-header>

    <ion-content class="ap-content ion-padding">
      <div class="ap-card" data-testid="sp-form">
        <p class="ap-small ap-muted">{{ $t('events.admin.sponsorsHint') }}</p>

        <div class="seg" role="group">
          <button type="button" :class="{ on: target === 'event' }" data-testid="sp-target-event" @click="target = 'event'">{{ $t('events.admin.sponsorOnEvent') }}</button>
          <button type="button" :class="{ on: target === 'home' }" data-testid="sp-target-home" @click="target = 'home'">{{ $t('events.admin.sponsorOnHome') }}</button>
        </div>

        <label v-if="target === 'event'" class="fld">
          <span>{{ $t('events.admin.sponsorEvent') }}</span>
          <select v-model="eventId" data-testid="sp-event">
            <option value="">—</option>
            <option v-for="e in upcoming" :key="e.id" :value="e.id">{{ e.title }} · {{ formatEventWhen(e.starts_at, e.ends_at, locale) }}</option>
          </select>
        </label>
        <label v-else class="fld">
          <span>{{ $t('events.admin.sponsorWeek') }}</span>
          <input v-model="weekStart" type="date" data-testid="sp-week" />
        </label>

        <label class="fld"><span>{{ $t('events.admin.sponsorLocation') }}</span>
          <input v-model.number="locationId" type="number" min="1" inputmode="numeric" data-testid="sp-location" />
        </label>
        <label class="fld"><span>{{ $t('events.admin.sponsorName') }}</span>
          <input v-model="name" type="text" maxlength="120" data-testid="sp-name" />
        </label>
        <label class="fld"><span>{{ $t('events.admin.sponsorLogo') }}</span>
          <input v-model="logoUrl" type="url" placeholder="https://" data-testid="sp-logo" />
        </label>
        <label class="fld"><span>{{ $t('events.admin.sponsorLink') }}</span>
          <input v-model="linkUrl" type="url" placeholder="https://" data-testid="sp-link" />
        </label>
        <label class="fld"><span>{{ $t('events.admin.sponsorStart') }}</span>
          <input v-model="startLocal" type="datetime-local" data-testid="sp-start" />
        </label>
        <label class="fld"><span>{{ $t('events.admin.sponsorEnd') }}</span>
          <input v-model="endLocal" type="datetime-local" data-testid="sp-end" />
        </label>
        <label class="fld"><span>{{ $t('events.admin.sponsorPrice') }}</span>
          <input v-model.number="priceNt" type="number" min="0" inputmode="numeric" data-testid="sp-price" />
        </label>

        <p v-if="problem" class="ap-small ap-error" data-testid="sp-problem">{{ problem }}</p>
        <ion-button expand="block" color="carrot" mode="md" :disabled="busy" data-testid="sp-save" @click="save">{{ $t('events.admin.sponsorSave') }}</ion-button>
      </div>

      <p class="ap-state" v-if="!rows.length" data-testid="sp-empty">{{ $t('events.admin.sponsorsEmpty') }}</p>
      <div v-for="s in rows" :key="s.id" class="ap-card" :data-testid="`sp-${s.id}`">
        <div class="ap-row">
          <h3>{{ s.sponsor_name }}</h3>
          <span class="ap-pill" :class="s.community_accepted ? 'info' : 'warn'">{{ s.community_accepted ? $t('events.sponsor.accepted') : $t('events.sponsor.waiting') }}</span>
        </div>
        <p class="ap-small ap-muted">
          {{ s.event_id ? $t('events.admin.sponsorOnEvent') : $t('events.admin.sponsorOnHomeWeek', { d: s.home_week_start }) }}
          · {{ new Date(s.starts_at).toLocaleDateString(locale) }} – {{ new Date(s.ends_at).toLocaleDateString(locale) }}
        </p>
        <ion-button size="small" fill="outline" color="danger" mode="md" :data-testid="`sp-delete-${s.id}`" @click="remove(s)">{{ $t('common.delete') }}</ion-button>
      </div>
    </ion-content>
  </ion-page>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { IonPage, IonHeader, IonContent, IonButton, onIonViewWillEnter } from '@ionic/vue'
import { ribbonOutline } from 'ionicons/icons'
import AppHeader from '@/components/AppHeader.vue'
import '@/views/admin/adminPage.css'
import { EventsService } from '@/services/EventsService'
import { formatEventWhen, useEventsUi } from '@/composables/useEventsUi'
import { isHttpUrl, isMonday } from '@/utils/eventSponsor'
import type { AdminSponsorRow, EventListItem } from '@/types/Events'

const { t, locale } = useI18n()
const { showError, toast } = useEventsUi()

const target = ref<'event' | 'home'>('event')
const upcoming = ref<EventListItem[]>([])
const rows = ref<AdminSponsorRow[]>([])
const eventId = ref('')
const weekStart = ref('')
const locationId = ref<number | null>(null)
const name = ref('')
const logoUrl = ref('')
const linkUrl = ref('')
const startLocal = ref('')
const endLocal = ref('')
const priceNt = ref<number | null>(null)
const problem = ref('')
const busy = ref(false)

const toIso = (local: string) => (local ? new Date(local).toISOString() : '')

async function load() {
  try {
    ;[upcoming.value, rows.value] = await Promise.all([
      EventsService.listEvents({ to: new Date(Date.now() + 60 * 86400000).toISOString(), limit: 200 }),
      EventsService.adminSponsors(),
    ])
  } catch (e) { await showError(e) }
}
onIonViewWillEnter(load)

const canSave = computed(() => !busy.value)

async function save() {
  problem.value = ''
  if (!canSave.value) return
  if (target.value === 'event' && !eventId.value) { problem.value = t('events.admin.sponsorNeedEvent'); return }
  if (target.value === 'home' && !isMonday(weekStart.value)) { problem.value = t('events.admin.sponsorNeedMonday'); return }
  if (!locationId.value) { problem.value = t('events.admin.sponsorNeedLocation'); return }
  if (name.value.trim().length < 2) { problem.value = t('events.admin.sponsorNeedName'); return }
  if (!isHttpUrl(logoUrl.value.trim()) || !isHttpUrl(linkUrl.value.trim())) { problem.value = t('events.admin.sponsorNeedUrl'); return }
  if (!startLocal.value || !endLocal.value || new Date(endLocal.value) <= new Date(startLocal.value)) { problem.value = t('events.admin.sponsorNeedDates'); return }
  busy.value = true
  try {
    await EventsService.adminSaveSponsor({
      id: null, eventId: target.value === 'event' ? eventId.value : null, homeWeekStart: target.value === 'home' ? weekStart.value : null,
      locationId: locationId.value, partnerId: null, name: name.value, logoUrl: logoUrl.value, linkUrl: linkUrl.value,
      startsAt: toIso(startLocal.value), endsAt: toIso(endLocal.value), priceNt: priceNt.value,
    })
    await toast(t('events.admin.sponsorSaved'))
    name.value = ''; logoUrl.value = ''; linkUrl.value = ''; eventId.value = ''; priceNt.value = null
    await load()
  } catch (e) {
    await showError(e)
  } finally {
    busy.value = false
  }
}

async function remove(s: AdminSponsorRow) {
  try {
    await EventsService.adminDeleteSponsor(s.id)
    await load()
  } catch (e) { await showError(e) }
}
</script>

<style scoped>
.seg { display: flex; gap: 6px; margin: 8px 0; }
.seg button { flex: 1; padding: 8px; border-radius: 10px; border: 1px solid rgba(127, 127, 127, 0.3); background: transparent; color: inherit; font: inherit; font-weight: 600; cursor: pointer; }
.seg button.on { background: var(--ion-color-carrot); border-color: var(--ion-color-carrot); color: #000; }
.fld { display: flex; flex-direction: column; gap: 3px; margin: 8px 0; font-size: 0.8rem; font-weight: 600; }
.fld input, .fld select { padding: 9px 10px; border-radius: 10px; border: 1px solid rgba(127, 127, 127, 0.3); background: transparent; color: inherit; font: inherit; }
</style>
