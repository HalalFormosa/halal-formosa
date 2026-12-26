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

          <div v-else-if="step === 'city'" class="options">
            <div v-for="c in CITY_IDS" :key="c" class="city">
              <button type="button" :class="['option', { on: answers.cities.includes(c) }]" :aria-pressed="answers.cities.includes(c)" @click="toggleCity(c)">
                <span><strong>{{ $t(`planner.city.${c}`) }}</strong><small>{{ $t(`planner.citySub.${c}`) }}</small></span>
                <ion-icon v-if="answers.cities.includes(c)" :icon="checkmarkCircle" />
              </button>
              <div v-if="answers.cities.length > 1 && answers.cities.includes(c)" class="nights">
                <button type="button" :aria-label="$t('planner.fewerNights')" :disabled="answers.nights[c] <= 1" @click="answers.nights[c]--">−</button>
                <span>{{ $t('planner.nights', { n: answers.nights[c] }) }}</span>
                <button type="button" :aria-label="$t('planner.moreNights')" :disabled="nightsUsed >= totalNights" @click="answers.nights[c]++">+</button>
              </div>
            </div>
            <p :class="['notice', { ok: nightsUsed === totalNights }]" aria-live="polite">{{ $t('planner.nightsUsed', { used: nightsUsed, total: totalNights }) }}</p>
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
            <p v-if="plan.farFromAirport" class="notice">{{ $t('planner.farFromAirport') }}</p>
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

            <div v-if="!answers.layover && answers.style" class="package">
              <h2>{{ $t('planner.includes.title', { style: $t(`planner.style.${answers.style}`) }) }}</h2>
              <p>{{ $t(`planner.style.${answers.style}Sub`) }}</p>
              <p class="small">{{ $t('planner.includes.note') }}</p>
            </div>

            <div v-if="vehicle" class="package">
              <h2>{{ $t('planner.vehicle.title') }}</h2>
              <p><strong>{{ $t(`planner.vehicle.${vehicle}`) }}</strong> · {{ $t('planner.vehicle.days', { n: plan.days.length }) }}</p>
              <p v-if="vehicle === 'bigBus' || vehicle === 'bigBuses'" class="small">{{ $t('planner.vehicle.seats', { n: BIG_BUS_SEATS }) }}</p>
              <p class="small">{{ $t('planner.vehicle.note') }}</p>
            </div>

            <div v-if="meals" class="package">
              <h2>{{ $t('planner.package.meals') }}</h2>
              <p>{{ $t('planner.package.mealsTotal', meals.count) }}<template v-if="meals.portions">. {{ $t('planner.package.portions', { n: meals.portions }) }}</template></p>
              <table>
                <tr><th /><th>{{ $t('planner.package.lunch') }}</th><th>{{ $t('planner.package.dinner') }}</th></tr>
                <tr v-for="m in meals.days" :key="m.day">
                  <th>{{ $t('planner.day', { n: m.day }) }}</th>
                  <td>{{ m.lunch === undefined ? '–' : formatTime(m.lunch) }}</td>
                  <td>{{ m.dinner === undefined ? '–' : formatTime(m.dinner) }}</td>
                </tr>
              </table>
              <p v-if="meals.split" class="small">{{ $t('planner.package.split', { n: SEATS_PER_SITTING }) }}</p>
              <p class="small">{{ $t('planner.package.breakfast') }}</p>
              <p class="small"><strong>{{ deadlineText('meals') }}</strong></p>
              <ion-button v-if="!allIn && open.meals !== 'closed'" fill="clear" size="small" color="medium" @click="answers.meals = false">{{ $t('planner.package.remove') }}</ion-button>
            </div>

            <ion-button v-if="!backpacker && isGroup && !meals && open.meals !== 'closed' && !plan.stayAtAirport" expand="block" fill="outline" shape="round" color="carrot" @click="answers.meals = true">
              {{ $t('planner.package.addMeals') }}
            </ion-button>

            <div v-if="guide" class="package">
              <h2>{{ $t('planner.package.guide') }}</h2>
              <ul>
                <li>{{ $t('planner.package.guideDays', { n: guide.days }) }}</li>
                <template v-if="guide.daysOutside">
                  <li>{{ $t('planner.package.daysOutside', { n: guide.daysOutside }) }}</li>
                  <li>{{ $t('planner.package.guideNights', { n: guide.nights }) }}</li>
                  <li>{{ $t('planner.package.guideMeals', { n: guide.meals }) }}</li>
                  <li>{{ $t('planner.package.guideTrains', { n: guide.trainRides }) }}</li>
                </template>
              </ul>
              <p class="small">{{ $t(guide.daysOutside ? 'planner.package.feeOutside' : 'planner.package.fee') }}</p>
            </div>

            <div v-if="answers.shipping !== 'none'" class="package">
              <h2>{{ $t('planner.shipping.title') }}</h2>
              <p>{{ $t(`planner.shipping.${answers.shipping}Sub`) }}</p>
              <p class="small">{{ $t('planner.shipping.note') }}</p>
              <p class="small"><strong>{{ deadlineText('shipping') }}</strong></p>
              <ion-button v-if="open.shipping !== 'closed'" fill="clear" size="small" color="medium" @click="answers.shipping = 'none'">{{ $t('planner.package.remove') }}</ion-button>
            </div>

            <ion-button v-if="answers.shipping === 'none' && open.shipping !== 'closed'" expand="block" fill="outline" shape="round" color="carrot" @click="answers.shipping = 'personal'">
              {{ $t('planner.package.addShipping') }}
            </ion-button>

            <section v-for="(day, d) in plan.days" :key="d">
              <h2 v-if="plan.days.length > 1">{{ $t('planner.day', { n: d + 1 }) }} · {{ $t(`planner.city.${plan.dayCities[d]}`) }}</h2>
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
                  <strong>{{ title(stop) }}</strong>
                  <span v-if="stop.place?.gold" class="gold">★ Gold Partner</span>
                  <small v-if="stop.kind === 'stay'">{{ $t('planner.kind.stay') }} · {{ $t('planner.checkInFrom', { time: formatTime(CHECK_IN) }) }}<template v-if="backpacker"> · {{ $t('planner.suggestedStay') }}</template></small>
                  <small v-else-if="stop.kind === 'checkOut'">{{ stop.hotel?.name }} · {{ $t('planner.checkOutBy', { time: formatTime(CHECK_OUT) }) }}</small>
                  <small v-else-if="stop.kind === 'bags'">{{ $t('planner.kind.bags') }} · {{ $t('planner.checkInFrom', { time: formatTime(CHECK_IN) }) }}</small>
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
  CHECK_IN, CHECK_OUT, attractionsFrom, buildPlan, distanceKm, fittingEvents, formatTime, inCity, mapsRouteUrl, stayMinutes,
  type Plan, type PlaceRow, type Stop, type Theme, type TripEvent,
} from '@/utils/tripPlanner'
import { CITIES, CITY_IDS, type CityId, type Intercity, type LocalRide } from '@/utils/tripCities'
import { BIG_BUS_SEATS, GROUP_RANGE, MEAL_NOTICE_DAYS, SEATS_PER_SITTING, SHIPPING_NOTICE_DAYS, addOnDeadline, guideNeed, mealDays, mealState, shippingState, vehicleFor,
  type GroupSize } from '@/utils/tripPackage'
import TripRouteMap from '@/components/TripRouteMap.vue'
import { photoFor } from '@/utils/tripPhotos'
import { EventsService } from '@/services/EventsService'
import type { EventListItem } from '@/types/Events'

type Step = 'kind' | 'date' | 'people' | 'guide' | 'meals' | 'shipping' | 'style' | 'budget' | 'city' | 'intercity' | 'ride' | 'themes' | 'must' | 'events' | 'result'

const { t, te, locale } = useI18n()
const { settings: prayerSettings } = usePrayerSettings()
const router = useRouter()

const fresh = () => ({
  layover: null as boolean | null, arrivalDate: '', arrival: '', departureDate: '', departure: '',
  people: '', style: '', budget: '',
  intercity: '' as '' | Intercity, ride: '' as '' | LocalRide,
  guide: null as boolean | null, meals: null as boolean | null,
  shipping: 'none' as 'none' | 'personal' | 'group',
  cities: ['taipei'] as CityId[], nights: { taipei: 1, taichung: 1, tainan: 1, kaohsiung: 1 } as Record<CityId, number>,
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

// Cities and nights: the nights have to add up to the stay.
const totalNights = computed(() => (duration.value?.nights ?? 0))
const nightsUsed = computed(() => answers.cities.length === 1
    ? totalNights.value
    : answers.cities.reduce((n, c) => n + answers.nights[c], 0))
const stayCities = computed(() => (answers.layover ? ['taipei' as CityId] : CITY_IDS.filter((c) => answers.cities.includes(c))))
const cityNights = computed(() => stayCities.value.map((id) => ({
  id, nights: stayCities.value.length === 1 ? totalNights.value : answers.nights[id],
})))
/** Share the nights evenly, the first cities taking what is left over. */
function shareNights() {
  const chosen = CITY_IDS.filter((c) => answers.cities.includes(c))
  chosen.forEach((c, i) => {
    answers.nights[c] = Math.max(1, Math.floor(totalNights.value / chosen.length) + (i < totalNights.value % chosen.length ? 1 : 0))
  })
}
function toggleCity(city: CityId) {
  const on = answers.cities.includes(city)
  // At least one city, and no more cities than nights.
  if (on ? answers.cities.length === 1 : answers.cities.length >= totalNights.value) return
  toggle(answers.cities, city)
  shareNights()
}

const isGroup = computed(() => answers.people in GROUP_RANGE)

// Transport by travel style: trains as the base, high speed rail for luxury, a chartered bus for groups.
// The first of each list is what applies until the traveller chooses the other.
const luxury = computed(() => !answers.layover && answers.style === 'luxury')
// Backpackers travel on their own with the itinerary: nothing is booked or guided for them.
const backpacker = computed(() => !answers.layover && answers.style === 'backpacker')
// Standard and Luxury come with the hotel, lunch and dinner.
const allIn = computed(() => !answers.layover && (answers.style === 'standard' || answers.style === 'luxury'))
const intercityChoices = computed<Intercity[]>(() => {
  if (isGroup.value && !backpacker.value) return luxury.value ? ['bus', 'hsr'] : ['bus']
  return luxury.value ? ['hsr'] : ['train', 'hsr']
})
const localChoices = computed<LocalRide[]>(() => {
  if (isGroup.value && !backpacker.value) return ['bus']
  if (luxury.value) return ['car']
  return !answers.layover && answers.style === 'standard' ? ['transit', 'car'] : ['transit']
})
const intercity = computed(() => intercityChoices.value.find((c) => c === answers.intercity) ?? intercityChoices.value[0])
const local = computed(() => localChoices.value.find((c) => c === answers.ride) ?? localChoices.value[0])
const beyondTaipei = computed(() => stayCities.value.some((c) => c !== 'taipei'))
const vehicle = computed(() => (plan.value && !plan.value.stayAtAirport ? vehicleFor(answers.people, plan.value.local) : null))
const meals = computed(() => {
  if (!plan.value || plan.value.stayAtAirport || backpacker.value || !(allIn.value || answers.meals) || !isGroup.value) return null
  const days = mealDays(plan.value)
  const lunch = days.filter((d) => d.lunch !== undefined).length
  const dinner = days.filter((d) => d.dinner !== undefined).length
  const [min, max] = GROUP_RANGE[answers.people as GroupSize]!
  const each = lunch + dinner
  return {
    days, count: { lunch, dinner, total: each },
    portions: max ? `${min * each}–${max * each}` : `${min * each}+`,
    split: !max || max > SEATS_PER_SITTING,
  }
})
const guide = computed(() => (plan.value && !plan.value.stayAtAirport && !backpacker.value && (luxury.value || answers.guide) ? guideNeed(plan.value) : null))

// Meals are needed from the day of arrival, shipping on the way home.
const open = computed(() => ({
  meals: mealState(today, answers.arrivalDate), shipping: shippingState(today, departureDate.value),
}))
const deadlineText = (key: 'meals' | 'shipping') => {
  const needed = key === 'meals' ? answers.arrivalDate : departureDate.value
  const date = showDate(addOnDeadline(needed, key === 'meals' ? MEAL_NOTICE_DAYS : SHIPPING_NOTICE_DAYS))
  if (open.value[key] === 'express') return t('planner.package.express', { date: showDate(needed) })
  return t(`planner.package.${key}${open.value[key] === 'open' ? 'ChangeBy' : 'Closed'}`, { date })
}

function title(stop: Stop) {
  if (stop.ride) {
    const to = stop.ride.to.fixed ? t(`planner.route.${stop.ride.to.fixed}`) : stop.ride.to.name ?? ''
    return t(`planner.ride.${stop.ride.mode}`, { to })
  }
  return stop.place ? stop.place.name : t(`planner.kind.${stop.kind}`)
}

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
const listed = ref<EventListItem[]>([])
let eventsReady: Promise<void> = Promise.resolve()
// Without its own map point, an event is placed at its venue if that is one of our places.
const events = computed<TripEvent[]>(() => listed.value.flatMap((e) => {
  const venue = rows.value.find((r) => r.id === e.location_id)
  const lat = e.lat ?? venue?.lat
  const lng = e.lng ?? venue?.lng
  if (lat == null || lng == null || !stayCities.value.some((c) => distanceKm(CITIES[c].centre, { lat, lng }) <= 30)) return []
  return [{
    id: e.id, title: e.title, startsAt: e.starts_at, endsAt: e.ends_at, lat, lng,
    address: venue?.address ?? e.venue_text,
    image: e.cover_path ? EventsService.coverUrl(e.cover_path) : null,
    halalFood: e.food === 'halal_certified' || e.food === 'muslim_owned',
  }]
}))
const fitting = computed(() => complete.value && !wrongOrder.value
    ? fittingEvents({ ...times.value, layover: !!answers.layover, cities: cityNights.value, intercity: intercity.value, local: local.value, themes: [], mustIds: [] }, events.value)
    : [])
const picked = computed(() => fitting.value.filter((e) => answers.eventIds.includes(e.id)))

async function fetchEvents() {
  listed.value = []
  const { arrivalDate, departureDate: until } = times.value
  listed.value = await EventsService.listEvents({ from: `${arrivalDate}T00:00:00+08:00`, to: `${until}T23:59:59+08:00` }) ?? []
}

function eventSummary(e: TripEvent) {
  const info = listed.value.find((item) => item.id === e.id)!
  const at = (iso: string, options: Intl.DateTimeFormatOptions) =>
      new Date(iso).toLocaleString(dateLocale.value, { timeZone: 'Asia/Taipei', hourCycle: 'h23', ...options })
  const time = { hour: '2-digit', minute: '2-digit' } as const
  return [
    `${at(e.startsAt, { day: 'numeric', month: 'short', ...time })}–${at(e.endsAt, time)}`,
    info.venue_text, t(`events.audience.${info.audience}`), t(`events.food.${info.food}`), info.fee_text,
  ].filter(Boolean).join(' · ')
}

const steps = computed<Step[]>(() => {
  const group: Step[] = luxury.value || backpacker.value ? ['shipping'] : isGroup.value && !allIn.value ? ['guide', 'meals', 'shipping'] : ['guide', 'shipping']
  const list: Step[] = answers.layover
      ? ['kind', 'date', 'people', ...group, 'themes', 'must']
      : ['kind', 'date', 'people', 'style', ...group, 'budget', 'city',
        ...(beyondTaipei.value && intercityChoices.value.length > 1 ? ['intercity' as const] : []),
        ...(localChoices.value.length > 1 ? ['ride' as const] : []),
        'themes', 'must']
  return fitting.value.length ? [...list, 'events'] : list
})
const index = computed(() => steps.value.indexOf(step.value))

const single = (key: 'people' | 'style' | 'budget', values: string[]) => values.map((value) => ({
  value, label: t(`planner.${key}.${value}`), sub: key === 'style' ? t(`planner.style.${value}Sub`) : '', disabled: false,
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
    case 'people': return single('people', ['solo', 'small', 'van', 'minibus', 'bus', 'large'])
    case 'shipping':
      // Optional: "no" until the traveller asks for it.
      return (answers.people === 'solo' ? ['none', 'personal'] as const : ['none', 'personal', 'group'] as const).map((value) => ({
        value, label: t(`planner.shipping.${value}`), sub: value === 'none' ? '' : t(`planner.shipping.${value}Sub`), disabled: false,
        on: answers.shipping === value, choose: () => { answers.shipping = value },
      }))
    case 'intercity':
      return intercityChoices.value.map((value) => ({
        value, label: t(`planner.intercity.${value}`), sub: t(`planner.intercity.${value}Sub`), disabled: false,
        on: intercity.value === value, choose: () => { answers.intercity = value },
      }))
    case 'ride':
      return localChoices.value.map((value) => ({
        value, label: t(`planner.localRide.${value}`), sub: t(`planner.localRide.${value}Sub`), disabled: false,
        on: local.value === value, choose: () => { answers.ride = value },
      }))
    case 'guide':
    case 'meals': {
      const key = step.value as 'guide' | 'meals'
      return [true, false].map((value) => ({
        value: String(value), label: t(`planner.${key}.${value ? 'yes' : 'no'}`), sub: value ? t(`planner.${key}.yesSub`) : '', disabled: false,
        on: answers[key] === value, choose: () => { answers[key] = value },
      }))
    }
    case 'style': return single('style', ['backpacker', 'standard', 'luxury'])
    case 'budget': return single('budget', ['low', 'middle', 'high', 'unsure'])
    case 'themes':
      return (['nature', 'culture', 'cityLights', 'staycation', 'mix'] as Theme[]).map((value) => ({
        value, label: t(`planner.theme.${value}`), sub: t(`planner.themeDesc.${value}`), disabled: false,
        on: answers.themes.includes(value), choose: () => toggle(answers.themes, value),
      }))
    case 'must':
      // The curated places and the first database sights, so the list stays short.
      return stayCities.value.flatMap((c) => attractionsFrom(rows.value.filter((r) => inCity(r, c)), c)
          .slice(0, stayCities.value.length > 1 ? 6 : 12)).map((a) => ({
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
    case 'guide': return answers.guide !== null
    case 'intercity':
    case 'ride': return true
    case 'meals': return answers.meals !== null
    case 'city': return nightsUsed.value === totalNights.value
    case 'themes': return answers.themes.length > 0
    default: return true
  }
})

const heading = computed(() => answers.layover
    ? t('planner.resultLayover', { from: answers.arrival, to: answers.departure })
    : t('planner.resultTrip', { cities: stayCities.value.map((c) => t(`planner.city.${c}`)).join(' + '), n: plan.value?.totalDays ?? 0 }))

// Each city's places are loaded once; a box around it keeps the query well under the row limit.
const loaded = new Set<CityId>()
async function fetchPlaces() {
  await Promise.all(stayCities.value.filter((c) => !loaded.has(c)).map(async (c) => {
    const { box } = CITIES[c]
    const { data, error } = await supabase
        .from('locations')
        .select('id,name,lat,lng,address,opening_hours,has_prayer_room,image,location_types(name),partner:partners(partner_tier,is_active)')
        .eq('approved', true)
        .eq('is_archived', false)
        .gte('lat', box.south).lte('lat', box.north)
        .gte('lng', box.west).lte('lng', box.east)
    if (error) throw error
    const known = new Set(rows.value.map((r) => r.id))
    rows.value = [...rows.value, ...(data ?? []).filter((p: any) => !known.has(p.id)).map((p: any) => ({
      ...p,
      type: p.location_types?.name ?? '',
      gold: p.partner?.partner_tier === 'gold' && p.partner?.is_active !== false,
    }))]
    loaded.add(c)
  }))
}

async function load() {
  loading.value = true
  failed.value = false
  try {
    await fetchPlaces()
    plan.value = buildPlan({
      ...times.value,
      layover: !!answers.layover,
      cities: cityNights.value,
      intercity: intercity.value,
      local: local.value,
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
  // Venues and sights depend on the chosen cities.
  if (step.value === 'city') await fetchPlaces().catch(() => {})
  if (index.value === steps.value.length - 1) {
    step.value = 'result'
    await load()
    return
  }
  step.value = steps.value[index.value + 1]
  if (step.value === 'city') shareNights()
  // The last question lists places; if this fails, the result screen offers a retry.
  if (step.value === 'must') await fetchPlaces().catch(() => {})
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
.city .option { width: 100%; }
.nights { display: flex; align-items: center; justify-content: flex-end; gap: 14px; padding: 6px 4px 0; font-size: 14px; font-weight: 600; }
.nights button { width: 40px; height: 40px; border-radius: 12px; font-size: 20px; border: 1px solid var(--ion-border-color, rgba(128,128,128,.3)); background: var(--ion-card-background, #fff); color: var(--ion-text-color); }
.nights button:disabled { opacity: .35; }
.notice.ok { border-color: var(--ion-border-color, rgba(128,128,128,.2)); }
.package { border: 2px solid var(--ion-color-carrot); border-radius: 16px; padding: 4px 14px; margin: 12px 0; font-size: 14px; }
.package table { width: 100%; border-collapse: collapse; }
.package th, .package td { padding: 5px 0; text-align: left; }
.package th { font-size: 12px; color: var(--ion-color-medium); }
.package ul { padding-left: 18px; line-height: 1.6; }
.package .small { font-size: 12px; color: var(--ion-color-medium); }
.stop { display: flex; gap: 12px; padding: 12px 14px; margin-bottom: 8px; border-width: 1px; text-decoration: none; }
.time { font-size: 13px; font-weight: 700; color: var(--ion-color-carrot-shade); min-width: 42px; }
.what small.check { font-weight: 600; }
.what small.due { font-weight: 700; color: var(--ion-color-carrot-shade); }
.gold { align-self: flex-start; font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 99px; border: 1px solid var(--ion-color-carrot); color: var(--ion-color-carrot); }
.notice { border: 2px solid var(--ion-color-carrot); border-radius: 16px; padding: 12px 14px; font-size: 14px; }
.center { text-align: center; padding-top: 48px; }
</style>
