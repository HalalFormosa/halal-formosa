<template>
  <ion-page>
    <!-- Same immersive header as the product and place pages: clear over the cover, solid with the title once scrolled -->
    <ion-header class="ion-no-border immersive-header" :class="{ 'is-scrolled': solidHeader }">
      <app-header
        :title="solidHeader ? event?.title || $t('events.member.eventTitle') : ''" show-back back-route="/events" icon="none"
        :transparent="!solidHeader" :contrast="!solidHeader"
      />
    </ion-header>

    <ion-content fullscreen :scroll-events="true" @ionScroll="onScroll">
      <div v-if="loading" class="center"><ion-spinner name="crescent" color="carrot" /></div>
      <div v-else-if="!event" class="empty" data-testid="event-missing">
        <h3>{{ $t('events.member.notFound') }}</h3>
      </div>

      <div v-else class="wrap">
        <!-- The poster is shown whole, below the header; a blurred copy of it fills up to the top of the screen -->
        <div class="hero">
          <EventCover v-if="event.cover_path" :path="event.cover_path" alt="" class="backdrop" aria-hidden="true" />
          <EventCover :path="event.cover_path" :alt="$t('events.member.posterAlt', { title: event.title })" class="poster" data-testid="event-cover">
            <div class="cover" aria-hidden="true"><span>✦</span></div>
          </EventCover>
        </div>

        <div class="sheet">

        <p v-if="event.status === 'cancelled'" class="banner" data-testid="event-cancelled">
          {{ $t('events.member.cancelled') }}<template v-if="event.cancel_reason">: {{ event.cancel_reason }}</template>
        </p>

        <h1>{{ event.title }}</h1>
        <p class="when">{{ formatEventWhen(event.starts_at, event.ends_at, locale) }}</p>
        <p v-if="event.is_weekly" class="muted">{{ $t('events.member.weekly') }}</p>
        <!-- The venue is a way in: to its page on Explore, or to Google Maps when it is not a listed place -->
        <component
          :is="event.location_id ? 'router-link' : mapsUrl ? 'a' : 'div'" v-if="event.venue_text"
          class="venue" data-testid="event-venue"
          v-bind="event.location_id ? { to: `/place/${event.location_id}` } : mapsUrl ? { href: mapsUrl, target: '_blank', rel: 'noopener' } : {}"
        >
          <ion-icon :icon="locationOutline" class="pin" />
          <span class="address">
            {{ event.venue_text }}
            <b v-if="event.location_id || mapsUrl">{{ $t(event.location_id ? 'events.member.viewPlace' : 'events.member.openMaps') }}</b>
          </span>
          <ion-icon v-if="event.location_id || mapsUrl" :icon="chevronForwardOutline" class="go" />
        </component>

        <div class="tags">
          <span v-if="event.category !== 'other'" class="chip" data-testid="event-category"><ion-icon :icon="EVENT_CATEGORY_ICONS[event.category]" aria-hidden="true" /> {{ $t(`events.category.${event.category}`) }}</span>
          <span class="chip">{{ $t(`events.audience.${event.audience}`) }}</span>
          <span class="chip">{{ $t(`events.food.${event.food}`) }}</span>
          <span v-if="event.fee_text" class="chip">{{ event.fee_text }}</span>
          <span v-for="l in event.languages" :key="l" class="chip">{{ $t(`events.language.${l}`, l) }}</span>
        </div>

        <p v-if="event.prayer_break" class="prayer" data-testid="event-prayer">🕌 {{ $t('events.member.prayerBreak', { time: event.prayer_break }) }}</p>
        <p v-if="event.teacher_name" class="muted">{{ $t('events.community.teacher', { name: event.teacher_name }) }}</p>
        <p v-if="event.description" class="about">{{ event.description }}</p>

        <router-link class="host" :to="`/community/${event.community.slug}`" data-testid="event-host">
          <img v-if="event.community.logo_url" :src="event.community.logo_url" class="logo" alt="" />
          <span v-else class="logo">{{ event.community.name.slice(0, 1).toUpperCase() }}</span>
          <span>
            <small>{{ $t('events.member.hostedBy') }}</small>
            <b>{{ event.community.name }}</b>
          </span>
        </router-link>

        <a v-if="sponsor" class="sponsor" :href="sponsor.link_url || undefined" target="_blank" rel="noopener" data-testid="event-sponsor">
          <img v-if="sponsor.logo_url" :src="sponsor.logo_url" alt="" />
          <span>{{ $t('events.sponsor.by', { name: sponsor.name }) }}</span>
        </a>

        <!-- Organizers (the numbers box below only comes back for them): the same shortcuts as their manage page -->
        <div v-if="funnel" class="manage" data-testid="event-manage">
          <ion-button v-if="canEditEvent" size="small" fill="outline" color="carrot" mode="md" data-testid="manage-edit" @click="router.push(`/event/${event.id}/edit`)">{{ $t('common.edit') }}</ion-button>
          <ion-button v-if="canOpenDoor" size="small" color="carrot" mode="md" data-testid="manage-door" @click="router.push(`/event/${event.id}/door`)">{{ $t('events.manage.door') }}</ion-button>
          <ion-button v-if="hasStarted" size="small" fill="outline" color="carrot" mode="md" data-testid="manage-insights" @click="router.push(`/event/${event.id}/insights`)">{{ $t('events.insights.title') }}</ion-button>
          <ion-button size="small" fill="clear" color="carrot" mode="md" data-testid="manage-community" @click="router.push(`/community/${event.community.slug}/manage`)">{{ $t('events.manage.title') }}</ion-button>
        </div>

        <div v-if="funnel" class="funnel" data-testid="event-funnel">
          <small>{{ $t('events.member.funnelTitle') }}</small>
          <div>
            <span><b>{{ funnel.viewers }}</b>{{ $t('events.member.funnelViewed') }}</span>
            <span><b>{{ funnel.interested }}</b>{{ $t('events.member.interested') }}</span>
            <span><b>{{ funnel.going }}</b>{{ $t('events.member.going') }}</span>
            <span><b>{{ funnel.checked_in }}</b>{{ $t('events.member.funnelCheckedIn') }}</span>
          </div>
          <small>{{ $t('events.member.funnelViews', { n: funnel.views }) }}</small>
        </div>

        <template v-if="canRsvp">
          <p class="count" data-testid="event-counts">
            {{ $t('events.member.goingCount', { n: counts?.going ?? 0 }) }} ·
            {{ $t('events.member.interestedCount', { n: counts?.interested ?? 0 }) }}
          </p>
          <div class="actions">
            <ion-button
              :color="counts?.my_status === 'going' ? 'carrot' : 'medium'" :fill="counts?.my_status === 'going' ? 'solid' : 'outline'"
              mode="md" :disabled="busy" data-testid="rsvp-going" @click="setStatus('going')"
            >{{ $t('events.member.going') }}</ion-button>
            <ion-button
              :color="counts?.my_status === 'interested' ? 'carrot' : 'medium'" :fill="counts?.my_status === 'interested' ? 'solid' : 'outline'"
              mode="md" :disabled="busy" data-testid="rsvp-interested" @click="setStatus('interested')"
            >{{ $t('events.member.interested') }}</ion-button>
          </div>

          <label v-if="counts?.my_status && event.audience !== 'sisters'" class="share">
            <input type="checkbox" :checked="!!counts?.my_show_name" :disabled="busy" data-testid="rsvp-show-name" @change="toggleName" />
            <span>{{ $t('events.member.showName') }}</span>
          </label>
          <p v-if="event.audience === 'sisters'" class="muted">{{ $t('events.member.sistersCountOnly') }}</p>
          <ion-button v-if="counts?.my_status" fill="clear" color="medium" size="small" mode="md" :disabled="busy" data-testid="rsvp-none" @click="setStatus('none')">
            {{ $t('events.member.cancelRsvp') }}
          </ion-button>

          <ion-button v-if="checkInIsOpen" color="carrot" mode="md" data-testid="check-in" @click="router.push(`/event/${event.id}/check-in`)">
            {{ $t('events.checkin.button') }}
          </ion-button>
          <ion-button fill="outline" color="carrot" mode="md" data-testid="add-calendar" @click="addToCalendar">
            {{ $t('events.member.addToCalendar') }}
          </ion-button>
        </template>
        <template v-else-if="isPast">
          <p class="muted">{{ $t('events.member.over') }}</p>
          <!-- the server still accepts check-ins for an hour after the end -->
          <ion-button v-if="checkInIsOpen" color="carrot" mode="md" data-testid="check-in" @click="router.push(`/event/${event.id}/check-in`)">
            {{ $t('events.checkin.button') }}
          </ion-button>
        </template>

        <ion-button v-if="event.status === 'approved' && !isPast" fill="clear" color="medium" size="small" mode="md" data-testid="report-event" @click="report">
          {{ $t('events.report.button') }}
        </ion-button>
        </div>
      </div>
    </ion-content>
  </ion-page>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { alertController, IonPage, IonHeader, IonContent, IonButton, IonIcon, IonSpinner, onIonViewWillEnter } from '@ionic/vue'
import { chevronForwardOutline, locationOutline } from 'ionicons/icons'
import AppHeader from '@/components/AppHeader.vue'
import EventCover from '@/components/events/EventCover.vue'
import { EventsService } from '@/services/EventsService'
import { resolvedEventId } from '@/utils/eventLink'
import { formatEventWhen, useEventsUi } from '@/composables/useEventsUi'
import { useClock } from '@/composables/useClock'
import { googleCalendarUrl } from '@/utils/eventCalendar'
import { checkInOpen } from '@/utils/eventQr'
import { venueMapsUrl } from '@/utils/mapsLink'
import { supabase } from '@/plugins/supabaseClient'
import { EVENT_CATEGORY_ICONS } from '@/utils/eventCategories'
import { EVENT_REPORT_REASONS, type EventCounts, type EventDetail, type EventFunnel, type EventReportReason } from '@/types/Events'

const route = useRoute()
const router = useRouter()
const { locale } = useI18n()
const { showError, toast } = useEventsUi()
const { t } = useI18n()

const event = ref<EventDetail | null>(null)
const counts = ref<EventCounts | null>(null)
const sponsor = ref<{ name: string; logo_url: string | null; link_url: string | null } | null>(null)
const funnel = ref<EventFunnel | null>(null)
const loading = ref(true)
const busy = ref(false)
const mapsUrl = computed(() => event.value ? venueMapsUrl(event.value) : '')
const scrolled = ref(false)
// loading and "not found" have no cover to sit on, so the header stays solid there
const solidHeader = computed(() => scrolled.value || !event.value)
const onScroll = (e: CustomEvent<{ scrollTop: number }>) => { scrolled.value = e.detail.scrollTop > 80 }

const now = useClock()
const isPast = computed(() => !!event.value && new Date(event.value.ends_at).getTime() < now.value)
const checkInIsOpen = computed(() => !!event.value && event.value.status === 'approved' && checkInOpen(event.value.starts_at, event.value.ends_at, now.value))
// the same rules as the manage page
const approved = computed(() => event.value?.status === 'approved')
const canEditEvent = computed(() => !!event.value && ['draft', 'rejected', 'approved'].includes(event.value.status) && new Date(event.value.ends_at).getTime() > now.value)
const canOpenDoor = computed(() => approved.value && new Date(event.value!.ends_at).getTime() > now.value - 6 * 3600000)
const hasStarted = computed(() => approved.value && new Date(event.value!.starts_at).getTime() <= now.value)
const canRsvp = computed(() => !!event.value && event.value.status === 'approved' && !isPast.value)

async function load() {
  try {
    event.value = await EventsService.getEvent(resolvedEventId(String(route.params.id)))
    funnel.value = null
    if (event.value) void EventsService.recordView(event.value.id).then((f) => { funnel.value = f })
    counts.value = event.value ? await EventsService.getCounts(event.value.id) : null
    sponsor.value = event.value ? await EventsService.eventSponsor(event.value.id).catch(() => null) : null
  } catch (e) {
    await showError(e)
  } finally {
    loading.value = false
  }
}
onIonViewWillEnter(load)

async function requireLogin(): Promise<boolean> {
  const { data: { session } } = await supabase.auth.getSession()
  if (session) return true
  router.push({ path: '/login', query: { redirect: route.fullPath } })
  return false
}

async function setStatus(status: 'going' | 'interested' | 'none') {
  if (!event.value || busy.value || !(await requireLogin())) return
  busy.value = true
  try {
    // Re-sending a status keeps the name choice; a new RSVP starts with the name hidden.
    counts.value = await EventsService.rsvp(event.value.id, status, { showName: !!counts.value?.my_show_name })
  } catch (e) {
    await showError(e)
  } finally {
    busy.value = false
  }
}

async function toggleName() {
  if (!event.value || busy.value || !counts.value?.my_status) return
  busy.value = true
  try {
    counts.value = await EventsService.rsvp(event.value.id, counts.value.my_status, { showName: !counts.value.my_show_name })
  } catch (e) {
    await showError(e)
  } finally {
    busy.value = false
  }
}

/** Asks which of the four reasons applies; resolves to null when cancelled. */
function askReportReason(): Promise<EventReportReason | null> {
  return new Promise((resolve) => {
    alertController.create({
      header: t('events.report.title'),
      message: t('events.report.body'),
      inputs: EVENT_REPORT_REASONS.map((r, i) => ({ type: 'radio' as const, label: t(`events.report.reason.${r}`), value: r, checked: i === 0 })),
      buttons: [
        { text: t('common.cancel'), role: 'cancel', handler: () => resolve(null) },
        { text: t('events.report.send'), handler: (v: EventReportReason) => resolve(v) },
      ],
    }).then((a) => a.present())
  })
}

async function report() {
  if (!event.value || busy.value || !(await requireLogin())) return
  const reason = await askReportReason()
  if (!reason) return
  busy.value = true
  try {
    const r = await EventsService.reportEvent(event.value.id, reason, '')
    await toast(t(r.hidden ? 'events.report.thanksHidden' : 'events.report.thanks'))
    if (r.hidden) router.replace('/events')
  } catch (e) {
    await showError(e)
  } finally {
    busy.value = false
  }
}

function addToCalendar() {
  if (!event.value) return
  window.open(googleCalendarUrl(event.value), '_blank', 'noopener')
}
</script>

<style scoped>
.center { display: flex; justify-content: center; padding: 120px 16px 40px; }
.empty { text-align: center; padding: 120px 16px 40px; color: var(--ion-color-medium); }
.wrap { max-width: 560px; margin: 0 auto; }
.hero { position: relative; overflow: hidden; padding: calc(var(--ion-safe-area-top, env(safe-area-inset-top, 0px)) + 56px) 0 20px; }
.backdrop { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; filter: blur(28px) brightness(0.65); transform: scale(1.2); }
.sheet {
  position: relative; margin-top: -20px; padding: 18px 16px 32px; border-radius: var(--radius-xl) var(--radius-xl) 0 0;
  background: var(--ion-background-color, #fff); display: flex; flex-direction: column; gap: 14px;
}
.cover {
  height: 140px; margin: 0 16px; border-radius: 18px; display: flex; align-items: center; justify-content: center; font-size: 3rem; color: #000;
  background: repeating-linear-gradient(45deg, var(--ion-color-carrot) 0 14px, rgba(var(--ion-color-carrot-rgb), 0.8) 14px 28px);
}
/* the whole poster, never cropped: they carry text. Portrait ones are capped so the title stays reachable */
.poster { position: relative; display: block; width: 100%; height: auto; max-height: 70vh; object-fit: contain; }
h1 { margin: 0; font-size: 1.65rem; font-weight: 800; letter-spacing: -0.02em; line-height: 1.2; overflow-wrap: anywhere; }
.when { margin: -6px 0 0; font-weight: 700; }
.about { margin: 0; line-height: 1.5; white-space: pre-line; }
.venue { display: flex; align-items: center; gap: 10px; padding: 10px; border-radius: var(--radius-md); border: 1px solid rgba(var(--ion-color-carrot-rgb), 0.55); color: inherit; text-decoration: none; }
.pin { flex: none; font-size: 1.4rem; color: var(--ion-color-carrot); }
.address { flex: 1; min-width: 0; font-size: 0.85rem; line-height: 1.45; }
.address b { display: block; margin-top: 2px; color: var(--ion-color-carrot); }
.go { flex: none; color: var(--ion-color-carrot); }
.muted { margin: 0; color: var(--ion-color-medium); font-size: 0.8rem; }
.banner { margin: 0; padding: 10px 12px; border-radius: 12px; background: rgba(127, 127, 127, 0.15); font-weight: 700; }
.prayer { margin: 0; font-size: 0.88rem; }
.tags { display: flex; flex-wrap: wrap; gap: 6px; }
.chip { padding: 3px 10px; border-radius: 999px; background: rgba(var(--ion-color-carrot-rgb), 0.12); font-size: 0.74rem; font-weight: 600; }
.host { display: flex; align-items: center; gap: 10px; padding: 10px; border-radius: var(--radius-md); border: 1px solid var(--card-border); background: var(--card-bg); color: inherit; text-decoration: none; }
.host small { display: block; font-size: 0.7rem; color: var(--ion-color-medium); }
.logo { width: 38px; height: 38px; border-radius: 12px; background: var(--ion-color-carrot); color: #000; font-weight: 800; display: inline-flex; align-items: center; justify-content: center; object-fit: cover; flex: none; }
.count { margin: 0; font-weight: 700; font-size: 0.85rem; }
.manage { display: flex; flex-wrap: wrap; gap: 6px; }
.manage ion-button { margin: 0; }
.funnel { display: flex; flex-direction: column; gap: 8px; padding: 10px 12px; border-radius: var(--radius-md); border: 1px solid rgba(var(--ion-color-carrot-rgb), 0.35); }
.funnel small { font-size: 0.7rem; color: var(--ion-color-medium); }
.funnel div { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; text-align: center; font-size: 0.68rem; }
.funnel span { display: flex; flex-direction: column; min-width: 0; overflow-wrap: anywhere; }
.funnel b { font-size: 1.15rem; font-weight: 800; color: var(--ion-color-carrot); }
.actions { display: flex; gap: 8px; }
.actions ion-button { flex: 1; }
.sponsor { display: flex; align-items: center; gap: 8px; padding: 8px 10px; border-radius: 12px; border: 1px dashed rgba(var(--ion-color-carrot-rgb), 0.6); color: inherit; text-decoration: none; font-size: 0.82rem; font-weight: 600; }
.sponsor img { width: 24px; height: 24px; border-radius: 6px; object-fit: cover; }
.share { display: flex; gap: 8px; align-items: flex-start; font-size: 0.82rem; }
</style>
