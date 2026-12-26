<template>
  <ion-page>
    <ion-header class="ion-no-border">
      <app-header :title="isEdit ? $t('events.form.editTitle') : $t('events.form.newTitle')" show-back :back-route="`/community/${slug}/manage`" icon="none" />
    </ion-header>

    <ion-content class="ion-padding">
      <div v-if="loading" class="center"><ion-spinner name="crescent" color="carrot" /></div>

      <form v-else class="form" @submit.prevent="onSubmit">
        <p v-if="locked" class="note" data-testid="form-locked">{{ $t('events.form.lockedNote') }}</p>

        <label class="field">
          <span>{{ $t('events.form.title') }}</span>
          <ion-input v-model="form.title" class="inp" :maxlength="140" :disabled="locked" data-testid="form-title" />
        </label>

        <div class="field">
          <span>{{ $t('events.form.category') }}</span>
          <div class="cats" role="radiogroup" :aria-label="$t('events.form.category')">
            <button
              v-for="c in EVENT_CATEGORIES" :key="c" type="button" role="radio" class="seg-btn"
              :class="{ on: form.category === c }" :aria-checked="form.category === c" :data-testid="`category-${c}`" @click="form.category = c"
            ><ion-icon v-if="EVENT_CATEGORY_ICONS[c]" :icon="EVENT_CATEGORY_ICONS[c]" aria-hidden="true" />{{ $t(`events.category.${c}`) }}</button>
          </div>
        </div>

        <label class="field">
          <span>{{ $t('events.form.description') }}</span>
          <ion-textarea v-model="form.description" class="inp" :rows="4" :maxlength="4000" />
        </label>

        <div class="row">
          <label class="field">
            <span>{{ $t('events.form.starts') }}</span>
            <input v-model="startLocal" type="datetime-local" class="native" :disabled="locked" data-testid="form-start" />
          </label>
          <label class="field">
            <span>{{ $t('events.form.ends') }}</span>
            <input v-model="endLocal" type="datetime-local" class="native" :disabled="locked" data-testid="form-end" />
          </label>
        </div>

        <label v-if="!isEdit" class="field">
          <span>{{ $t('events.form.repeat') }}</span>
          <ion-select v-model="form.repeatWeeks" interface="popover" class="inp" data-testid="form-repeat">
            <ion-select-option :value="0">{{ $t('events.form.repeatNone') }}</ion-select-option>
            <ion-select-option v-for="n in [3, 7, 11]" :key="n" :value="n">{{ $t('events.form.repeatWeeks', { n: n + 1 }) }}</ion-select-option>
          </ion-select>
          <small>{{ $t('events.form.repeatHelp') }}</small>
        </label>

        <label class="field">
          <span>{{ $t('events.form.venue') }}</span>
          <ion-input v-model="form.venueText" class="inp" :maxlength="250" :disabled="locked" :placeholder="$t('events.form.venueHint')" data-testid="form-venue" />
        </label>

        <!-- Prayer check: the app reads the prayer times and asks for a break when one falls inside the event -->
        <div v-if="prayers.length" class="prayer" data-testid="prayer-check">
          <strong>{{ $t('events.form.prayerTitle') }}</strong>
          <p>
            <template v-for="(p, i) in prayers" :key="p.name">{{ i ? ', ' : '' }}{{ $t(`events.prayer.${p.name}`) }} {{ p.time }}</template>
            {{ $t('events.form.prayerFalls') }}
          </p>
          <label class="field">
            <span>{{ $t('events.form.prayerBreak') }}</span>
            <ion-input v-model="form.prayerBreak" class="inp" :maxlength="120" data-testid="form-prayer-break" />
            <small>{{ $t('events.form.prayerHelp') }}</small>
          </label>
        </div>

        <div class="field">
          <span>{{ $t('events.form.audience') }}</span>
          <div class="seg" role="radiogroup" :aria-label="$t('events.form.audience')">
            <button
              v-for="a in EVENT_AUDIENCES" :key="a" type="button" role="radio" class="seg-btn"
              :class="{ on: form.audience === a }" :aria-checked="form.audience === a" :disabled="locked"
              :data-testid="`audience-${a}`" @click="form.audience = a"
            >{{ $t(`events.audience.${a}`) }}</button>
          </div>
          <small>{{ $t(`events.audienceHelp.${form.audience}`) }}</small>
        </div>

        <label v-if="form.audience === 'sisters'" class="field">
          <span>{{ $t('events.form.room') }}</span>
          <ion-input v-model="form.roomDetails" class="inp" :maxlength="300" data-testid="form-room" />
          <small>{{ $t('events.form.roomHelp') }}</small>
        </label>

        <label class="field">
          <span>{{ $t('events.form.food') }}</span>
          <ion-select v-model="form.food" interface="popover" class="inp">
            <ion-select-option v-for="f in EVENT_FOODS" :key="f" :value="f">{{ $t(`events.food.${f}`) }}</ion-select-option>
          </ion-select>
        </label>

        <label class="field">
          <span>{{ $t('events.form.fee') }}</span>
          <ion-input v-model="form.feeText" class="inp" :maxlength="120" :placeholder="$t('events.form.feeHint')" />
          <small>{{ $t('events.form.feeHelp') }}</small>
        </label>

        <label class="field">
          <span>{{ $t('events.form.languages') }}</span>
          <ion-select v-model="form.languages" multiple interface="popover" class="inp">
            <ion-select-option v-for="l in EVENT_LANGUAGES" :key="l" :value="l">{{ $t(`events.language.${l}`) }}</ion-select-option>
          </ion-select>
        </label>

        <label v-if="isStudyCircle" class="field">
          <span>{{ $t('events.form.teacher') }}</span>
          <ion-input v-model="form.teacherName" class="inp" :maxlength="120" />
        </label>

        <!-- The organizer confirms the rules before anything goes to review -->
        <div v-if="!isApproved" class="confirm" data-testid="form-confirm">
          <p>{{ $t('events.form.confirmTitle') }}</p>
          <label class="check"><input v-model="confirmNoAlcohol" type="checkbox" data-testid="confirm-alcohol" /> {{ $t('events.form.confirmAlcohol') }}</label>
          <label class="check"><input v-model="confirmNoDraw" type="checkbox" data-testid="confirm-draw" /> {{ $t('events.form.confirmDraw') }}</label>
          <small>{{ $t('events.form.reviewNote') }}</small>
        </div>

        <ion-button type="button" expand="block" fill="outline" color="carrot" mode="md" :disabled="busy || !canSave" data-testid="form-save" @click="save(false)">
          {{ isApproved ? $t('common.save') : $t('events.form.saveDraft') }}
        </ion-button>
        <ion-button v-if="!isApproved" type="submit" expand="block" color="carrot" mode="md" :disabled="busy || !canSave || !confirmed" data-testid="form-submit">
          <ion-spinner v-if="busy" name="crescent" />
          <span v-else>{{ $t('events.form.submitReview') }}</span>
        </ion-button>
      </form>
    </ion-content>
  </ion-page>
</template>

<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { IonPage, IonHeader, IonContent, IonInput, IonTextarea, IonSelect, IonSelectOption, IonButton, IonIcon, IonSpinner, onIonViewWillEnter } from '@ionic/vue'
import AppHeader from '@/components/AppHeader.vue'
import { EventsService } from '@/services/EventsService'
import { resolvedEventId } from '@/utils/eventLink'
import { useEventsUi } from '@/composables/useEventsUi'
import { prayersDuringEvent } from '@/utils/eventPrayer'
import { usePrayerSettings } from '@/composables/usePrayerSettings'
import { EVENT_CATEGORY_ICONS } from '@/utils/eventCategories'
import { EVENT_AUDIENCES, EVENT_CATEGORIES, EVENT_FOODS, EVENT_LANGUAGES, type CommunityPage, type EventFormInput } from '@/types/Events'

const route = useRoute()
const router = useRouter()
const { t } = useI18n()
const { showError, toast } = useEventsUi()
const { settings: prayerSettings } = usePrayerSettings()

const isEdit = computed(() => !!route.params.id)
const loading = ref(true)
const busy = ref(false)
const community = ref<CommunityPage | null>(null)
const slug = ref(String(route.params.slug ?? ''))
const status = ref<string>('draft')
const confirmNoAlcohol = ref(false)
const confirmNoDraw = ref(false)

const blank = (communityId: string): EventFormInput => ({
  id: null, communityId, title: '', description: '', startsAt: '', endsAt: '', locationId: null, venueText: '',
  lat: null, lng: null, category: null, audience: 'mixed', languages: [], food: 'none', feeText: '', prayerOverlap: false,
  prayerBreak: '', teacherName: '', roomDetails: '', repeatWeeks: 0,
})
const form = ref<EventFormInput>(blank(''))

// <input type="datetime-local"> works with local "YYYY-MM-DDTHH:mm" text; the server wants a real instant
const pad = (n: number) => String(n).padStart(2, '0')
const toLocalInput = (iso: string) => {
  if (!iso) return ''
  const d = new Date(iso)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}
const startLocal = computed({ get: () => toLocalInput(form.value.startsAt), set: (v: string) => { form.value.startsAt = v ? new Date(v).toISOString() : '' } })
const endLocal = computed({ get: () => toLocalInput(form.value.endsAt), set: (v: string) => { form.value.endsAt = v ? new Date(v).toISOString() : '' } })

const isApproved = computed(() => status.value === 'approved')
// an approved event keeps its title, time, audience and venue: people already said "going" to them
const locked = computed(() => isApproved.value)
const isStudyCircle = computed(() => community.value?.type === 'study_circle')
const confirmed = computed(() => confirmNoAlcohol.value && confirmNoDraw.value)

const prayers = computed(() => {
  if (!form.value.startsAt || !form.value.endsAt) return []
  return prayersDuringEvent(new Date(form.value.startsAt), new Date(form.value.endsAt), null, prayerSettings.value)
})
watch(prayers, (list) => {
  form.value.prayerOverlap = list.length > 0
  if (list.length && !form.value.prayerBreak.trim()) {
    form.value.prayerBreak = t('events.form.prayerSuggestion', { prayer: t(`events.prayer.${list[0].name}`), time: list[0].time })
  }
  if (!list.length) form.value.prayerBreak = ''
})

const canSave = computed(() => {
  const f = form.value
  if (!f.category || f.title.trim().length < 3 || !f.startsAt || !f.endsAt || !f.venueText.trim()) return false
  if (new Date(f.endsAt) <= new Date(f.startsAt)) return false
  if (f.prayerOverlap && !f.prayerBreak.trim()) return false
  return true
})

async function load() {
  loading.value = true
  try {
    if (isEdit.value) {
      const ev = await EventsService.getEventForEdit(resolvedEventId(String(route.params.id)))
      if (!ev) { router.replace('/communities'); return }
      status.value = ev.status
      const c = await EventsService.communityBasics(ev.community_id)
      community.value = c
      slug.value = c?.slug ?? slug.value
      form.value = {
        ...blank(ev.community_id), id: ev.id, title: ev.title, description: ev.description ?? '', startsAt: ev.starts_at,
        endsAt: ev.ends_at, locationId: ev.location_id, venueText: ev.venue_text ?? '', lat: ev.lat, lng: ev.lng,
        category: ev.category, audience: ev.audience, languages: ev.languages ?? [], food: ev.food, feeText: ev.fee_text ?? '',
        prayerOverlap: ev.prayer_overlap, prayerBreak: ev.prayer_break ?? '', teacherName: ev.teacher_name ?? '',
        coverPath: ev.cover_path,
      }
    } else {
      community.value = await EventsService.getCommunity(slug.value)
      if (!community.value?.can_manage) { router.replace('/communities'); return }
      status.value = 'draft'
      form.value = blank(community.value.id)
      if (community.value.teacher_name) form.value.teacherName = community.value.teacher_name
    }
  } catch (e) {
    await showError(e)
  } finally {
    loading.value = false
  }
}
onIonViewWillEnter(load)

async function save(thenSubmit: boolean) {
  if (busy.value || !canSave.value) return
  busy.value = true
  try {
    const id = await EventsService.saveEvent(form.value)
    if (thenSubmit) {
      const result = await EventsService.submitEvent(id, confirmed.value)
      await toast(t(result === 'approved' ? 'events.form.publishedNow' : 'events.form.sentForReview'))
    } else {
      await toast(t('events.form.saved'))
    }
    router.replace(`/community/${slug.value}/manage`)
  } catch (e) {
    await showError(e)
  } finally {
    busy.value = false
  }
}
const onSubmit = () => save(true)
</script>

<style scoped>
.center { display: flex; justify-content: center; padding: 40px 0; }
.form { display: flex; flex-direction: column; gap: 14px; max-width: 560px; margin: 0 auto; padding-bottom: 40px; }
.field { display: flex; flex-direction: column; gap: 6px; }
.field > span { font-size: 0.82rem; font-weight: 700; }
.field small { color: var(--ion-color-medium); font-size: 0.75rem; line-height: 1.4; }
.row { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
@media (max-width: 420px) { .row { grid-template-columns: 1fr; } }
.inp { --padding-start: 12px; --padding-end: 12px; border: 1px solid rgba(127, 127, 127, 0.28); border-radius: 12px; min-height: 46px; }
.native { min-height: 46px; padding: 0 12px; border: 1px solid rgba(127, 127, 127, 0.28); border-radius: 12px; font: inherit; background: transparent; color: inherit; }
.note { margin: 0; padding: 10px 12px; border-radius: 12px; background: rgba(var(--ion-color-carrot-rgb), 0.1); font-size: 0.82rem; }
.prayer { padding: 12px; border-radius: 14px; border: 1px solid rgba(var(--ion-color-carrot-rgb), 0.5); background: rgba(var(--ion-color-carrot-rgb), 0.08); display: flex; flex-direction: column; gap: 6px; }
.prayer p { margin: 0; font-size: 0.85rem; }
.seg { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
@media (max-width: 420px) { .seg { grid-template-columns: repeat(2, 1fr); } }
.cats { display: flex; flex-wrap: wrap; gap: 6px; }
.cats .seg-btn { display: inline-flex; align-items: center; gap: 6px; padding: 10px 14px; }
.cats ion-icon { font-size: 1rem; }
.seg-btn { padding: 10px 4px; border-radius: 12px; border: 1px solid rgba(127, 127, 127, 0.3); background: transparent; color: inherit; font: inherit; font-size: 0.8rem; font-weight: 600; cursor: pointer; }
.seg-btn.on { background: var(--ion-color-carrot); border-color: var(--ion-color-carrot); color: #000; }
.seg-btn:disabled { opacity: 0.55; cursor: default; }
.confirm { display: flex; flex-direction: column; gap: 8px; padding: 12px; border-radius: 14px; border: 1px solid rgba(127, 127, 127, 0.25); }
.confirm p { margin: 0; font-weight: 700; font-size: 0.88rem; }
.confirm small { color: var(--ion-color-medium); font-size: 0.75rem; }
.check { display: flex; gap: 8px; align-items: flex-start; font-size: 0.85rem; line-height: 1.35; }
.check input { margin-top: 3px; accent-color: var(--ion-color-carrot); }
</style>
