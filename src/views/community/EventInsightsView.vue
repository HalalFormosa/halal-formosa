<template>
  <ion-page>
    <ion-header class="ion-no-border">
      <app-header :title="$t('events.insights.title')" show-back :back-route="event ? `/community/${event.community.slug}/manage` : '/communities'" icon="none" />
    </ion-header>

    <ion-content class="ion-padding">
      <div v-if="loading" class="center"><ion-spinner name="crescent" color="carrot" /></div>
      <p v-else-if="!event" class="notice" role="alert" data-testid="insights-missing">{{ $t('events.errors.event_not_found') }}</p>

      <div v-else class="wrap">
        <div>
          <p class="name">{{ event.title }}</p>
          <p class="muted">{{ formatEventWhen(event.starts_at, event.ends_at, locale) }}</p>
        </div>

        <template v-if="funnel">
          <p class="section">{{ $t('events.insights.reach') }}</p>
          <ul class="bars" data-testid="insights-reach">
            <li v-for="s in steps" :key="s.label">
              <span>{{ s.label }}</span><b>{{ s.n }}</b>
              <i aria-hidden="true"><em :style="{ width: barWidth(s.n, steps) }" /></i>
            </li>
          </ul>
          <p class="muted">{{ $t('events.member.funnelViews', { n: funnel.views }) }}</p>
        </template>

        <p v-if="problem" class="notice" role="alert" data-testid="insights-problem">{{ problem }}</p>

        <template v-if="insights">
          <p class="section">{{ $t('events.insights.attendance') }}</p>
          <div class="stats" data-testid="insights-attendance">
            <div><b>{{ insights.checked_in }}</b><small>{{ $t('events.door.checkedIn') }}</small></div>
            <div><b>{{ insights.walkins ?? 0 }}</b><small>{{ $t('events.door.walkins') }}</small></div>
            <div><b>{{ insights.checked_in + (insights.walkins ?? 0) }}</b><small>{{ $t('events.door.total') }}</small></div>
          </div>
          <ul class="lines">
            <li v-if="insights.show_up_rate != null">{{ $t('events.door.showUp', { n: insights.show_up_rate }) }}</li>
            <template v-if="insights.checked_in">
              <li>{{ $t('events.door.newReturning', { a: insights.new_attendees, b: insights.returning_attendees }) }}</li>
              <li data-testid="insights-gender">{{ $t('events.door.split', { b: insights.gender?.Male ?? 0, s: insights.gender?.Female ?? 0, o: insights.gender?.Unknown ?? 0 }) }}</li>
            </template>
          </ul>

          <template v-for="g in groups" :key="g.key">
            <p class="section">{{ $t(`events.insights.${g.key}`) }}</p>
            <ul v-if="g.rows.length" class="bars" :data-testid="`insights-${g.key}`">
              <li v-for="r in g.rows" :key="r.label">
                <span>{{ r.label }}</span><b>{{ r.n }}</b>
                <i aria-hidden="true"><em :style="{ width: barWidth(r.n, g.rows) }" /></i>
              </li>
            </ul>
            <p v-if="g.small" class="muted">{{ $t('events.insights.smallGroups') }}</p>
            <p v-else-if="!g.rows.length" class="muted">{{ $t('events.insights.noData') }}</p>
          </template>
          <p v-if="!insights.deep" class="notice" data-testid="insights-plus">{{ $t('events.insights.plusNote') }}</p>
          <p class="muted">{{ $t('events.door.insightsRule') }}</p>
        </template>

        <template v-if="attendance?.names.length">
          <p class="section">{{ $t('events.door.names') }}</p>
          <ul class="lines" data-testid="insights-names">
            <li v-for="(n, i) in attendance.names" :key="i">{{ n.is_private ? $t('events.door.privateName') : n.name }}</li>
          </ul>
          <p v-if="attendance.checked_in_privately" class="muted">{{ $t('events.door.privateCount', { n: attendance.checked_in_privately }) }}</p>
          <p class="muted">{{ $t('events.door.namesRule') }}</p>
        </template>
      </div>
    </ion-content>
  </ion-page>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { IonPage, IonHeader, IonContent, IonSpinner, onIonViewWillEnter } from '@ionic/vue'
import AppHeader from '@/components/AppHeader.vue'
import { EventsService, eventErrorCode } from '@/services/EventsService'
import { resolvedEventId } from '@/utils/eventLink'
import { formatEventWhen, useEventsUi } from '@/composables/useEventsUi'
import type { EventAttendance, EventDetail, EventFunnel, EventInsights, InsightCounts } from '@/types/Events'

const route = useRoute()
const { locale, t } = useI18n()
const { showError } = useEventsUi()

const event = ref<EventDetail | null>(null)
const funnel = ref<EventFunnel | null>(null)
const insights = ref<EventInsights | null>(null)
const attendance = ref<EventAttendance | null>(null)
const problem = ref('')
const loading = ref(true)

interface Row { label: string; n: number }
const barWidth = (n: number, rows: Row[]) => `${Math.round((100 * n) / Math.max(1, ...rows.map(r => r.n)))}%`

const steps = computed<Row[]>(() => (funnel.value ? [
  { label: t('events.member.funnelViewed'), n: funnel.value.viewers },
  { label: t('events.member.interested'), n: funnel.value.interested },
  { label: t('events.insights.going'), n: funnel.value.going },
  { label: t('events.member.funnelCheckedIn'), n: funnel.value.checked_in },
] : []))

const country = (code: string) => {
  try { return new Intl.DisplayNames([locale.value], { type: 'region' }).of(code) ?? code } catch { return code }
}
const AGES = ['under_18', '18_24', '25_34', '35_44', '45_plus']

/** Groups under 5 are never listed one by one: even their label could point at a person. */
const split = (counts: InsightCounts | undefined, label: (k: string) => string) => {
  const all = Object.entries(counts ?? {})
  return {
    rows: all.filter((e): e is [string, number] => typeof e[1] === 'number').map(([k, n]) => ({ label: label(k), n })),
    small: all.some(([, n]) => typeof n !== 'number'),
  }
}
const groups = computed(() => {
  if (!insights.value?.deep) return []
  const nationality = split(insights.value.nationality, country)
  nationality.rows.sort((a, b) => b.n - a.n)
  const ages = insights.value.age_bands ?? {}
  return [
    { key: 'nationality', ...nationality },
    { key: 'age', ...split(Object.fromEntries(AGES.filter(k => k in ages).map(k => [k, ages[k]])), k => t(`events.insights.ages.${k}`)) },
  ]
})

async function load() {
  const id = resolvedEventId(String(route.params.id))
  problem.value = ''
  try {
    event.value = await EventsService.getEvent(id)
    if (!event.value) return
    funnel.value = await EventsService.recordView(id) // organizers and admins are not counted, they get the numbers
    insights.value = await EventsService.getInsights(id)
    attendance.value = await EventsService.getAttendance(id)
  } catch (e) {
    const code = eventErrorCode(e)
    if (code === 'beyond_history_limit') problem.value = t('events.errors.beyond_history_limit')
    else if (code === 'not_allowed') problem.value = t('events.insights.organizersOnly')
    else await showError(e)
  } finally {
    loading.value = false
  }
}
onIonViewWillEnter(load)
</script>

<style scoped>
.center { display: flex; justify-content: center; padding: 40px 0; }
.wrap { max-width: 520px; margin: 0 auto; display: flex; flex-direction: column; gap: 10px; padding-bottom: 32px; }
.name { margin: 0; font-weight: 800; font-size: 1.1rem; overflow-wrap: anywhere; }
.muted { margin: 0; color: var(--ion-color-medium); font-size: 0.82rem; }
.section { margin: 12px 0 0; font-size: 0.74rem; font-weight: 800; text-transform: uppercase; letter-spacing: 0.05em; color: var(--ion-color-carrot); }
.notice { margin: 0; padding: 12px 14px; border-radius: 14px; background: rgba(127, 127, 127, 0.14); font-size: 0.86rem; }
.bars { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 10px; }
.bars li { display: grid; grid-template-columns: 1fr auto; gap: 4px 12px; font-size: 0.88rem; }
.bars i { grid-column: 1 / -1; height: 8px; border-radius: 4px; background: rgba(var(--ion-color-carrot-rgb), 0.14); overflow: hidden; }
.bars em { display: block; height: 100%; border-radius: 4px; background: var(--ion-color-carrot); }
.stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
.stats div { display: flex; flex-direction: column; align-items: center; padding: 10px 4px; border-radius: 14px; background: rgba(var(--ion-color-carrot-rgb), 0.12); }
.stats b { font-size: 1.4rem; font-weight: 800; }
.stats small { font-size: 0.7rem; color: var(--ion-color-medium); text-align: center; }
.lines { margin: 0; padding-inline-start: 18px; display: flex; flex-direction: column; gap: 3px; font-size: 0.88rem; }
</style>
