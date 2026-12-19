<template>
  <ion-page>
    <ion-header class="ion-no-border">
      <app-header :title="community?.name || $t('events.manage.title')" show-back :back-route="`/community/${slug}`" icon="none" />
    </ion-header>

    <ion-content class="ion-padding">
      <ion-refresher slot="fixed" @ionRefresh="refresh">
        <ion-refresher-content />
      </ion-refresher>

      <div v-if="loading" class="center"><ion-spinner name="crescent" color="carrot" /></div>
      <div v-else-if="!community || !community.can_manage" class="empty" data-testid="manage-denied">
        <h3>{{ $t('events.errors.not_allowed') }}</h3>
      </div>

      <div v-else-if="termsVersion" class="wrap">
        <organizer-terms-card :version="termsVersion" @accepted="termsVersion = null" />
      </div>

      <div v-else class="wrap">
        <div class="plan" data-testid="manage-plan">
          <strong>{{ $t(`events.plan.${limits?.plan ?? 'free'}`) }}</strong>
        </div>

        <div v-if="totals" class="totals" data-testid="manage-totals">
          <div><b>{{ totals.followers }}</b><small>{{ $t('events.insights.followers') }}</small></div>
          <div><b>{{ totals.new_followers_30d }}</b><small>{{ $t('events.insights.newFollowers') }}</small></div>
          <div><b>{{ totals.events_approved }}</b><small>{{ $t('events.insights.eventDates') }}</small></div>
          <div><b>{{ totals.checked_in_total }}</b><small>{{ $t('events.insights.checkIns') }}</small></div>
        </div>

        <div v-if="totals && totals.page_viewers !== undefined" class="reach" data-testid="manage-reach">
          <p class="section">{{ $t('events.insights.reachTitle') }}</p>
          <div class="totals three">
            <div><b>{{ totals.page_viewers_30d }}</b><small>{{ $t('events.insights.pageViewers30') }}</small></div>
            <div><b>{{ totals.page_views }}</b><small>{{ $t('events.insights.pageViews') }}</small></div>
            <div><b>{{ clicksTotal }}</b><small>{{ $t('events.insights.linkClicks30') }}</small></div>
          </div>
          <p v-if="clicksTotal" class="muted" data-testid="manage-clicks">
            {{ clickRows.map(([k, n]) => `${$t('events.insights.link.' + k)} ${n}`).join(' · ') }}
          </p>
          <p class="muted">{{ $t('events.insights.anonymous') }}</p>
        </div>

        <ion-button expand="block" color="carrot" mode="md" data-testid="new-event" @click="router.push(`/community/${slug}/events/new`)">
          <ion-icon slot="start" :icon="addOutline" />
          {{ $t('events.manage.newEvent') }}
        </ion-button>

        <community-posts-manage :community-id="community.id" />

        <template v-if="sponsors.length">
          <p class="section" data-testid="manage-sponsors">{{ $t('events.sponsor.manageTitle') }}</p>
          <div v-for="s in sponsors" :key="s.id" class="event" :data-testid="`sponsor-${s.id}`">
            <strong>{{ s.sponsor_name }}</strong>
            <span class="when">{{ s.event_title }}</span>
            <p class="hint">{{ s.community_accepted ? $t('events.sponsor.accepted') : $t('events.sponsor.waiting') }}</p>
            <div class="btns">
              <ion-button v-if="!s.community_accepted" size="small" color="carrot" mode="md" :data-testid="`accept-${s.id}`" @click="answerSponsor(s, true)">{{ $t('events.sponsor.accept') }}</ion-button>
              <ion-button size="small" fill="outline" color="danger" mode="md" :data-testid="`decline-${s.id}`" @click="answerSponsor(s, false)">
                {{ s.community_accepted ? $t('events.sponsor.remove') : $t('events.sponsor.decline') }}
              </ion-button>
            </div>
          </div>
          <p class="muted">{{ $t('events.sponsor.manageRule') }}</p>
        </template>

        <p v-if="!events.length" class="muted" data-testid="manage-no-events">{{ $t('events.manage.noEvents') }}</p>

        <template v-for="g in eventGroups" :key="g.key">
          <p class="section">{{ $t(`events.manage.${g.key}`) }}</p>
          <div v-for="{ e, series } in g.rows" :key="e.id" class="event" :data-testid="`managed-${e.id}`">
            <div class="top">
              <strong>{{ e.title }}</strong>
              <span v-if="g.key === 'upcoming' || e.status !== 'approved'" class="pill" :class="e.status">{{ $t(`events.status.${e.status}`) }}</span>
            </div>
            <span class="when">{{ formatEventWhen(e.starts_at, e.ends_at, locale) }}</span>
            <span class="tags">
              <span class="chip">{{ $t(`events.audience.${e.audience}`) }}</span>
              <span v-if="e.is_weekly" class="chip">{{ $t('events.manage.weekly') }}</span>
              <span v-if="e.status === 'approved'" class="chip">{{ $t('events.manage.going', { n: e.going }) }}</span>
            </span>
            <p v-if="e.status === 'pending'" class="hint">{{ $t('events.manage.pendingHint') }}</p>
            <p v-if="e.reject_reason && (e.status === 'rejected' || e.status === 'hidden')" class="reason">{{ e.reject_reason }}</p>

            <div class="btns">
              <ion-button v-if="canEdit(e)" size="small" fill="outline" color="carrot" mode="md" @click="router.push(`/event/${e.id}/edit`)">
                {{ $t('common.edit') }}
              </ion-button>
              <ion-button v-if="e.status === 'approved' && new Date(e.ends_at).getTime() > Date.now() - 6 * 3600000" size="small" color="carrot" mode="md" :data-testid="`door-${e.id}`" @click="router.push(`/event/${e.id}/door`)">
                {{ $t('events.manage.door') }}
              </ion-button>
              <ion-button v-if="e.status === 'approved' && new Date(e.starts_at) <= new Date()" size="small" fill="outline" color="carrot" mode="md" :data-testid="`insights-${e.id}`" @click="router.push(`/event/${e.id}/insights`)">
                {{ $t('events.insights.title') }}
              </ion-button>
              <ion-button v-if="e.status === 'draft'" size="small" color="carrot" mode="md" :data-testid="`submit-${e.id}`" @click="router.push(`/event/${e.id}/edit?submit=1`)">
                {{ $t('events.manage.submit') }}
              </ion-button>
              <ion-button v-if="g.key === 'upcoming' && (e.status === 'pending' || e.status === 'approved')" size="small" fill="clear" color="danger" mode="md" :data-testid="`cancel-${e.id}`" @click="cancel(e)">
                {{ $t('events.manage.cancel') }}
              </ion-button>
            </div>
            <button v-if="series" type="button" class="more" :aria-expanded="series.open" :data-testid="`dates-${e.id}`" @click="toggleSeries(series.key)">
              {{ series.open ? $t('events.manage.fewerDates') : $t('events.manage.moreDates', { n: series.more }) }}
            </button>
          </div>
        </template>
      </div>
    </ion-content>
  </ion-page>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { IonPage, IonHeader, IonContent, IonButton, IonIcon, IonSpinner, IonRefresher, IonRefresherContent, onIonViewWillEnter } from '@ionic/vue'
import { addOutline } from 'ionicons/icons'
import AppHeader from '@/components/AppHeader.vue'
import OrganizerTermsCard from '@/components/events/OrganizerTermsCard.vue'
import CommunityPostsManage from '@/components/events/CommunityPostsManage.vue'
import { EventsService } from '@/services/EventsService'
import { formatEventWhen, useEventsUi } from '@/composables/useEventsUi'
import type { CommunityInsights, CommunityLimits, CommunityPage, ManagedEvent, MySponsor } from '@/types/Events'

const route = useRoute()
const router = useRouter()
const { locale, t } = useI18n()
const { showError, askReason, toast } = useEventsUi()

const slug = computed(() => String(route.params.slug))
const community = ref<CommunityPage | null>(null)
const limits = ref<CommunityLimits | null>(null)
const events = ref<ManagedEvent[]>([])
const sponsors = ref<MySponsor[]>([])
const totals = ref<CommunityInsights | null>(null)
const termsVersion = ref<number | null>(null)
const clickRows = computed(() => Object.entries(totals.value?.link_clicks_30d ?? {}).filter(([, n]) => (n ?? 0) > 0) as [string, number][])
const clicksTotal = computed(() => clickRows.value.reduce((s, [, n]) => s + n, 0))

// next event first; the server sends newest first, which is what past events need
const eventGroups = computed(() => {
  const over = (e: ManagedEvent) => new Date(e.ends_at) <= new Date()
  return [
    { key: 'upcoming', rows: bySeries('upcoming', events.value.filter(e => !over(e)).reverse()) },
    { key: 'past', rows: bySeries('past', events.value.filter(over)) },
  ].filter(g => g.rows.length)
})

const openSeries = ref<string[]>([])
const toggleSeries = (key: string) => {
  openSeries.value = openSeries.value.includes(key) ? openSeries.value.filter(k => k !== key) : [...openSeries.value, key]
}
/** A weekly event is one card with its nearest date; the last card shown carries the button for the rest.
 *  Dates with another status (a cancelled week, one still in review) stay apart, so none is hidden. */
function bySeries(section: string, list: ManagedEvent[]) {
  const all = new Map<string, ManagedEvent[]>()
  for (const e of list) {
    const key = e.series_id ? `${section}:${e.series_id}:${e.status}` : e.id
    all.set(key, [...(all.get(key) ?? []), e])
  }
  return [...all].flatMap(([key, dates]) => {
    const open = openSeries.value.includes(key)
    const shown = open ? dates : dates.slice(0, 1)
    return shown.map((e, i) => ({ e, series: dates.length > 1 && i === shown.length - 1 ? { key, open, more: dates.length - 1 } : null }))
  })
}

async function loadSponsors() {
  if (!community.value) return
  // optional section: a failure (for example before the server function exists) must not break the page
  sponsors.value = await EventsService.mySponsors(community.value.id).catch(() => [])
}

async function answerSponsor(s: MySponsor, accept: boolean) {
  try {
    await EventsService.respondSponsor(s.id, accept)
    await loadSponsors()
  } catch (e) {
    await showError(e)
  }
}
const loading = ref(true)

// an approved event only allows soft edits on the server; the form tells the organizer which fields are locked
const canEdit = (e: ManagedEvent) => ['draft', 'rejected', 'approved'].includes(e.status) && new Date(e.ends_at) > new Date()

async function load() {
  try {
    community.value = await EventsService.getCommunity(slug.value)
    if (community.value?.can_manage) {
      termsVersion.value = await EventsService.organizerTermsToAccept()
      const [lim, evs] = await Promise.all([EventsService.getLimits(community.value.id), EventsService.myCommunityEvents(community.value.id)])
      limits.value = lim
      events.value = evs
      // only the community's own managers may see these, so an admin gets no box
      totals.value = await EventsService.communityInsights(community.value.id).catch(() => null)
      await loadSponsors()
    }
  } catch (e) {
    await showError(e)
  } finally {
    loading.value = false
  }
}
async function refresh(ev: CustomEvent) { await load(); (ev.target as HTMLIonRefresherElement).complete() }
onIonViewWillEnter(load)

async function cancel(e: ManagedEvent) {
  const reason = await askReason(t('events.manage.cancelTitle'), t('events.manage.cancelReason'))
  if (!reason) return
  try {
    await EventsService.cancelEvent(e.id, reason)
    await toast(t('events.manage.cancelled'))
    await load()
  } catch (err) {
    await showError(err)
  }
}
</script>

<style scoped>
.center { display: flex; justify-content: center; padding: 40px 0; }
.empty { text-align: center; padding: 40px 0; color: var(--ion-color-medium); }
.wrap { max-width: 560px; margin: 0 auto; display: flex; flex-direction: column; gap: 10px; padding-bottom: 32px; }
.plan { display: flex; justify-content: space-between; gap: 8px; padding: 10px 14px; border-radius: 14px; background: rgba(var(--ion-color-carrot-rgb), 0.1); font-size: 0.85rem; }
.section { margin: 12px 0 0; font-size: 0.74rem; font-weight: 800; text-transform: uppercase; letter-spacing: 0.05em; color: var(--ion-color-carrot); }
.totals { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
.totals div { display: flex; flex-direction: column; align-items: center; padding: 10px 4px; border-radius: 14px; border: 1px solid rgba(127, 127, 127, 0.18); }
.totals.three { grid-template-columns: repeat(3, 1fr); }
.reach { display: flex; flex-direction: column; gap: 8px; }
.reach .section { margin-bottom: 0; }
.totals b { font-size: 1.2rem; font-weight: 800; }
.totals small { font-size: 0.68rem; color: var(--ion-color-medium); text-align: center; }
.muted { margin: 0; color: var(--ion-color-medium); font-size: 0.85rem; text-align: center; }
.event { display: flex; flex-direction: column; gap: 4px; padding: 12px; border-radius: 16px; border: 1px solid rgba(127, 127, 127, 0.18); background: var(--ion-card-background, #fff); }
.top { display: flex; justify-content: space-between; gap: 8px; align-items: flex-start; }
.when { font-size: 0.82rem; color: var(--ion-color-medium); }
.tags { display: flex; flex-wrap: wrap; gap: 6px; }
.chip { padding: 2px 9px; border-radius: 999px; background: rgba(var(--ion-color-carrot-rgb), 0.12); font-size: 0.72rem; font-weight: 600; }
.hint { margin: 2px 0 0; font-size: 0.78rem; color: var(--ion-color-medium); }
.reason { margin: 2px 0 0; font-size: 0.8rem; color: var(--ion-color-danger); }
.pill { font-size: 0.7rem; font-weight: 700; padding: 3px 10px; border-radius: 999px; background: rgba(127, 127, 127, 0.16); white-space: nowrap; }
.pill.pending { background: rgba(var(--ion-color-carrot-rgb), 0.18); }
.pill.approved { background: var(--ion-color-carrot); color: #000; }
.more { margin-top: 6px; padding: 10px 0 2px; border: 0; border-top: 1px solid rgba(127, 127, 127, 0.18); background: none; color: inherit; font: inherit; font-size: 0.82rem; font-weight: 700; text-align: start; cursor: pointer; }
.btns { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 4px; }
</style>
