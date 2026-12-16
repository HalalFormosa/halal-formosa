<template>
  <ion-page>
    <ion-header>
      <app-header :title="$t('events.admin.eventsTitle')" :icon="calendarOutline" :showBack="true" />
    </ion-header>

    <ion-content class="ap-content ion-padding">
      <ion-refresher slot="fixed" @ionRefresh="refresh">
        <ion-refresher-content />
      </ion-refresher>

      <div v-if="loading" class="ap-state"><ion-spinner name="crescent" /></div>
      <p v-else-if="!rows.length" class="ap-state" data-testid="er-empty">{{ $t('events.admin.eventsEmpty') }}</p>

      <div v-for="e in rows" :key="e.id" class="ap-card" :data-testid="`er-${e.id}`">
        <div class="ap-row">
          <h3>{{ e.title }}</h3>
          <span class="ap-pill" :class="e.status === 'pending' ? 'info' : 'warn'">{{ $t(`events.status.${e.status}`) }}</span>
        </div>
        <p class="ap-small ap-muted">
          {{ e.community.name }} · {{ $t(`events.type.${e.community.type}`) }}<template v-if="e.community.city"> · {{ e.community.city }}</template>
        </p>
        <p class="when">{{ formatEventWhen(e.starts_at, e.ends_at, locale) }}</p>
        <p v-if="e.venue_text" class="ap-small">{{ e.venue_text }}</p>
        <p v-if="e.description" class="desc">{{ e.description }}</p>

        <div class="ap-wrap">
          <span class="ap-pill">{{ $t(`events.category.${e.category}`) }}</span>
          <span class="ap-pill info">{{ $t(`events.audience.${e.audience}`) }}</span>
          <span class="ap-pill">{{ $t(`events.food.${e.food}`) }}</span>
          <span v-if="e.fee_text" class="ap-pill">{{ e.fee_text }}</span>
        </div>

        <!-- The automatic pre-checks: only what needs a human is flagged -->
        <div class="checks" data-testid="er-checks">
          <p class="ap-small" :class="e.community.has_female_contact || e.audience !== 'sisters' ? 'ok' : 'ap-error'">
            {{ e.audience === 'sisters' ? (e.community.has_female_contact ? $t('events.admin.femaleOk') : $t('events.admin.femaleMissing')) : $t('events.admin.audienceOk') }}
          </p>
          <p class="ap-small" :class="!e.prayer_overlap || e.prayer_break ? 'ok' : 'ap-error'">
            {{ e.prayer_overlap ? (e.prayer_break ? $t('events.admin.prayerHandled', { text: e.prayer_break }) : $t('events.admin.prayerMissing')) : $t('events.admin.prayerNone') }}
          </p>
          <p v-for="f in e.review_flags" :key="f" class="ap-small ap-error">⚑ {{ $t(`events.flags.${f}`) }}</p>
          <p v-if="e.open_reports" class="ap-small ap-error">⚑ {{ $t('events.admin.reports', { n: e.open_reports }) }}</p>
          <template v-if="e.open_reports">
            <ion-button v-if="!reports[e.id]" size="small" fill="clear" color="medium" mode="md" :data-testid="`er-reasons-${e.id}`" @click="showReasons(e)">
              {{ $t('events.admin.showReasons') }}
            </ion-button>
            <ul v-else class="reasons" :data-testid="`er-reason-list-${e.id}`">
              <li v-for="(r, i) in reports[e.id]" :key="i">
                <b>{{ $t(`events.report.reason.${r.reason}`) }}</b><template v-if="r.note">: {{ r.note }}</template>
              </li>
            </ul>
          </template>
        </div>

        <div class="btns">
          <ion-button size="small" color="carrot" mode="md" :data-testid="`er-approve-${e.id}`" @click="approve(e)">
            {{ e.status === 'hidden' ? $t('events.admin.restore') : $t('events.admin.approve') }}
          </ion-button>
          <ion-button size="small" fill="outline" color="danger" mode="md" :data-testid="`er-reject-${e.id}`" @click="decide(e, 'reject')">
            {{ $t('events.admin.reject') }}
          </ion-button>
          <ion-button v-if="e.status === 'approved'" size="small" fill="outline" color="medium" mode="md" @click="decide(e, 'hide')">
            {{ $t('events.admin.hide') }}
          </ion-button>
        </div>
      </div>
    </ion-content>
  </ion-page>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { IonPage, IonHeader, IonContent, IonButton, IonSpinner, IonRefresher, IonRefresherContent, onIonViewWillEnter } from '@ionic/vue'
import { calendarOutline } from 'ionicons/icons'
import AppHeader from '@/components/AppHeader.vue'
import '@/views/admin/adminPage.css'
import { EventsService } from '@/services/EventsService'
import { formatEventWhen, useEventsUi } from '@/composables/useEventsUi'
import type { AdminQueueEvent, EventReportRow } from '@/types/Events'

const { t, locale } = useI18n()
const { showError, askReason, toast } = useEventsUi()
const rows = ref<AdminQueueEvent[]>([])
const loading = ref(true)
const reports = ref<Record<string, EventReportRow[]>>({})

async function load() {
  loading.value = true
  try { rows.value = await EventsService.adminEventQueue() } catch (e) { await showError(e) } finally { loading.value = false }
}
async function refresh(ev: CustomEvent) { await load(); (ev.target as HTMLIonRefresherElement).complete() }
onIonViewWillEnter(load)

async function showReasons(e: AdminQueueEvent) {
  try { reports.value = { ...reports.value, [e.id]: await EventsService.adminEventReports(e.id) } } catch (err) { await showError(err) }
}

async function approve(e: AdminQueueEvent) {
  try {
    await EventsService.adminReviewEvent(e.id, 'approve', '')
    await toast(t('events.admin.approved'))
    await load()
  } catch (err) { await showError(err) }
}

async function decide(e: AdminQueueEvent, decision: 'reject' | 'hide') {
  const reason = await askReason(t(`events.admin.${decision}`), t('events.admin.reasonHint'))
  if (!reason) return
  try {
    await EventsService.adminReviewEvent(e.id, decision, reason)
    await load()
  } catch (err) { await showError(err) }
}
</script>

<style scoped>
.when { margin: 4px 0; font-weight: 700; font-size: 0.88rem; }
.desc { margin: 6px 0; font-size: 0.86rem; line-height: 1.45; white-space: pre-line; }
.checks { margin: 8px 0; padding: 8px 10px; border-radius: 10px; background: rgba(127, 127, 127, 0.08); }
.checks p { margin: 2px 0; }
.checks .ok { color: var(--ion-color-medium); }
.reasons { margin: 4px 0 0; padding-inline-start: 18px; font-size: 0.8rem; }
.btns { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 8px; }
</style>
