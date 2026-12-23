<template>
  <ion-page>
    <ion-header class="ion-no-border">
      <app-header :title="$t('events.checkin.title')" show-back :back-route="`/event/${eventId}`" icon="none" />
    </ion-header>

    <ion-content class="ion-padding">
      <div class="wrap">
        <p v-if="event" class="name">{{ event.title }}</p>

        <div v-if="result" class="result" :class="result.ok ? 'good' : 'bad'" role="status" data-testid="checkin-result">
          <strong>{{ result.title }}</strong>
          <span v-if="result.detail">{{ result.detail }}</span>
          <ion-button v-if="result.ok" fill="outline" color="carrot" mode="md" @click="pushOrBack(router, `/event/${eventId}`)">{{ $t('events.checkin.backToEvent') }}</ion-button>
        </div>

        <template v-if="!result?.ok">
          <div v-if="closedText" class="result bad" role="status" data-testid="checkin-closed"><strong>{{ closedText }}</strong></div>
          <p class="muted">{{ $t('events.checkin.scanHint') }}</p>
          <ion-button expand="block" color="carrot" mode="md" :disabled="!!closedText && !scanning" data-testid="scan-door" @click="toggleScan">
            {{ scanning ? $t('events.checkin.stopScan') : $t('events.checkin.scanDoor') }}
          </ion-button>
          <div v-show="scanning" id="event-door-reader" class="reader"></div>
          <p v-if="denied" class="muted" data-testid="camera-denied">{{ $t('events.checkin.cameraDenied') }}</p>

          <p class="section">{{ $t('events.checkin.otherWays') }}</p>
          <ion-button expand="block" fill="outline" color="carrot" mode="md" data-testid="show-pass" :disabled="busy" @click="showPass">
            {{ pass ? $t('events.checkin.hidePass') : $t('events.checkin.showPass') }}
          </ion-button>
          <div v-if="pass" class="pass" data-testid="pass-box">
            <QrCanvas :value="pass" :size="220" :alt="$t('events.checkin.passAlt')" />
            <p class="muted">{{ $t('events.checkin.passHint') }}</p>
          </div>
          <ion-button expand="block" fill="outline" color="medium" mode="md" data-testid="use-location" :disabled="busy || !!closedText" @click="useLocation">
            {{ $t('events.checkin.useLocation') }}
          </ion-button>
          <p class="muted">{{ $t('events.checkin.locationHint') }}</p>
        </template>
      </div>
    </ion-content>
  </ion-page>
</template>

<script setup lang="ts">
import { pushOrBack } from '@/utils/pushOrBack'
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { alertController, IonPage, IonHeader, IonContent, IonButton, onIonViewWillEnter, onIonViewWillLeave } from '@ionic/vue'
import { Geolocation } from '@capacitor/geolocation'
import AppHeader from '@/components/AppHeader.vue'
import QrCanvas from '@/components/events/QrCanvas.vue'
import { EventsService } from '@/services/EventsService'
import { resolvedEventId } from '@/utils/eventLink'
import { useEventsUi } from '@/composables/useEventsUi'
import { useQrScanner } from '@/composables/useQrScanner'
import { useClock } from '@/composables/useClock'
import { checkInClosesAt, checkInOpensAt, formatOpensAt, parseDoorPayload, passPayload } from '@/utils/eventQr'
import type { CheckInResult, EventDetail } from '@/types/Events'

const route = useRoute()
const router = useRouter()
const { t, locale } = useI18n()
const { showError } = useEventsUi()
const { scanning, denied, start, stop } = useQrScanner('event-door-reader')

const eventId = resolvedEventId(String(route.params.id))
const event = ref<EventDetail | null>(null)
const busy = ref(false)
const pass = ref('')
const result = ref<{ ok: boolean; title: string; detail?: string } | null>(null)

// Outside the check-in hours only the pass is useful (guests can get it ready), so the rest is off
const now = useClock()
const closedText = computed(() => {
  if (!event.value) return ''
  if (now.value < checkInOpensAt(event.value.starts_at)) return t('events.checkin.opensAt', { when: formatOpensAt(event.value.starts_at, locale.value) })
  return now.value > checkInClosesAt(event.value.ends_at) ? t('events.checkin.over') : ''
})

onIonViewWillEnter(async () => {
  result.value = null
  pass.value = ''
  try { event.value = await EventsService.getEvent(eventId) } catch (e) { await showError(e) }
})
onIonViewWillLeave(stop)

/** Turns a server answer into text the attendee understands. Never shows the raw status. */
function describe(r: CheckInResult): { ok: boolean; title: string; detail?: string } {
  switch (r.status) {
    case 'ok':
      return { ok: true, title: t('events.checkin.done'), detail: r.points ? t('events.checkin.points', { n: r.points }) : undefined }
    case 'already_checked_in': return { ok: true, title: t('events.checkin.already') }
    case 'closed': return { ok: false, title: t('events.checkin.closed') }
    case 'audience_mismatch': return { ok: false, title: t('events.errors.audience_mismatch') }
    case 'too_far': return { ok: false, title: t('events.checkin.tooFar') }
    case 'no_venue_location': return { ok: false, title: t('events.checkin.noVenueLocation') }
    case 'not_found': return { ok: false, title: t('events.member.notFound') }
    default: return { ok: false, title: t('events.checkin.invalidCode') }
  }
}

/** "Share your name with [community]?" The answer is explicit; closing the dialog means no. */
function askShareName(): Promise<boolean> {
  return new Promise((resolve) => {
    alertController.create({
      header: t('events.checkin.shareTitle', { name: event.value?.community.name ?? '' }),
      message: t('events.checkin.shareBody'),
      backdropDismiss: false,
      buttons: [
        { text: t('events.checkin.shareNo'), role: 'cancel', handler: () => resolve(false) },
        { text: t('events.checkin.shareYes'), handler: () => resolve(true) },
      ],
    }).then((a) => a.present())
  })
}

async function onCode(text: string) {
  if (busy.value) return
  const parsed = parseDoorPayload(text)
  if (!parsed) { result.value = { ok: false, title: t('events.checkin.notAnEventCode') }; return }
  if (parsed.eventId !== eventId) { result.value = { ok: false, title: t('events.checkin.wrongEvent') }; return }
  busy.value = true
  await stop()
  try {
    const share = await askShareName()
    result.value = describe(await EventsService.checkIn(eventId, parsed.code, share))
  } catch (e) {
    await showError(e)
  } finally {
    busy.value = false
  }
}

async function toggleScan() {
  if (scanning.value) return stop()
  result.value = null
  await start(onCode)
}

async function showPass() {
  if (pass.value) { pass.value = ''; return }
  busy.value = true
  try {
    await stop()
    pass.value = passPayload(await EventsService.getPass(eventId))
  } catch (e) {
    await showError(e)
  } finally {
    busy.value = false
  }
}

async function useLocation() {
  if (busy.value) return
  busy.value = true
  result.value = null
  try {
    await stop()
    const pos = await Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 10000 })
    result.value = describe(await EventsService.checkInGps(eventId, pos.coords.latitude, pos.coords.longitude))
  } catch (e) {
    const code = (e as { message?: string })?.message
    result.value = { ok: false, title: code && code.includes('denied') ? t('events.checkin.locationDenied') : t('events.checkin.locationFailed') }
  } finally {
    busy.value = false
  }
}
</script>

<style scoped>
.wrap { max-width: 520px; margin: 0 auto; display: flex; flex-direction: column; gap: 10px; padding-bottom: 32px; }
.name { margin: 0; font-weight: 800; font-size: 1.1rem; overflow-wrap: anywhere; }
.muted { margin: 0; color: var(--ion-color-medium); font-size: 0.82rem; }
.section { margin: 12px 0 0; font-size: 0.74rem; font-weight: 800; text-transform: uppercase; letter-spacing: 0.05em; color: var(--ion-color-carrot); }
.reader { width: 100%; border-radius: 14px; overflow: hidden; }
.pass { display: flex; flex-direction: column; align-items: center; gap: 6px; }
.result { display: flex; flex-direction: column; gap: 6px; padding: 14px; border-radius: 14px; border: 1px solid rgba(127, 127, 127, 0.3); }
.result.good { background: rgba(var(--ion-color-carrot-rgb), 0.14); }
.result.bad { background: rgba(127, 127, 127, 0.12); }
</style>
