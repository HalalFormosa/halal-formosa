<template>
  <ion-page>
    <ion-header>
      <app-header :title="$t('events.admin.communitiesTitle')" :icon="peopleOutline" :showBack="true" />
    </ion-header>

    <ion-content class="ap-content ion-padding">
      <ion-refresher slot="fixed" @ionRefresh="refresh">
        <ion-refresher-content />
      </ion-refresher>

      <ion-segment :value="status" class="ap-segment" @ionChange="onStatus($event.detail.value as string)">
        <ion-segment-button v-for="s in STATUSES" :key="s" :value="s" :data-testid="`cr-tab-${s}`">
          <ion-label>{{ $t(`events.status.${s}`) }}</ion-label>
        </ion-segment-button>
      </ion-segment>

      <div v-if="loading" class="ap-state"><ion-spinner name="crescent" /></div>
      <p v-else-if="!rows.length" class="ap-state" data-testid="cr-empty">{{ $t('events.admin.communitiesEmpty') }}</p>

      <div v-for="c in rows" :key="c.id" class="ap-card" :data-testid="`cr-${c.id}`">
        <div class="ap-row">
          <h3>{{ c.name }}</h3>
          <span class="ap-pill" :class="pillClass(c.status)">{{ $t(`events.status.${c.status}`) }}</span>
        </div>
        <p class="ap-small ap-muted">
          {{ $t(`events.type.${c.type}`) }}<template v-if="c.city"> · {{ c.city }}</template><template v-if="c.campus"> · {{ c.campus }}</template>
        </p>
        <p v-if="c.teacher_name" class="ap-small">{{ $t('events.community.teacher', { name: c.teacher_name }) }}</p>
        <p v-if="c.about" class="about">{{ c.about }}</p>
        <p class="ap-small ap-muted">
          {{ $t('events.admin.applicant') }}: {{ c.applicant_name || '–' }} · {{ new Date(c.created_at).toLocaleDateString(locale) }}
        </p>

        <div class="ap-wrap links">
          <a v-if="c.instagram_url" :href="c.instagram_url" target="_blank" rel="noopener">Instagram</a>
          <a v-if="c.facebook_url" :href="c.facebook_url" target="_blank" rel="noopener">Facebook</a>
          <a v-if="c.line_url" :href="c.line_url" target="_blank" rel="noopener">LINE</a>
          <a v-if="c.website" :href="c.website" target="_blank" rel="noopener">{{ $t('events.apply.website') }}</a>
        </div>

        <div v-if="c.proof_paths.length" class="ap-wrap">
          <button v-for="(p, i) in c.proof_paths" :key="p" type="button" class="ap-link" :data-testid="`cr-proof-${c.id}-${i}`" @click="openProof(p)">
            {{ $t('events.admin.proof', { n: i + 1 }) }}
          </button>
        </div>
        <p v-else class="ap-small ap-muted">{{ $t('events.admin.noProof') }}</p>

        <p v-if="c.review_note" class="ap-small ap-error">{{ c.review_note }}</p>

        <div v-if="c.status === 'verified'" class="plan-row">
          <span class="ap-small">{{ $t('events.admin.plan') }}</span>
          <ion-select :value="c.plan" interface="popover" class="plan-select" :data-testid="`cr-plan-${c.id}`" @ionChange="setPlan(c, $event.detail.value)">
            <ion-select-option v-for="p in PLANS" :key="p" :value="p">{{ $t(`events.plan.${p}`) }}</ion-select-option>
          </ion-select>
        </div>

        <div class="btns">
          <ion-button v-if="c.status !== 'verified'" size="small" color="carrot" mode="md" :data-testid="`cr-verify-${c.id}`" @click="verify(c)">
            {{ $t('events.admin.verify') }}
          </ion-button>
          <ion-button v-if="c.status === 'pending'" size="small" fill="outline" color="danger" mode="md" :data-testid="`cr-reject-${c.id}`" @click="decide(c, 'rejected')">
            {{ $t('events.admin.reject') }}
          </ion-button>
          <ion-button v-if="c.status === 'verified'" size="small" fill="outline" color="danger" mode="md" :data-testid="`cr-suspend-${c.id}`" @click="decide(c, 'suspended')">
            {{ $t('events.admin.suspend') }}
          </ion-button>
        </div>
      </div>
    </ion-content>
  </ion-page>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  IonPage, IonHeader, IonContent, IonButton, IonSpinner, IonSegment, IonSegmentButton, IonLabel, IonSelect, IonSelectOption,
  IonRefresher, IonRefresherContent, onIonViewWillEnter,
} from '@ionic/vue'
import { peopleOutline } from 'ionicons/icons'
import AppHeader from '@/components/AppHeader.vue'
import '@/views/admin/adminPage.css'
import { EventsService } from '@/services/EventsService'
import { useEventsUi } from '@/composables/useEventsUi'
import type { AdminCommunityRow, CommunityStatus } from '@/types/Events'

const STATUSES: CommunityStatus[] = ['pending', 'verified', 'rejected', 'suspended']
const PLANS = ['free', 'plus', 'campus']
const { t, locale } = useI18n()
const { showError, askReason, toast } = useEventsUi()

const status = ref<CommunityStatus>('pending')
const rows = ref<AdminCommunityRow[]>([])
const loading = ref(true)

const pillClass = (s: CommunityStatus) => (s === 'verified' ? 'good' : s === 'pending' ? 'info' : 'bad')

async function load() {
  loading.value = true
  try { rows.value = await EventsService.adminListCommunities(status.value) } catch (e) { await showError(e) } finally { loading.value = false }
}
function onStatus(v: string) { status.value = v as CommunityStatus; load() }
async function refresh(ev: CustomEvent) { await load(); (ev.target as HTMLIonRefresherElement).complete() }
onIonViewWillEnter(load)

async function openProof(path: string) {
  const url = await EventsService.proofUrl(path)
  if (url) window.open(url, '_blank', 'noopener')
  else await toast(t('common.error'), 'danger')
}

async function verify(c: AdminCommunityRow) {
  try {
    await EventsService.adminReviewCommunity(c.id, 'verified', '')
    await toast(t('events.admin.verified'))
    await load()
  } catch (e) { await showError(e) }
}

async function decide(c: AdminCommunityRow, next: 'rejected' | 'suspended') {
  const reason = await askReason(t(`events.admin.${next === 'rejected' ? 'reject' : 'suspend'}`), t('events.admin.reasonHint'))
  if (!reason) return
  try {
    await EventsService.adminReviewCommunity(c.id, next, reason)
    await load()
  } catch (e) { await showError(e) }
}

async function setPlan(c: AdminCommunityRow, plan: string) {
  if (plan === c.plan) return
  try {
    await EventsService.adminSetCommunityPlan(c.id, plan)
    c.plan = plan as AdminCommunityRow['plan']
    await toast(t('events.admin.planSaved'))
  } catch (e) { await showError(e) }
}
</script>

<style scoped>
.about { margin: 6px 0; font-size: 0.88rem; line-height: 1.45; white-space: pre-line; }
.links a { color: var(--ion-color-carrot); font-weight: 700; font-size: 0.85rem; }
.plan-row { display: flex; align-items: center; gap: 10px; margin-top: 8px; }
.plan-select { max-width: 160px; }
.btns { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 10px; }
</style>
