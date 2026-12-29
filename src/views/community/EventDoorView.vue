<template>
  <ion-page>
    <ion-header class="ion-no-border">
      <app-header :title="$t('events.door.title')" show-back back-route="/communities" icon="none" />
    </ion-header>

    <ion-content class="ion-padding">
      <div class="wrap">
        <p v-if="event" class="name">{{ event.title }}</p>

        <div v-if="problem" class="notice" role="alert" data-testid="door-problem">{{ problem }}</div>

        <div v-else class="door" data-testid="door-box">
          <QrCanvas v-if="payload" :value="payload" :size="260" :alt="$t('events.door.qrAlt')" />
          <p class="muted">{{ $t('events.door.hint') }}</p>
          <p class="muted" data-testid="door-countdown">{{ $t('events.door.refreshing', { n: secondsLeft }) }}</p>
        </div>

        <p class="section">{{ $t('events.door.counts') }}</p>
        <div class="stats" data-testid="door-stats">
          <div><b>{{ att?.checked_in ?? 0 }}</b><small>{{ $t('events.door.checkedIn') }}</small></div>
          <div>
            <b>{{ att?.walkins ?? 0 }}</b><small>{{ $t('events.door.walkins') }}</small>
          </div>
          <div><b>{{ (att?.checked_in ?? 0) + (att?.walkins ?? 0) }}</b><small>{{ $t('events.door.total') }}</small></div>
        </div>
        <div class="row">
          <ion-button fill="outline" color="carrot" mode="md" :disabled="busy || !walkinsOpen" data-testid="walkin-minus" @click="walkin(-1)">− {{ $t('events.door.walkin') }}</ion-button>
          <ion-button color="carrot" mode="md" :disabled="busy || !walkinsOpen" data-testid="walkin-plus" @click="walkin(1)">+ {{ $t('events.door.walkin') }}</ion-button>
        </div>
        <p class="muted">{{ $t('events.door.walkinHint') }}</p>

        <p v-if="att && (att.brothers || att.sisters)" class="muted" data-testid="door-split">
          {{ $t('events.door.split', { b: att.brothers, s: att.sisters, o: att.other_or_unknown }) }}
        </p>

        <p class="section">{{ $t('events.door.scanPass') }}</p>
        <ion-button expand="block" fill="outline" color="carrot" mode="md" :disabled="!doorOpen && !scanning" data-testid="scan-pass" @click="toggleScan">
          {{ scanning ? $t('events.checkin.stopScan') : $t('events.door.scanPassBtn') }}
        </ion-button>
        <div v-show="scanning" id="event-pass-reader" class="reader"></div>
        <p v-if="denied" class="muted">{{ $t('events.checkin.cameraDenied') }}</p>
        <p v-if="lastScan" class="last" role="status" data-testid="last-scan">{{ lastScan }}</p>

        <template v-if="termsVersion">
          <p class="section">{{ $t('events.door.names') }}</p>
          <organizer-terms-card :version="termsVersion" @accepted="onTermsAccepted" />
        </template>

        <template v-if="att && att.names.length">
          <p class="section">{{ $t('events.door.names') }}</p>
          <ul class="names" data-testid="door-names">
            <li v-for="(n, i) in att.names" :key="i">{{ n.is_private ? $t('events.door.privateName') : n.name }}</li>
          </ul>
          <p v-if="att.checked_in_privately" class="muted">{{ $t('events.door.privateCount', { n: att.checked_in_privately }) }}</p>
          <p class="muted">{{ $t('events.door.namesRule') }}</p>
        </template>

        <template v-if="insights">
          <p class="section">{{ $t('events.door.insights') }}</p>
          <ul class="names" data-testid="door-insights">
            <li>{{ $t('events.member.goingCount', { n: insights.going }) }} · {{ $t('events.member.interestedCount', { n: insights.interested }) }}</li>
            <li v-if="insights.show_up_rate != null">{{ $t('events.door.showUp', { n: insights.show_up_rate }) }}</li>
            <li>{{ $t('events.door.newReturning', { a: insights.new_attendees, b: insights.returning_attendees }) }}</li>
          </ul>
          <p class="muted">{{ $t('events.door.insightsRule') }}</p>
        </template>
      </div>
    </ion-content>
  </ion-page>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { IonPage, IonHeader, IonContent, IonButton, onIonViewWillEnter, onIonViewWillLeave } from '@ionic/vue'
import AppHeader from '@/components/AppHeader.vue'
import QrCanvas from '@/components/events/QrCanvas.vue'
import OrganizerTermsCard from '@/components/events/OrganizerTermsCard.vue'
import { EventsService, eventErrorCode } from '@/services/EventsService'
import { resolvedEventId } from '@/utils/eventLink'
import { useEventsUi } from '@/composables/useEventsUi'
import { useQrScanner } from '@/composables/useQrScanner'
import { checkInOpensAt, doorPayload, eventDoorDeviceId, formatOpensAt, parsePassPayload } from '@/utils/eventQr'
import type { CheckInResult, EventAttendance, EventDetail, EventInsights } from '@/types/Events'

const route = useRoute()
const { t, locale } = useI18n()
const { showError } = useEventsUi()
const { scanning, denied, start, stop } = useQrScanner('event-pass-reader')

const eventId = resolvedEventId(String(route.params.id))
const event = ref<EventDetail | null>(null)
const code = ref('')
const problem = ref('')
const att = ref<EventAttendance | null>(null)
const insights = ref<EventInsights | null>(null)
const termsVersion = ref<number | null>(null)
const busy = ref(false)
const lastScan = ref('')
const expiresAt = ref(0)
const now = ref(Date.now())

const payload = computed(() => (code.value ? doorPayload(eventId, code.value) : ''))
const secondsLeft = computed(() => Math.max(0, Math.ceil((expiresAt.value - now.value) / 1000)))

// The same times the server checks: the door opens 30 minutes before the start and closes an hour after the end;
// walk-ins can still be corrected for 6 hours. A code from the server always counts as open, even if this phone's clock is wrong.
const MIN = 60000
const opensAt = computed(() => (event.value ? checkInOpensAt(event.value.starts_at) : 0))
const beforeOpen = computed(() => now.value < opensAt.value)
const openUntil = (minutes: number) => !!code.value || (!beforeOpen.value && !(event.value && now.value > new Date(event.value.ends_at).getTime() + minutes * MIN))
const doorOpen = computed(() => openUntil(60))
const walkinsOpen = computed(() => openUntil(360))
const closedText = () => {
  if (!event.value || !beforeOpen.value) return t('events.door.closed')
  return t('events.door.opensAt', { when: formatOpensAt(event.value.starts_at, locale.value) })
}

let codeTimer: ReturnType<typeof setTimeout> | undefined
let tick: ReturnType<typeof setInterval> | undefined
let poll: ReturnType<typeof setInterval> | undefined
let alive = false

async function refreshCode() {
  if (!alive) return
  try {
    const d = await EventsService.doorCode(eventId, await eventDoorDeviceId())
    code.value = d.code
    problem.value = ''
    expiresAt.value = Date.now() + d.expires_in * 1000
    // a second early, so the screen never shows a code the server is about to stop accepting as current
    codeTimer = setTimeout(refreshCode, Math.max(1000, d.expires_in * 1000 - 1000))
  } catch (e) {
    const c = eventErrorCode(e)
    code.value = ''
    if (c === 'door_closed' || c === 'device_limit_reached' || c === 'not_allowed' || c === 'event_not_found') {
      problem.value = c === 'door_closed' ? closedText() : t(`events.door.${c === 'device_limit_reached' ? 'deviceLimit' : 'notAllowed'}`)
      // open by this phone's clock but not yet by the server's: ask again shortly
      if (c === 'door_closed' && event.value && doorOpen.value) codeTimer = setTimeout(refreshCode, 5000)
    } else {
      problem.value = t('common.error')
      codeTimer = setTimeout(refreshCode, 5000) // network blip: try again
    }
  }
}

// someone waiting on this page sees the QR as soon as the door opens
watch(beforeOpen, (before, was) => { if (was && !before && !code.value) { clearTimeout(codeTimer); void refreshCode() } })

async function loadCounts() {
  try {
    att.value = await EventsService.getAttendance(eventId)
    insights.value = await EventsService.getInsights(eventId)
  } catch (e) {
    console.warn('[events] door counts', e)
  }
}

function onTermsAccepted() {
  termsVersion.value = null
  void loadCounts()
}

function stopAll() {
  alive = false
  clearTimeout(codeTimer); clearInterval(tick); clearInterval(poll)
  stop()
}

onIonViewWillEnter(async () => {
  alive = true
  lastScan.value = ''
  void EventsService.organizerTermsToAccept().then((v) => { termsVersion.value = v })
  try { event.value = await EventsService.getEvent(eventId) } catch (e) { await showError(e) }
  await refreshCode()
  await loadCounts()
  tick = setInterval(() => { now.value = Date.now() }, 500)
  poll = setInterval(loadCounts, 10000)
})
onIonViewWillLeave(stopAll)
onBeforeUnmount(stopAll)

async function walkin(delta: 1 | -1) {
  if (busy.value) return
  busy.value = true
  try {
    const n = await EventsService.walkin(eventId, delta)
    if (att.value) att.value = { ...att.value, walkins: n }
  } catch (e) {
    await showError(e)
  } finally {
    busy.value = false
  }
}

let lastText = ''
let lastAt = 0
async function onPass(text: string) {
  // the camera reports the same code many times a second: ignore repeats for a few seconds
  if (busy.value || (text === lastText && Date.now() - lastAt < 4000)) return
  lastText = text; lastAt = Date.now()
  const p = parsePassPayload(text)
  if (!p) { lastScan.value = t('events.door.notAPass'); return }
  busy.value = true
  try {
    const r: CheckInResult = await EventsService.checkInByPass(eventId, p.pass)
    lastScan.value =
      r.status === 'ok' ? t('events.door.passOk')
      : r.status === 'already_checked_in' ? t('events.door.passAlready')
      : r.status === 'audience_mismatch' ? t('events.door.passAudience')
      : r.status === 'closed' ? t('events.checkin.closed')
      : t('events.door.notAPass')
    await loadCounts()
  } catch (e) {
    await showError(e)
  } finally {
    busy.value = false
  }
}

async function toggleScan() {
  if (scanning.value) return stop()
  lastScan.value = ''
  await start(onPass)
}
</script>

<style scoped>
.wrap { max-width: 520px; margin: 0 auto; display: flex; flex-direction: column; gap: 10px; padding-bottom: 32px; }
.name { margin: 0; font-weight: 800; font-size: 1.1rem; overflow-wrap: anywhere; }
.muted { margin: 0; color: var(--ion-color-medium); font-size: 0.82rem; }
.section { margin: 12px 0 0; font-size: 0.74rem; font-weight: 800; text-transform: uppercase; letter-spacing: 0.05em; color: var(--ion-color-carrot); }
.notice { padding: 14px; border-radius: 14px; background: rgba(127, 127, 127, 0.14); font-weight: 600; }
.door { display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 12px; border-radius: 18px; border: 1px solid rgba(127, 127, 127, 0.2); }
.stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
.stats div { display: flex; flex-direction: column; align-items: center; padding: 10px 4px; border-radius: 14px; background: rgba(var(--ion-color-carrot-rgb), 0.12); }
.stats b { font-size: 1.4rem; font-weight: 800; }
.stats small { font-size: 0.7rem; color: var(--ion-color-medium); text-align: center; }
.row { display: flex; gap: 8px; }
.row ion-button { flex: 1; }
.reader { width: 100%; border-radius: 14px; overflow: hidden; }
.last { margin: 0; font-weight: 700; }
.names { margin: 0; padding-inline-start: 18px; display: flex; flex-direction: column; gap: 3px; font-size: 0.88rem; }
</style>
