<template>
  <ion-modal :is-open="open" class="route-modal" @didPresent="setup" @didDismiss="teardown(); $emit('close')">
    <div class="route">
      <header>
        <strong>{{ title }}</strong>
        <button type="button" :aria-label="$t('planner.close')" @click="$emit('close')"><ion-icon :icon="close" /></button>
      </header>

      <div class="days">
        <button v-for="d in days" :key="d" type="button" :class="{ on: leg?.day === d }" @click="jumpToDay(d)">
          {{ $t('planner.day', { n: d }) }}
        </button>
      </div>

      <div class="stage">
        <div ref="mapEl" class="map" />
        <p v-if="failed" class="failed">{{ $t('planner.route.mapError') }}</p>
      </div>

      <div v-if="leg" class="card" aria-live="polite">
        <p class="mode">
          <ion-icon :icon="ICONS[leg.mode]" />
          {{ $t(`planner.route.mode.${leg.mode}`) }} · {{ formatTime(leg.depart) }} → {{ formatTime(leg.arrive) }}
        </p>
        <p class="from">{{ label(leg.from) }}</p>
        <div class="to">
          <span>
            <strong>{{ label(leg.to) }}</strong>
            <small v-if="photo?.credit">{{ $t('planner.photoBy', { name: photo.credit }) }}</small>
          </span>
        </div>
        <p class="note">{{ $t('planner.route.note') }}</p>
        <div class="controls">
          <button type="button" :aria-label="$t('planner.route.previous')" :disabled="index === 0" @click="step(-1)"><ion-icon :icon="playSkipBack" /></button>
          <button type="button" class="main" :aria-label="playing ? $t('planner.route.pause') : $t('planner.route.play')" @click="togglePlay">
            <ion-icon :icon="playing ? pause : play" />
          </button>
          <button type="button" :aria-label="$t('planner.route.next')" :disabled="index === legs.length - 1" @click="step(1)"><ion-icon :icon="playSkipForward" /></button>
          <span>{{ index + 1 }} / {{ legs.length }}</span>
        </div>
        <div class="speeds" role="group" :aria-label="$t('planner.route.speed')">
          <span>{{ $t('planner.route.speed') }}</span>
          <button v-for="n in SPEEDS" :key="n" type="button" :class="{ on: speed === n }" :aria-pressed="speed === n" @click="setSpeed(n)">{{ n }}x</button>
        </div>
      </div>
    </div>
  </ion-modal>
</template>

<script setup lang="ts">
import { computed, onUnmounted, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { IonIcon, IonModal } from '@ionic/vue'
import { bus, car, close, pause, play, playSkipBack, playSkipForward, train, walk } from 'ionicons/icons'
import mapsLoader from '@/plugins/googleMapsLoader'
import { formatTime, type Plan } from '@/utils/tripPlanner'
import { photoFor } from '@/utils/tripPhotos'
import { routeLegs, type Mode, type Point, type RoutePoint } from '@/utils/tripRoute'

const MAP_ID = 'a40f1ec0ad0afbbb12694f19'
// At 1x a move takes 2.2 s and a stop 1.4 s; the traveller picks how much faster.
const MOVE_MS = 2200
const REST_MS = 1400
const SPEEDS = [3, 5, 8]
const CARROT = '#E67E22'
const ICONS: Record<Mode, string> = { walk, transit: bus, airportMrt: train, car, hsr: train, train, bus }

const props = defineProps<{ open: boolean; plan: Plan; title: string }>()
defineEmits<{ close: [] }>()
const { t } = useI18n()

const legs = computed(() => routeLegs(props.plan))
const days = computed(() => [...new Set(legs.value.map((l) => l.day))])
const index = ref(0)
const playing = ref(false)
const speed = ref(8)
const failed = ref(false)
const mapEl = ref<HTMLElement | null>(null)
const leg = computed(() => legs.value[index.value])
const photo = computed(() => (leg.value?.to.stop?.place ? photoFor(leg.value.to.stop.place) : null))
const label = (p: RoutePoint) => (p.fixed ? t(`planner.route.${p.fixed}`) : p.name ?? p.stop?.place?.name ?? '')

const map = shallowRef<google.maps.Map | null>(null)
let lines: google.maps.Polyline[] = []
let pins: google.maps.marker.AdvancedMarkerElement[] = []
let traveller: google.maps.marker.AdvancedMarkerElement | null = null
let frame = 0
let timer: ReturnType<typeof setTimeout> | undefined

// People who ask for less motion step through the route themselves.
const still = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

const halt = () => {
  cancelAnimationFrame(frame)
  clearTimeout(timer)
}

function dot(text: string, big = false) {
  const el = document.createElement('div')
  const size = big ? 30 : 24
  el.textContent = text
  el.style.cssText = `width:${size}px;height:${size}px;border-radius:99px;display:flex;align-items:center;justify-content:center;`
    + `font:700 12px sans-serif;color:#000;background:${big ? '#fff' : CARROT};border:${big ? `4px solid ${CARROT}` : '2px solid #fff'};`
    + 'box-shadow:0 2px 6px rgba(0,0,0,.35);transform:translateY(50%)'
  return el
}

/** The destination's pin, with its name and arrival time in a small bubble above it. */
function bubble(time: string, name: string, number: string, image?: string) {
  const el = document.createElement('div')
  el.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:3px;transform:translateY(12px)'
  const box = document.createElement('div')
  box.style.cssText = 'max-width:200px;padding:5px 9px;border-radius:10px;background:#fff;color:#000;'
    + 'font:600 12px sans-serif;line-height:1.3;text-align:center;box-shadow:0 2px 8px rgba(0,0,0,.35)'
  const clock = document.createElement('b')
  clock.textContent = time
  clock.style.cssText = 'display:block;color:#a85a12'
  if (image) {
    // Width is fixed and height follows the photo, so it is never stretched.
    const picture = document.createElement('img')
    picture.src = image
    picture.alt = ''
    picture.style.cssText = 'display:block;width:150px;height:auto;max-height:120px;object-fit:contain;border-radius:7px;margin:0 auto 4px'
    box.append(picture)
  }
  box.append(clock, name)
  const mark = dot(number)
  mark.style.transform = 'none'
  el.append(box, mark)
  return el
}

const line = (path: Point[], done: boolean) => new google.maps.Polyline({
  map: map.value, path, strokeColor: CARROT, strokeOpacity: done ? 0.45 : 1, strokeWeight: done ? 4 : 6,
})

/** Draw what is behind the traveller, then move along the current leg. */
function show(i: number) {
  halt()
  index.value = Math.max(0, Math.min(i, legs.value.length - 1))
  const current = leg.value
  if (!map.value || !current) return
  lines.forEach((l) => l.setMap(null))
  pins.forEach((p) => (p.map = null))

  // Only this day's moves stay on the map, so it remains readable.
  const earlier = legs.value.slice(0, index.value).filter((l) => l.day === current.day)
  lines = earlier.map((l) => line([l.from, l.to], true))
  pins = [...earlier.map((l) => l.from), current.from].map((p) => new google.maps.marker.AdvancedMarkerElement({
    map: map.value, position: p, title: label(p), content: dot(''),
  }))
  pins.push(new google.maps.marker.AdvancedMarkerElement({
    map: map.value, position: current.to, title: label(current.to), zIndex: 1100,
    content: bubble(formatTime(current.arrive), label(current.to), String(index.value + 1), photo.value?.src),
  }))

  const bounds = new google.maps.LatLngBounds()
  bounds.extend(current.from)
  bounds.extend(current.to)
  map.value.fitBounds(bounds, { top: photo.value ? 190 : 100, bottom: 40, left: 90, right: 90 })

  const moving = line([current.from, current.from], false)
  lines.push(moving)
  traveller!.map = map.value
  const started = performance.now()
  const duration = playing.value ? MOVE_MS / speed.value : 0
  const tick = (now: number) => {
    const k = duration ? Math.min(1, (now - started) / duration) : 1
    const at = {
      lat: current.from.lat + (current.to.lat - current.from.lat) * k,
      lng: current.from.lng + (current.to.lng - current.from.lng) * k,
    }
    moving.setPath([current.from, at])
    traveller!.position = at
    if (k < 1) frame = requestAnimationFrame(tick)
    else if (playing.value) {
      if (index.value === legs.value.length - 1) playing.value = false
      else timer = setTimeout(() => show(index.value + 1), REST_MS / speed.value)
    }
  }
  frame = requestAnimationFrame(tick)
}

function togglePlay() {
  playing.value = !playing.value
  if (!playing.value) return halt()
  show(index.value === legs.value.length - 1 ? 0 : index.value)
}

// Takes effect at once: the current move starts again at the new pace.
function setSpeed(value: number) {
  speed.value = value
  if (playing.value) show(index.value)
}

function step(by: number) {
  playing.value = false
  show(index.value + by)
}

function jumpToDay(day: number) {
  show(legs.value.findIndex((l) => l.day === day))
}

async function setup() {
  failed.value = false
  index.value = 0
  try {
    const [{ Map }] = await Promise.all([mapsLoader.importLibrary('maps'), mapsLoader.importLibrary('marker')])
    if (!mapEl.value) return
    map.value = new Map(mapEl.value, {
      center: legs.value[0]?.from, zoom: 11, mapId: MAP_ID, disableDefaultUI: true, gestureHandling: 'greedy',
    })
    traveller = new google.maps.marker.AdvancedMarkerElement({ content: dot('', true), zIndex: 1000 })
    playing.value = !still()
    show(0)
  } catch (err) {
    console.warn('[trip route] could not load the map', err)
    failed.value = true
  }
}

function teardown() {
  halt()
  playing.value = false
  lines = []
  pins = []
  traveller = null
  map.value = null
}

onUnmounted(teardown)
</script>

<style scoped>
.route-modal { --width: min(480px, 100vw); --height: min(820px, 100vh); }
.route { height: 100%; display: flex; flex-direction: column; background: var(--ion-card-background, var(--ion-background-color, #fff)); color: var(--ion-text-color); }
header { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: calc(10px + var(--ion-safe-area-top, 0px)) 14px 8px; }
button { font: inherit; border: 1px solid var(--ion-border-color, rgba(128,128,128,.3)); background: transparent; color: inherit; border-radius: 99px; display: inline-flex; align-items: center; justify-content: center; }
header button, .controls button { width: 40px; height: 40px; font-size: 18px; flex: none; }
.days { display: flex; gap: 8px; overflow-x: auto; padding: 0 14px 8px; }
.days button { padding: 6px 14px; font-size: 13px; font-weight: 700; white-space: nowrap; }
.days button.on, .speeds button.on, .controls button.main { background: var(--ion-color-carrot); border-color: var(--ion-color-carrot); color: #000; }
.stage { position: relative; flex: 1; min-height: 240px; }
.map { position: absolute; inset: 0; }
.failed { position: relative; margin: 24px; text-align: center; }
.card { padding: 12px 16px calc(12px + var(--ion-safe-area-bottom, 0px)); }
.card p { margin: 0; }
.mode { display: flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 700; color: var(--ion-color-carrot); }
.from { font-size: 12px; color: var(--ion-color-medium); margin-top: 6px !important; }
.to { display: flex; align-items: center; gap: 10px; min-height: 56px; }
.to span { display: flex; flex-direction: column; }
.to strong { font-size: 17px; }
.to small, .note { font-size: 11px; color: var(--ion-color-medium); }
.controls { display: flex; align-items: center; gap: 10px; margin-top: 10px; }
.speeds { display: flex; align-items: center; gap: 8px; margin-top: 10px; font-size: 13px; color: var(--ion-color-medium); }
.speeds button { padding: 6px 16px; font-size: 13px; font-weight: 700; }
.speeds button:not(.on) { color: var(--ion-text-color); }
.controls button:disabled { opacity: .35; }
.controls span { margin-left: auto; font-size: 13px; color: var(--ion-color-medium); }
</style>
