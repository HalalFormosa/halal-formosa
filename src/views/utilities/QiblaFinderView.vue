<template>
  <ion-page>
    <ion-header>
      <app-header :title="$t('qibla.title')" icon="none" :showBack="true" />
    </ion-header>

    <ion-content class="qibla-page" :scroll-y="false" :scroll-x="false">
      <div class="qibla-wrap" @click="onPageTap">

        <!-- Guidance line above the dial -->
        <div class="guide" aria-live="polite">
          <transition name="guide-swap" mode="out-in">
            <div v-if="status === 'live' && aligned" key="aligned" class="guide-aligned">
              <span class="guide-title">{{ $t('qibla.facing') }}</span>
            </div>
            <div v-else-if="status === 'live' && turn" :key="`turn-${turn.dir}`" class="guide-turn" :class="turn.dir">
              <span v-if="turn.dir === 'left'" class="chevrons" aria-hidden="true"><i>‹</i><i>‹</i><i>‹</i></span>
              <span class="guide-title">
                {{ turn.dir === 'left' ? $t('qibla.turnLeft', { deg: turn.deg }) : $t('qibla.turnRight', { deg: turn.deg }) }}
              </span>
              <span v-if="turn.dir === 'right'" class="chevrons" aria-hidden="true"><i>›</i><i>›</i><i>›</i></span>
            </div>
            <div v-else-if="status === 'needs-permission'" key="tap" class="guide-sub guide-tap">
              <span class="tap-dot" aria-hidden="true" />
              {{ $t('qibla.tapToStart') }}
            </div>
            <div v-else-if="manualMode" key="manual" class="guide-sub">
              {{ sunUp ? $t('qibla.manualHint') : $t('qibla.manualNoSun', { deg: bearingText }) }}
            </div>
            <div v-else-if="status === 'locating' || status === 'starting'" key="loading" class="guide-sub loading-row">
              <ion-spinner name="crescent" />
              <span>{{ status === 'locating' ? $t('qibla.locating') : $t('qibla.preparing') }}</span>
            </div>
            <div v-else key="empty" class="guide-sub">&nbsp;</div>
          </transition>
        </div>

        <!-- Compass: takes all the height that is left, so the page never scrolls -->
        <div class="dial-slot">
        <QiblaCompass
            :qibla="qiblaBearing"
            :read-heading="readHeading"
            :read-tilt="manualMode ? undefined : readTilt"
            :sun-azimuth="sunUp ? sun!.azimuth : null"
            :aligned="status === 'live' && aligned"
            :manual="manualMode"
            :aria-label="$t('qibla.dialLabel')"
            @rotate="onManualRotate"
        />
        </div>

        <!-- Bearing readout -->
        <div v-if="qiblaBearing != null" class="readout">
          <div class="bearing">
            <span class="bearing-num">{{ bearingText }}</span>
            <span class="bearing-unit">°</span>
            <span class="bearing-point">{{ compassPoint(qiblaBearing) }}</span>
          </div>
          <div class="bearing-caption">{{ $t('qibla.direction') }} · {{ $t('qibla.fromNorth') }}</div>
        </div>

        <!-- Actions -->
        <div v-if="qiblaBearing != null" class="actions">
          <button class="action-btn" :class="{ spinning: refreshing }" @click.stop="refreshCompass">
            <ion-icon :icon="refreshOutline" />
            <span>{{ $t('qibla.refresh') }}</span>
          </button>
          <button class="action-btn primary" @click.stop="openAr">
            <ion-icon :icon="cameraOutline" />
            <span>{{ $t('qibla.arButton') }}</span>
          </button>
        </div>

        <!-- Stats -->
        <div v-if="qiblaBearing != null" class="stats">
          <div class="stat" style="--i: 0">
            <span class="stat-label">{{ $t('qibla.distance') }}</span>
            <span class="stat-value">{{ distanceText }}</span>
          </div>
          <div class="stat" style="--i: 1">
            <span class="stat-label">{{ $t('qibla.correction') }}</span>
            <span class="stat-value">{{ declinationText }}</span>
          </div>
          <div class="stat" style="--i: 2">
            <span class="stat-label">{{ $t('qibla.accuracy') }}</span>
            <span class="stat-value" :class="status === 'live' ? `acc-${accuracyLevel}` : ''">
              <template v-if="status === 'live'">
                <span class="acc-bars" aria-hidden="true">
                  <i :class="{ on: true }" /><i :class="{ on: accuracyLevel !== 'low' }" /><i :class="{ on: accuracyLevel === 'high' }" />
                </span>
                {{ accuracyText }}
              </template>
              <template v-else>–</template>
            </span>
          </div>
          <div class="stat" style="--i: 3">
            <span class="stat-label">{{ $t('qibla.location') }}</span>
            <span class="stat-value">{{ locationText }}</span>
          </div>
        </div>

        <p v-if="sunUp && status === 'live'" class="footnote sun-note">
          <span class="sun-dot" aria-hidden="true" />
          <span>{{ $t('qibla.sunCheck') }}</span>
        </p>
        <p v-else class="footnote">{{ $t('qibla.tip') }}</p>

        <!-- Floating cards: shown over the bottom of the page, never pushing the layout -->
        <div class="overlays">
          <!-- Permission / errors -->
          <transition name="card-pop">
            <div v-if="status === 'denied' && !deniedDismissed" class="hf-card action-card">
              <p>{{ $t('qibla.denied') }}</p>
              <ion-button fill="clear" color="carrot" size="small" @click.stop="deniedDismissed = true">
                {{ $t('qibla.dismiss') }}
              </ion-button>
            </div>
            <div v-else-if="locationFailed && qiblaBearing == null" class="hf-card action-card">
              <p>{{ $t('qibla.locationError') }}</p>
              <ion-button expand="block" color="carrot" @click="locate">
                {{ $t('qibla.retry') }}
              </ion-button>
            </div>
          </transition>

          <!-- Calibration -->
          <transition name="card-pop">
            <div v-if="needsCalibration && !calibrationDismissed" class="hf-card calibrate-card">
              <div class="figure8" aria-hidden="true">
                <svg viewBox="0 0 120 60">
                  <path class="f8-path" d="M60 30 C 80 0, 115 0, 115 30 S 80 60, 60 30 S 5 0, 5 30 S 40 60, 60 30 Z" />
                  <g class="f8-phone">
                    <rect x="-7" y="-12" width="14" height="24" rx="3" />
                    <rect x="-4" y="-8" width="8" height="14" rx="1" class="f8-screen" />
                  </g>
                </svg>
              </div>
              <div class="calibrate-text">
                <strong>{{ $t('qibla.calibrateTitle') }}</strong>
                <span>{{ $t('qibla.calibrateBody') }}</span>
              </div>
              <ion-button fill="clear" color="carrot" size="small" @click="calibrationDismissed = true">
                {{ $t('qibla.dismiss') }}
              </ion-button>
            </div>
          </transition>
        </div>
      </div>
    </ion-content>

    <Teleport to="body">
      <QiblaArView
          v-if="arOpen && qiblaBearing != null"
          :qibla="qiblaBearing"
          :distance-km="distanceKm"
          :live="live"
          :sun="sun"
          :locale="locale"
          @close="closeAr"
      />
    </Teleport>
  </ion-page>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { IonButton, IonContent, IonHeader, IonIcon, IonPage, IonSpinner, onIonViewWillEnter, onIonViewWillLeave } from '@ionic/vue'
import { cameraOutline, refreshOutline } from 'ionicons/icons'
import { Geolocation } from '@capacitor/geolocation'
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics'

import AppHeader from '@/components/AppHeader.vue'
import QiblaCompass from '@/components/qibla/QiblaCompass.vue'
import QiblaArView from '@/components/qibla/QiblaArView.vue'
import { useQiblaCompass, needsMotionPermission } from '@/composables/useQiblaCompass'
import { useLocation } from '@/composables/useLocation'
import { ActivityLogService } from '@/services/ActivityLogService'
import { compassPoint, normalizeDeg } from '@/utils/qibla/geodesy'

const { t, locale } = useI18n()

const {
  status, qiblaBearing, distanceKm, declination, delta, aligned, sun, location,
  accuracyLevel, uncertainty, needsCalibration, live,
  setLocation, start, restart, stop,
} = useQiblaCompass()

const { userLocation, startWatching } = useLocation()

const locationFailed = ref(false)
const calibrationDismissed = ref(false)
const deniedDismissed = ref(false)
const manualHeading = ref(0)

const manualMode = computed(() => status.value === 'no-sensor' || status.value === 'denied')
const sunUp = computed(() => !!sun.value && sun.value.elevation > -0.5)

/* ---------------- per-frame readers for the dial ---------------- */

function readHeading(): number {
  if (manualMode.value) return manualHeading.value
  return live.heading
}
function readTilt() {
  return Number.isNaN(live.heading) ? null : live.tilt
}
function onManualRotate(d: number) {
  manualHeading.value = normalizeDeg(manualHeading.value + d)
}

/* ---------------- text ---------------- */

const nf = (digits: number) => new Intl.NumberFormat(locale.value, {
  minimumFractionDigits: digits, maximumFractionDigits: digits,
})

const bearingText = computed(() => qiblaBearing.value == null ? '' : nf(1).format(qiblaBearing.value))

const turn = computed(() => {
  const d = delta.value
  if (d == null) return null
  const deg = Math.round(Math.abs(d))
  if (deg < 1) return null
  return { dir: d > 0 ? 'right' as const : 'left' as const, deg }
})

const distanceText = computed(() => distanceKm.value == null ? '–' : `${nf(0).format(distanceKm.value)} km`)

const declinationText = computed(() => {
  const d = declination.value
  return `${nf(1).format(Math.abs(d))}° ${d >= 0 ? 'E' : 'W'}`
})

const accuracyText = computed(() => {
  const label = accuracyLevel.value === 'high' ? t('qibla.accHigh')
    : accuracyLevel.value === 'medium' ? t('qibla.accMedium') : t('qibla.accLow')
  return `${label} ±${Math.round(uncertainty.value)}°`
})

const locationText = computed(() => {
  const loc = location.value
  if (!loc) return '–'
  if (loc.source === 'gps' && loc.accuracy != null) {
    return t('qibla.locGps', { m: nf(0).format(Math.max(1, loc.accuracy)) })
  }
  return userLocation.value?.city || t('qibla.locCached')
})

/* ---------------- haptics ---------------- */

let lastBucket: number | null = null
let lastTickAt = 0
let lockTimer: ReturnType<typeof setTimeout> | null = null

function haptic(fn: () => Promise<void>) {
  fn().catch(() => { /* no haptics on this device */ })
}

// A soft "detent" every 5 degrees while closing in, like a physical dial
watch(delta, d => {
  if (status.value !== 'live' || d == null) { lastBucket = null; return }
  const abs = Math.abs(d)
  if (abs > 45) { lastBucket = null; return }
  const bucket = Math.floor(abs / 5)
  const now = performance.now()
  if (lastBucket !== null && bucket !== lastBucket && now - lastTickAt > 90 && !aligned.value) {
    lastTickAt = now
    haptic(() => Haptics.impact({ style: ImpactStyle.Light }))
  }
  lastBucket = bucket
})

watch(aligned, isAligned => {
  if (lockTimer) { clearTimeout(lockTimer); lockTimer = null }
  if (!isAligned || status.value !== 'live') return
  haptic(() => Haptics.impact({ style: ImpactStyle.Medium }))
  // Held steady: a confirming "lock" pulse
  lockTimer = setTimeout(() => {
    if (aligned.value) {
      haptic(() => Haptics.notification({ type: NotificationType.Success }))
      ActivityLogService.log('utility_qibla_aligned')
    }
  }, 1200)
})

watch(needsCalibration, v => { if (!v) calibrationDismissed.value = false })
watch(status, v => { if (v !== 'denied') deniedDismissed.value = false })

/* ---------------- location + sensors ---------------- */

async function locate() {
  locationFailed.value = false
  startWatching()
  try {
    const pos = await Geolocation.getCurrentPosition({ enableHighAccuracy: false, timeout: 10000, maximumAge: 120000 })
    setLocation({
      lat: pos.coords.latitude,
      lng: pos.coords.longitude,
      accuracy: pos.coords.accuracy,
      altitude: pos.coords.altitude,
      source: 'gps',
    })
  } catch (err) {
    console.warn('[Qibla] location error', err)
    if (!location.value) locationFailed.value = true
  }
}

// Later fixes from the shared watcher (e.g. after the user moves)
watch(userLocation, loc => {
  if (loc?.lat != null && loc?.lng != null && location.value?.source !== 'gps') {
    setLocation({ lat: loc.lat, lng: loc.lng, source: 'cached' })
  }
})

/* ---------------- refresh, tap-to-start, AR ---------------- */

const refreshing = ref(false)
const arOpen = ref(false)

// iOS fallback: if motion access was not granted on the way in, any tap starts it
function onPageTap() {
  if (status.value === 'needs-permission') start(true)
}

async function refreshCompass() {
  if (refreshing.value) return
  refreshing.value = true
  ActivityLogService.log('utility_qibla_refresh')
  haptic(() => Haptics.impact({ style: ImpactStyle.Light }))
  calibrationDismissed.value = false
  manualHeading.value = 0
  await Promise.all([restart(), locate(), new Promise(r => setTimeout(r, 700))])
  refreshing.value = false
}

async function openAr() {
  if (status.value !== 'live') await start(true)
  ActivityLogService.log('utility_qibla_ar_open')
  arOpen.value = true
}

function closeAr() {
  arOpen.value = false
}

onIonViewWillEnter(() => {
  ActivityLogService.log('utility_qibla_open')
  calibrationDismissed.value = false

  if (userLocation.value?.lat != null && userLocation.value?.lng != null) {
    setLocation({ lat: userLocation.value.lat, lng: userLocation.value.lng, source: 'cached' })
  }
  locate()

  // Android/web start straight away; iOS tries silently (works if allowed before)
  start(!needsMotionPermission())
})

onIonViewWillLeave(() => {
  arOpen.value = false
  if (lockTimer) { clearTimeout(lockTimer); lockTimer = null }
  stop()
})
</script>

<style scoped>
/*
 * One fixed screen, like a real compass: no scrolling. Everything has a fixed
 * height except the dial, which takes what is left (container query), so it
 * shrinks on short phones and grows on tall ones.
 */
.qibla-page {
  --padding-start: 0;
  --padding-end: 0;
  --padding-top: 0;
  --padding-bottom: 0;
}

.qibla-wrap {
  position: relative;
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  max-width: 460px;
  margin: 0 auto;
  padding: 4px 16px calc(12px + var(--ion-safe-area-bottom, 0px));
  box-sizing: border-box;
  overflow: hidden;
  overscroll-behavior: none;
}

.dial-slot {
  flex: 1 1 auto;
  min-height: 0;
  width: 100%;
  display: grid;
  place-items: center;
  container-type: size;
  padding: 4px 0;
  box-sizing: border-box;
}

/* The dial reads its size from --qc-size; cq units fall back to vh on old WebViews */
.dial-slot { --qc-size: min(80vw, 340px, 38vh); }
@supports (width: 1cqh) {
  .dial-slot > * { --qc-size: min(92cqw, 98cqh, 380px); }
}

/* ---------- guidance ---------- */
.guide {
  flex: 0 0 auto;
  min-height: 48px;
  display: flex;
  align-items: center;
  justify-content: center;
  text-align: center;
}

.guide-title {
  font-size: 20px;
  font-weight: 800;
  letter-spacing: -0.2px;
}

.guide-aligned .guide-title {
  color: var(--ion-color-carrot);
  display: inline-block;
  animation: pop 0.45s cubic-bezier(0.3, 1.6, 0.5, 1);
}

.guide-turn {
  display: flex;
  align-items: center;
  gap: 10px;
}

.chevrons {
  display: inline-flex;
  font-size: 24px;
  font-weight: 800;
  color: var(--ion-color-carrot);
  line-height: 1;
}
.chevrons i {
  font-style: normal;
  opacity: 0.2;
  animation: chevron 1.1s ease-in-out infinite;
}
.guide-turn.right .chevrons i:nth-child(2) { animation-delay: 0.15s; }
.guide-turn.right .chevrons i:nth-child(3) { animation-delay: 0.3s; }
.guide-turn.left .chevrons i:nth-child(2) { animation-delay: 0.15s; }
.guide-turn.left .chevrons i:nth-child(1) { animation-delay: 0.3s; }

@keyframes chevron {
  0%, 100% { opacity: 0.2; }
  40% { opacity: 1; }
}

@keyframes pop {
  0% { transform: scale(0.7); opacity: 0; }
  100% { transform: none; opacity: 1; }
}

.guide-sub {
  font-size: 14px;
  color: var(--ion-color-medium);
  max-width: 320px;
}

.loading-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.guide-swap-enter-active, .guide-swap-leave-active { transition: opacity 0.18s ease, transform 0.18s ease; }
.guide-swap-enter-from { opacity: 0; transform: translateY(6px); }
.guide-swap-leave-to { opacity: 0; transform: translateY(-6px); }

/* ---------- readout ---------- */
.readout {
  flex: 0 0 auto;
  margin-top: 2px;
  text-align: center;
  animation: rise 0.5s 0.15s both cubic-bezier(0.2, 0.8, 0.3, 1);
}

.bearing {
  display: flex;
  align-items: baseline;
  justify-content: center;
  gap: 2px;
  font-variant-numeric: tabular-nums;
}

.bearing-num { font-size: 40px; font-weight: 800; letter-spacing: -1px; line-height: 1; }
.bearing-unit { font-size: 28px; font-weight: 700; }
.bearing-point {
  margin-left: 10px;
  font-size: 15px;
  font-weight: 800;
  padding: 3px 9px;
  border-radius: 999px;
  background: var(--ion-color-carrot);
  color: var(--ion-color-carrot-contrast);
  align-self: center;
}

.bearing-caption {
  margin-top: 4px;
  font-size: 13px;
  color: var(--ion-color-medium);
}

/* ---------- actions ---------- */
.actions {
  flex: 0 0 auto;
  display: flex;
  gap: 10px;
  margin-top: 12px;
  animation: rise 0.45s 0.2s both cubic-bezier(0.2, 0.8, 0.3, 1);
}

.action-btn {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 10px 16px;
  border-radius: 999px;
  font-size: 14px;
  font-weight: 700;
  font-family: inherit;
  color: var(--ion-text-color);
  background: var(--card-bg);
  border: 1px solid var(--card-border);
  box-shadow: var(--card-shadow);
  transition: transform 0.15s ease;
}
.action-btn:active { transform: scale(0.95); }
.action-btn ion-icon { font-size: 18px; }
.action-btn.primary {
  background: var(--ion-color-carrot);
  color: var(--ion-color-carrot-contrast);
  border-color: transparent;
}
.action-btn.spinning ion-icon { animation: spin360 0.7s linear infinite; }
@keyframes spin360 { to { transform: rotate(360deg); } }

.guide-tap { display: flex; align-items: center; gap: 8px; font-weight: 600; color: var(--ion-text-color); }
.tap-dot {
  width: 10px; height: 10px; border-radius: 50%;
  background: var(--ion-color-carrot);
  animation: tap-pulse 1.4s ease-in-out infinite;
}
@keyframes tap-pulse {
  0%, 100% { box-shadow: 0 0 0 0 rgba(var(--ion-color-carrot-rgb), 0.6); }
  50% { box-shadow: 0 0 0 8px rgba(var(--ion-color-carrot-rgb), 0); }
}

/* ---------- cards ---------- */
.overlays {
  position: absolute;
  left: 12px;
  right: 12px;
  bottom: calc(12px + var(--ion-safe-area-bottom, 0px));
  display: flex;
  flex-direction: column;
  gap: 8px;
  z-index: 5;
  pointer-events: none;
}

.hf-card {
  width: 100%;
  box-sizing: border-box;
  padding: 12px 14px;
  border-radius: 16px;
  background: var(--card-bg);
  border: 1px solid var(--card-border);
  box-shadow: 0 8px 28px rgba(0, 0, 0, 0.18);
  pointer-events: auto;
}

.action-card p {
  margin: 0 0 6px;
  font-size: 14px;
  color: var(--ion-color-medium);
  text-align: center;
}

.calibrate-card {
  display: flex;
  align-items: center;
  gap: 12px;
  border-color: rgba(var(--ion-color-carrot-rgb), 0.35);
}

.calibrate-text { display: flex; flex-direction: column; gap: 2px; flex: 1; font-size: 13px; }
.calibrate-text strong { font-size: 14px; }
.calibrate-text span { color: var(--ion-color-medium); }

.figure8 { width: 84px; flex-shrink: 0; }
.figure8 svg { width: 100%; overflow: visible; }
.f8-path { fill: none; stroke: rgba(var(--ion-color-carrot-rgb), 0.35); stroke-width: 2; stroke-dasharray: 4 4; }
.f8-phone {
  offset-path: path('M60 30 C 80 0, 115 0, 115 30 S 80 60, 60 30 S 5 0, 5 30 S 40 60, 60 30 Z');
  offset-rotate: auto 90deg;
  animation: f8 2.6s linear infinite;
}
.f8-phone rect { fill: var(--ion-text-color, #111); }
.f8-phone .f8-screen { fill: var(--ion-color-carrot); }
@keyframes f8 { from { offset-distance: 0%; } to { offset-distance: 100%; } }

.card-pop-enter-active { transition: opacity 0.3s ease, transform 0.35s cubic-bezier(0.3, 1.4, 0.5, 1); }
.card-pop-leave-active { transition: opacity 0.2s ease, transform 0.2s ease; }
.card-pop-enter-from, .card-pop-leave-to { opacity: 0; transform: translateY(10px) scale(0.97); }

/* ---------- stats ---------- */
.stats {
  flex: 0 0 auto;
  width: 100%;
  margin-top: 12px;
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}

.stat {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  padding: 8px 12px;
  border-radius: 14px;
  background: var(--card-bg);
  border: 1px solid var(--card-border);
  box-shadow: var(--card-shadow);
  animation: rise 0.45s both cubic-bezier(0.2, 0.8, 0.3, 1);
  animation-delay: calc(0.25s + var(--i) * 0.07s);
}

.stat-label {
  font-size: 10px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  color: var(--ion-color-medium);
}

.stat-value {
  font-size: 14px;
  white-space: nowrap;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  display: flex;
  align-items: center;
  gap: 6px;
}

.acc-bars { display: inline-flex; align-items: flex-end; gap: 2px; height: 12px; }
.acc-bars i { width: 4px; border-radius: 1px; background: var(--ion-color-medium); opacity: 0.3; transition: opacity 0.3s ease; }
.acc-bars i:nth-child(1) { height: 5px; }
.acc-bars i:nth-child(2) { height: 8px; }
.acc-bars i:nth-child(3) { height: 12px; }
.acc-bars i.on { opacity: 1; background: var(--ion-color-carrot); }

@keyframes rise {
  from { opacity: 0; transform: translateY(12px); }
  to { opacity: 1; transform: none; }
}

/* ---------- footnotes ---------- */
.footnote {
  flex: 0 0 auto;
  margin: 8px 4px 0;
  font-size: 11.5px;
  line-height: 1.4;
  color: var(--ion-color-medium);
  text-align: center;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.sun-note { display: flex; gap: 8px; align-items: flex-start; text-align: left; }
.sun-note > span:last-child {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.sun-dot {
  flex-shrink: 0;
  width: 10px;
  height: 10px;
  margin-top: 3px;
  border-radius: 50%;
  background: var(--ion-color-carrot-tint);
}

/* Short screens (iPhone SE, small Androids): give the height to the dial */
@media (max-height: 720px) {
  .guide { min-height: 40px; }
  .guide-title { font-size: 18px; }
  .bearing-num { font-size: 32px; }
  .bearing-unit { font-size: 22px; }
  .bearing-caption { display: none; }
  .actions { margin-top: 8px; }
  .action-btn { padding: 8px 14px; font-size: 13px; }
  .stats { margin-top: 8px; gap: 6px; }
  .stat { padding: 6px 10px; }
  .footnote { display: none; }
}

@media (prefers-reduced-motion: reduce) {
  .chevrons i, .f8-phone, .stat, .readout, .guide-aligned .guide-title { animation: none; opacity: 1; }
}
</style>
