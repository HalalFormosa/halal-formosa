<template>
  <ion-page>
    <ion-header class="ion-no-border">
      <app-header :title="$t('planner.title')" :icon="compassOutline" showBack @back="goBack" />
    </ion-header>

    <ion-content class="ion-padding">
      <div class="planner">
        <template v-if="step !== 'result'">
          <div class="progress" aria-hidden="true">
            <span v-for="(s, i) in steps" :key="s" :class="{ done: i <= index }" />
          </div>
          <p class="eyebrow">{{ $t('planner.step', { n: index + 1, total: steps.length }) }}</p>
          <h1>{{ $t(`planner.q.${step}`) }}</h1>
          <p class="hint">{{ $t(`planner.hint.${step}`) }}</p>

          <div v-if="step === 'date'" class="options">
            <div class="pair">
              <div class="field">
                {{ $t('planner.arrivalDate') }}
                <button type="button" class="date" @click="picking = 'arrivalDate'">{{ showDate(answers.arrivalDate) }}<ion-icon :icon="calendarOutline" /></button>
              </div>
              <label class="field">{{ $t('planner.arrivalTime') }}<input v-model="answers.arrival" type="time" /></label>
            </div>
            <div v-if="!answers.layover" class="pair">
              <div class="field">
                {{ $t('planner.departureDate') }}
                <button type="button" class="date" @click="picking = 'departureDate'">{{ showDate(answers.departureDate) }}<ion-icon :icon="calendarOutline" /></button>
              </div>
              <label class="field">{{ $t('planner.departureTime') }}<input v-model="answers.departure" type="time" /></label>
            </div>
            <label v-else class="field">{{ $t('planner.nextFlight') }}<input v-model="answers.departure" type="time" /></label>
            <p v-if="duration" class="notice"><strong>{{ $t('planner.duration', duration) }}</strong></p>
            <p v-if="wrongOrder" class="notice">{{ $t('planner.dateOrder') }}</p>
            <p v-if="answers.layover" class="notice">{{ $t('planner.entryNote') }}</p>
          </div>

          <div v-else class="options">
            <button
                v-for="o in options" :key="String(o.value)" type="button"
                :class="['option', { on: o.on }]" :aria-pressed="o.on" :disabled="o.disabled"
                @click="o.choose()"
            >
              <span><strong>{{ o.label }}</strong><small v-if="o.sub">{{ o.sub }}</small></span>
              <ion-icon v-if="o.on" :icon="checkmarkCircle" />
            </button>
          </div>

          <ion-button expand="block" shape="round" color="carrot" class="next" :disabled="!canContinue" @click="next">
            {{ index === steps.length - 1 ? $t('planner.build') : $t('planner.next') }}
          </ion-button>
        </template>

        <template v-else>
          <div v-if="loading" class="center"><ion-spinner /></div>

          <div v-else-if="failed" class="center">
            <p>{{ $t('planner.loadError') }}</p>
            <ion-button color="carrot" shape="round" @click="load">{{ $t('planner.retry') }}</ion-button>
          </div>

          <template v-else-if="plan">
            <h1>{{ heading }}</h1>
            <p class="hint">{{ $t('planner.estimate') }}</p>
            <p v-if="plan.totalDays > plan.days.length && plan.kind === 'trip'" class="notice">
              {{ $t('planner.longStay', { n: plan.days.length }) }}
            </p>
            <p v-if="plan.stayAtAirport" class="notice">{{ $t('planner.stayAtAirport') }}</p>
            <p v-if="plan.skippedEvents.length" class="notice">
              {{ $t('planner.skippedEvents', { events: plan.skippedEvents.map(e => e.title).join(', ') }) }}
            </p>
            <p v-if="plan.skippedMust.length" class="notice">
              {{ $t('planner.skipped', { places: plan.skippedMust.map(p => p.name).join(', ') }) }}
            </p>

            <ion-button v-if="!plan.stayAtAirport" expand="block" shape="round" color="carrot" @click="previewing = true">
              <ion-icon slot="start" :icon="mapOutline" />{{ $t('planner.route.open') }}
            </ion-button>

            <section v-for="(day, d) in plan.days" :key="d">
              <h2 v-if="plan.days.length > 1">{{ $t('planner.day', { n: d + 1 }) }}</h2>
              <component
                  :is="stop.kind === 'attraction' ? 'button' : detailPath(stop) ? 'router-link' : 'div'"
                  v-for="(stop, i) in day" :key="i" class="stop"
                  v-bind="stop.kind === 'attraction' ? { type: 'button' } : { to: detailPath(stop) }"
                  @click="stop.kind === 'attraction' && (shown = stop.place!)"
              >
                <span class="time">
                  {{ formatTime(stop.start) }}<template v-if="stop.end !== undefined"><br />{{ formatTime(stop.end) }}</template>
                </span>
                <span class="what">
                  <strong>{{ stop.place ? stop.place.name : $t(`planner.kind.${stop.kind}`) }}</strong>
                  <span v-if="stop.place?.gold" class="gold">★ Gold Partner</span>
                  <small v-if="stop.kind === 'stay'">{{ $t('planner.kind.stay') }}</small>
                  <small v-else-if="stop.kind === 'event'">{{ $t('planner.kind.event') }}</small>
                  <small v-else-if="stop.place && stop.place.type !== 'curated'">{{ stop.place.type }}</small>
                  <small v-for="p in stop.prayerTimes" :key="p.name" class="due">
                    {{ $t(`home.prayers.${p.name}`) }} {{ p.time }}
                  </small>
                  <small v-if="stop.noMeal" class="check">{{ $t('planner.noMeal') }}</small>
                  <small v-if="stop.prayer">
                    {{ $t('planner.prayer', { name: stop.prayer.place.name, km: stop.prayer.km.toFixed(1) }) }}
                  </small>
                  <small v-if="stop.hoursUnknown" class="check">{{ $t('planner.checkHours') }}</small>
                </span>
              </component>
              <ion-button v-if="mapsRouteUrl(day)" expand="block" fill="outline" shape="round" color="carrot" @click="openRoute(day)">
                {{ $t('planner.openRoute') }}
              </ion-button>
            </section>

            <ion-button expand="block" fill="clear" color="medium" @click="restart">{{ $t('planner.startAgain') }}</ion-button>
          </template>
        </template>
      </div>

      <trip-route-map v-if="plan" :open="previewing" :plan="plan" :title="heading" @close="previewing = false" />

      <!-- A destination: photo, what it is, map -->
      <ion-modal :is-open="shown !== null" class="place-modal" @didDismiss="shown = null">
        <div v-if="shown" class="place">
          <img v-if="photo" :src="photo.src" :alt="shown.name" />
          <p v-else class="no-photo">{{ $t('planner.noPhoto') }}</p>
          <small v-if="photo?.credit" class="credit">
            {{ $t('planner.photoBy', { name: photo.credit }) }}<template v-if="photo.illustrative"> · {{ $t('planner.illustrative') }}</template>
          </small>
          <h2>{{ shown.name }}</h2>
          <p>{{ about(shown.id) }}</p>
          <ion-button expand="block" shape="round" fill="outline" color="carrot" @click="openMap(shown)">
            {{ $t('planner.openMap') }}
          </ion-button>
          <ion-button v-if="step === 'must'" expand="block" shape="round" color="carrot" @click="chooseShown">
            {{ answers.mustIds.includes(shown.id) ? $t('planner.removeMust') : $t('planner.addMust') }}
          </ion-button>
          <ion-button v-if="typeof shown.id === 'number'" expand="block" fill="clear" color="carrot" @click="openPlacePage(shown.id)">
            {{ $t('planner.openPlace') }}
          </ion-button>
          <ion-button expand="block" fill="clear" color="medium" @click="shown = null">{{ $t('planner.close') }}</ion-button>
        </div>
      </ion-modal>

      <!-- Calendar pop-up for both dates -->
      <ion-modal :is-open="picking !== null" class="date-modal" @didDismiss="picking = null">
        <ion-datetime
            v-if="picking"
            color="carrot"
            presentation="date"
            :locale="dateLocale"
            :min="picking === 'departureDate' && answers.arrivalDate ? answers.arrivalDate : today"
            :value="answers[picking] || undefined"
            @ionChange="chooseDate"
        />
      </ion-modal>
    </ion-content>
  </ion-page>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { IonButton, IonContent, IonDatetime, IonHeader, IonIcon, IonModal, IonPage, IonSpinner } from '@ionic/vue'
import { calendarOutline, checkmarkCircle, compassOutline, mapOutline } from 'ionicons/icons'
import { Browser } from '@capacitor/browser'
import AppHeader from '@/components/AppHeader.vue'
import { supabase } from '@/plugins/supabaseClient'
import { usePrayerSettings } from '@/composables/usePrayerSettings'
import {
  attractionsFrom, buildPlan, fittingEvents, formatTime, inTaipei, mapsRouteUrl, stayMinutes,
  type Plan, type PlaceRow, type Stop, type Theme, type TripEvent,
} from '@/utils/tripPlanner'
import TripRouteMap from '@/components/TripRouteMap.vue'
import { photoFor } from '@/utils/tripPhotos'
import { EventsService } from '@/services/EventsService'
import type { EventListItem } from '@/types/Events'

type Step = 'kind' | 'date' | 'people' | 'style' | 'budget' | 'city' | 'themes' | 'must' | 'events' | 'result'

const { t, te, locale } = useI18n()
const { settings: prayerSettings } = usePrayerSettings()
const router = useRouter()

const fresh = () => ({
  layover: null as boolean | null, arrivalDate: '', arrival: '', departureDate: '', departure: '',
  people: '', style: '', budget: '', city: 'taipei',
  themes: [] as Theme[], mustIds: [] as Array<number | string>, eventIds: [] as string[],
})
const answers = reactive(fresh())
const step = ref<Step>('kind')
const rows = ref<PlaceRow[]>([])
const plan = ref<Plan | null>(null)
const loading = ref(false)
const failed = ref(false)
const today = new Date().toLocaleDateString('en-CA')

// A layover has one date: the next flight leaves that day, or the next if its time is earlier.
const departureDate = computed(() => {
  if (!answers.layover || !answers.arrivalDate) return answers.departureDate
  const day = new Date(`${answers.arrivalDate}T00:00:00Z`)
  if (answers.departure <= answers.arrival) day.setUTCDate(day.getUTCDate() + 1)
  return day.toISOString().slice(0, 10)
})
const times = computed(() => ({
  arrivalDate: answers.arrivalDate, arrival: answers.arrival,
  departureDate: departureDate.value, departure: answers.departure,
}))
const complete = computed(() => Object.values(times.value).every(Boolean))
// A stay that is not a layover ends on a later day.
const wrongOrder = computed(() => complete.value && !answers.layover
    && (departureDate.value <= answers.arrivalDate || stayMinutes(times.value) <= 0))

// Calendar pop-up: which date is being picked.
const picking = ref<'arrivalDate' | 'departureDate' | null>(null)
const dateLocale = computed(() => (locale.value === 'zh' ? 'zh-TW' : locale.value))
const showDate = (date: string) => date
    ? new Date(`${date}T00:00:00Z`).toLocaleDateString(dateLocale.value, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
    : t('planner.chooseDate')
function chooseDate(event: CustomEvent) {
  const value = event.detail.value
  if (picking.value && typeof value === 'string') answers[picking.value] = value.slice(0, 10)
  picking.value = null
}
const duration = computed(() => {
  if (answers.layover || !answers.arrivalDate || !answers.departureDate) return null
  const nights = Math.round((Date.parse(answers.departureDate) - Date.parse(answers.arrivalDate)) / 86_400_000)
  return nights > 0 ? { days: nights + 1, nights } : null
})

// The destination pop-up.
const shown = ref<PlaceRow | null>(null)
const about = (id: PlaceRow['id']) => {
  const key = `planner.about.p${id}`
  return te(key) ? t(key) : t('planner.noAbout')
}
const photo = computed(() => (shown.value ? photoFor(shown.value) : null))
const previewing = ref(false)
function chooseShown() {
  if (shown.value) toggle(answers.mustIds, shown.value.id)
  shown.value = null
}
function openMap(place: PlaceRow) {
  const query = `${place.name} ${place.lat},${place.lng}`
  Browser.open({ url: `https://www.google.com/maps/search/?${new URLSearchParams({ api: '1', query })}` })
}
function openPlacePage(id: number) {
  shown.value = null
  router.push(`/place/${id}`)
}

// Halal Formosa events held while the traveller is here. The question only shows when there are some.
const events = ref<TripEvent[]>([])
let eventsReady: Promise<void> = Promise.resolve()
const fitting = computed(() => complete.value && !wrongOrder.value
    ? fittingEvents({ ...times.value, layover: !!answers.layover, themes: [], mustIds: [] }, events.value)
    : [])
const picked = computed(() => fitting.value.filter((e) => answers.eventIds.includes(e.id)))
const details = new Map<string, EventListItem>()

async function fetchEvents() {
  events.value = []
  const { arrivalDate, departureDate: until } = times.value
  const [list] = await Promise.all([
    EventsService.listEvents({ from: `${arrivalDate}T00:00:00+08:00`, to: `${until}T23:59:59+08:00` }),
    rows.value.length ? null : fetchPlaces(),
  ])
  events.value = (list ?? []).flatMap((e) => {
    // Without its own map point, an event is placed at its venue if that is one of our Taipei places.
    const venue = rows.value.find((r) => r.id === e.location_id)
    const lat = e.lat ?? venue?.lat
    const lng = e.lng ?? venue?.lng
    if (lat == null || lng == null || !inTaipei({ id: e.id, name: e.title, type: '', lat, lng, address: venue?.address })) return []
    details.set(e.id, e)
    return [{
      id: e.id, title: e.title, startsAt: e.starts_at, endsAt: e.ends_at, lat, lng,
      address: venue?.address ?? e.venue_text,
      image: e.cover_path ? EventsService.coverUrl(e.cover_path) : null,
      halalFood: e.food === 'halal_certified' || e.food === 'muslim_owned',
    }]
  })
}

function eventSummary(e: TripEvent) {
  const info = details.get(e.id)!
  const at = (iso: string, options: Intl.DateTimeFormatOptions) =>
      new Date(iso).toLocaleString(dateLocale.value, { timeZone: 'Asia/Taipei', hourCycle: 'h23', ...options })
  const time = { hour: '2-digit', minute: '2-digit' } as const
  return [
    `${at(e.startsAt, { day: 'numeric', month: 'short', ...time })}–${at(e.endsAt, time)}`,
    info.venue_text, t(`events.audience.${info.audience}`), t(`events.food.${info.food}`), info.fee_text,
  ].filter(Boolean).join(' · ')
}

const steps = computed<Step[]>(() => {
  const list: Step[] = answers.layover
      ? ['kind', 'date', 'people', 'themes', 'must']
      : ['kind', 'date', 'people', 'style', 'budget', 'city', 'themes', 'must']
  return fitting.value.length ? [...list, 'events'] : list
})
const index = computed(() => steps.value.indexOf(step.value))

const single = (key: 'people' | 'style' | 'budget' | 'city', values: string[]) => values.map((value) => ({
  value, label: t(`planner.${key}.${value}`), sub: '', disabled: false,
  on: answers[key] === value, choose: () => { answers[key] = value },
}))

const toggle = <T>(list: T[], value: T) => {
  const at = list.indexOf(value)
  if (at === -1) list.push(value)
  else list.splice(at, 1)
}

const options = computed(() => {
  switch (step.value) {
    case 'kind':
      return [true, false].map((value) => ({
        value: String(value), label: t(`planner.visit.${value ? 'layover' : 'stay'}`),
        sub: t(`planner.visit.${value ? 'layoverSub' : 'staySub'}`), disabled: false,
        on: answers.layover === value, choose: () => { answers.layover = value },
      }))
    case 'people': return single('people', ['solo', 'small', 'van', 'minibus', 'bus'])
    case 'style': return single('style', ['backpacker', 'standard', 'luxury'])
    case 'budget': return single('budget', ['low', 'middle', 'high', 'unsure'])
    case 'city': return single('city', ['taipei'])
    case 'themes':
      return (['nature', 'culture', 'cityLights', 'staycation', 'mix'] as Theme[]).map((value) => ({
        value, label: t(`planner.theme.${value}`), sub: t(`planner.themeDesc.${value}`), disabled: false,
        on: answers.themes.includes(value), choose: () => toggle(answers.themes, value),
      }))
    case 'must':
      // The curated places and the first database sights, so the list stays short.
      return attractionsFrom(rows.value.filter(inTaipei)).slice(0, 12).map((a) => ({
        value: a.id, label: a.name, sub: about(a.id), disabled: false,
        on: answers.mustIds.includes(a.id), choose: () => { shown.value = a },
      }))
    case 'events':
      // Joining is optional: "No" is the answer until an event is picked.
      return [{
        value: 'none', label: t('planner.noEvents'), sub: '', disabled: false,
        on: !picked.value.length, choose: () => { answers.eventIds = [] },
      }, ...fitting.value.map((e) => ({
        value: e.id, label: e.title, sub: eventSummary(e), disabled: false,
        on: answers.eventIds.includes(e.id), choose: () => toggle(answers.eventIds, e.id),
      }))]
    default: return []
  }
})

const canContinue = computed(() => {
  switch (step.value) {
    case 'kind': return answers.layover !== null
    case 'date': return complete.value && !wrongOrder.value
    case 'people': return !!answers.people
    case 'style': return !!answers.style
    case 'budget': return !!answers.budget
    case 'themes': return answers.themes.length > 0
    default: return true
  }
})

const heading = computed(() => answers.layover
    ? t('planner.resultLayover', { from: answers.arrival, to: answers.departure })
    : t('planner.resultTrip', { n: plan.value?.totalDays ?? 0 }))

async function fetchPlaces() {
  // A box around Taipei keeps the query well under the row limit.
  const { data, error } = await supabase
      .from('locations')
      .select('id,name,lat,lng,address,opening_hours,has_prayer_room,image,location_types(name),partner:partners(partner_tier,is_active)')
      .eq('approved', true)
      .eq('is_archived', false)
      .gte('lat', 24.95).lte('lat', 25.22)
      .gte('lng', 121.44).lte('lng', 121.67)
  if (error) throw error
  rows.value = (data ?? []).map((p: any) => ({
    ...p,
    type: p.location_types?.name ?? '',
    gold: p.partner?.partner_tier === 'gold' && p.partner?.is_active !== false,
  }))
}

async function load() {
  loading.value = true
  failed.value = false
  try {
    if (!rows.value.length) await fetchPlaces()
    plan.value = buildPlan({
      ...times.value,
      layover: !!answers.layover,
      themes: answers.themes,
      mustIds: answers.mustIds,
      events: picked.value,
      prayerSettings: prayerSettings.value,
    }, rows.value)
  } catch (err) {
    console.warn('[trip planner] could not load places', err)
    failed.value = true
  } finally {
    loading.value = false
  }
}

async function next() {
  // Events are looked up as soon as the dates are known; wait for them before the last question.
  if (step.value === 'date') eventsReady = fetchEvents().catch((err) => console.warn('[trip planner] events', err))
  if (step.value === 'must') await eventsReady
  if (index.value === steps.value.length - 1) {
    step.value = 'result'
    await load()
    return
  }
  step.value = steps.value[index.value + 1]
  // The last question lists places; if this fails, the result screen offers a retry.
  if (step.value === 'must' && !rows.value.length) await fetchPlaces().catch(() => {})
}

function goBack() {
  if (step.value === 'result') step.value = steps.value[steps.value.length - 1]
  else if (index.value > 0) step.value = steps.value[index.value - 1]
  else router.push('/trip')
}

function restart() {
  Object.assign(answers, fresh())
  plan.value = null
  step.value = 'kind'
}

// Places and events from our database have a detail page.
const detailPath = (stop: Stop) => {
  if (!stop.place || stop.place.type === 'curated') return undefined
  return stop.kind === 'event' ? `/event/${String(stop.place.id).slice('event-'.length)}` : `/place/${stop.place.id}`
}

function openRoute(day: Stop[]) {
  const url = mapsRouteUrl(day)
  if (url) Browser.open({ url })
}
</script>

<style scoped>
.planner { max-width: 560px; margin: 0 auto; }
.progress { display: flex; gap: 4px; }
.progress span { flex: 1; height: 5px; border-radius: 9px; background: var(--ion-background-color-step-200, #e2e2e6); }
.progress span.done { background: var(--ion-color-carrot); }
.eyebrow { font-size: 12px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: var(--ion-color-carrot-shade); }
h1 { font-size: 26px; font-weight: 800; margin: 8px 0; }
h2 { font-size: 18px; font-weight: 700; }
.hint { font-size: 14px; color: var(--ion-color-medium); line-height: 1.45; }
.options { display: flex; flex-direction: column; gap: 10px; margin-top: 16px; }
.option, .stop { background: var(--ion-card-background, #fff); border: 2px solid var(--ion-border-color, rgba(128,128,128,.2)); border-radius: 16px; color: var(--ion-text-color); }
.option { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 56px; padding: 12px 16px; text-align: left; font: inherit; }
.option.on { border-color: var(--ion-color-carrot); }
.option ion-icon { font-size: 22px; color: var(--ion-color-carrot); }
.option span, .what { display: flex; flex-direction: column; gap: 3px; }
.option small, .what small { font-size: 12px; color: var(--ion-color-medium); }
.pair { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.field input { width: 100%; box-sizing: border-box; }
.field { display: flex; flex-direction: column; gap: 6px; font-size: 13px; font-weight: 600; }
.field input { font: inherit; padding: 13px; border-radius: 12px; border: 1px solid var(--ion-border-color, rgba(128,128,128,.3)); background: var(--ion-card-background, #fff); color: var(--ion-text-color); }
.date { display: flex; align-items: center; justify-content: space-between; gap: 8px; font: inherit; padding: 13px; border-radius: 12px; border: 1px solid var(--ion-border-color, rgba(128,128,128,.3)); background: var(--ion-card-background, #fff); color: var(--ion-text-color); }
.date ion-icon { font-size: 18px; color: var(--ion-color-carrot); }
.date-modal { --width: 340px; --height: 400px; --border-radius: 22px; }
.date-modal ion-datetime { --background: var(--ion-card-background, var(--ion-background-color, #fff)); width: 100%; height: 100%; }
.place-modal { --width: min(360px, 92vw); --height: min(620px, 88vh); --border-radius: 22px; }
.place { height: 100%; overflow-y: auto; padding: 16px; background: var(--ion-card-background, var(--ion-background-color, #fff)); color: var(--ion-text-color); }
.place img, .no-photo { display: block; width: 100%; aspect-ratio: 8 / 5; object-fit: cover; border-radius: 14px; }
.no-photo { display: flex; align-items: center; justify-content: center; margin: 0; border: 1px dashed var(--ion-border-color, rgba(128,128,128,.4)); color: var(--ion-color-medium); }
.credit { font-size: 11px; color: var(--ion-color-medium); }
.place p { font-size: 14px; line-height: 1.5; }
button.stop { width: 100%; font: inherit; text-align: left; border-style: solid; }
.next { margin-top: 24px; }
.stop { display: flex; gap: 12px; padding: 12px 14px; margin-bottom: 8px; border-width: 1px; text-decoration: none; }
.time { font-size: 13px; font-weight: 700; color: var(--ion-color-carrot-shade); min-width: 42px; }
.what small.check { font-weight: 600; }
.what small.due { font-weight: 700; color: var(--ion-color-carrot-shade); }
.gold { align-self: flex-start; font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 99px; border: 1px solid var(--ion-color-carrot); color: var(--ion-color-carrot); }
.notice { border: 2px solid var(--ion-color-carrot); border-radius: 16px; padding: 12px 14px; font-size: 14px; }
.center { text-align: center; padding-top: 48px; }
</style>
