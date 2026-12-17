<template>
  <ion-page>
    <ion-header class="ion-no-border">
      <app-header :title="$t('events.apply.title')" show-back back-route="/communities" icon="none" />
    </ion-header>

    <ion-content class="ion-padding">
      <!-- Done -->
      <div v-if="submitted" class="done" data-testid="apply-done">
        <ion-icon :icon="checkmarkCircleOutline" color="carrot" class="done-icon" />
        <h1>{{ $t('events.apply.doneTitle') }}</h1>
        <p>{{ $t('events.apply.doneText') }}</p>
        <ion-button expand="block" color="carrot" mode="md" @click="router.replace('/communities')">
          {{ $t('events.apply.doneButton') }}
        </ion-button>
      </div>

      <form v-else class="form" @submit.prevent="submit">
        <p class="intro">{{ $t('events.apply.intro') }}</p>

        <label class="field">
          <span>{{ $t('events.apply.name') }}</span>
          <ion-input v-model="form.name" class="inp" :maxlength="120" data-testid="apply-name" />
        </label>

        <label class="field">
          <span>{{ $t('events.apply.type') }}</span>
          <ion-select v-model="form.type" interface="popover" class="inp" data-testid="apply-type">
            <ion-select-option v-for="ty in COMMUNITY_TYPES" :key="ty" :value="ty">{{ $t(`events.type.${ty}`) }}</ion-select-option>
          </ion-select>
          <small>{{ $t(`events.typeHelp.${form.type}`) }}</small>
        </label>

        <template v-if="form.type === 'study_circle'">
          <label class="field">
            <span>{{ $t('events.apply.parent') }}</span>
            <ion-select v-model="form.parentSlug" interface="popover" class="inp" data-testid="apply-parent">
              <ion-select-option v-for="p in parents" :key="p.slug" :value="p.slug">{{ p.name }}</ion-select-option>
            </ion-select>
            <small>{{ $t('events.apply.parentHelp') }}</small>
          </label>
          <label class="field">
            <span>{{ $t('events.apply.teacher') }}</span>
            <ion-input v-model="form.teacherName" class="inp" :maxlength="120" data-testid="apply-teacher" />
          </label>
        </template>

        <label class="field">
          <span>{{ $t('events.apply.city') }}</span>
          <ion-input v-model="form.city" class="inp" :maxlength="80" :placeholder="$t('events.apply.cityHint')" />
        </label>

        <label v-if="form.type === 'student_association'" class="field">
          <span>{{ $t('events.apply.campus') }}</span>
          <ion-input v-model="form.campus" class="inp" :maxlength="120" />
        </label>

        <label class="field">
          <span>{{ $t('events.apply.languages') }}</span>
          <ion-select v-model="form.languages" multiple interface="popover" class="inp">
            <ion-select-option v-for="l in EVENT_LANGUAGES" :key="l" :value="l">{{ $t(`events.language.${l}`) }}</ion-select-option>
          </ion-select>
        </label>

        <label class="field">
          <span>{{ $t('events.apply.about') }}</span>
          <ion-textarea v-model="form.about" class="inp" :rows="4" :maxlength="2000" />
        </label>

        <p class="section">{{ $t('events.apply.contactTitle') }}</p>
        <p class="hint">{{ $t('events.apply.contactHelp') }}</p>
        <label class="field"><span>Instagram</span><ion-input v-model="form.instagram" class="inp" type="url" placeholder="https://instagram.com/…" /></label>
        <label class="field"><span>Facebook</span><ion-input v-model="form.facebook" class="inp" type="url" placeholder="https://facebook.com/…" /></label>
        <label class="field"><span>LINE</span><ion-input v-model="form.line" class="inp" type="url" placeholder="https://line.me/…" /></label>
        <label class="field"><span>{{ $t('events.apply.website') }}</span><ion-input v-model="form.website" class="inp" type="url" placeholder="https://…" /></label>

        <p class="section">{{ $t('events.apply.proofTitle') }}</p>
        <p class="hint">{{ $t('events.apply.proofHelp') }}</p>
        <input type="file" accept="image/*,application/pdf" multiple class="file" data-testid="apply-proof" @change="onProof" />
        <ul v-if="proofFiles.length" class="files">
          <li v-for="(f, i) in proofFiles" :key="i">
            <span>{{ f.name }}</span>
            <button type="button" class="x" :aria-label="$t('common.delete')" @click="proofFiles.splice(i, 1)">×</button>
          </li>
        </ul>

        <ion-button type="submit" expand="block" color="carrot" mode="md" class="go" :disabled="!canSubmit || busy" data-testid="apply-submit">
          <ion-spinner v-if="busy" name="crescent" />
          <span v-else>{{ $t('events.apply.submit') }}</span>
        </ion-button>
      </form>
    </ion-content>
  </ion-page>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { IonPage, IonHeader, IonContent, IonInput, IonTextarea, IonSelect, IonSelectOption, IonButton, IonIcon, IonSpinner } from '@ionic/vue'
import { checkmarkCircleOutline } from 'ionicons/icons'
import AppHeader from '@/components/AppHeader.vue'
import { EventsService } from '@/services/EventsService'
import { useEventsUi } from '@/composables/useEventsUi'
import { COMMUNITY_TYPES, EVENT_LANGUAGES, type CommunityType } from '@/types/Events'

const router = useRouter()
const { showError } = useEventsUi()

const form = ref({
  name: '', type: 'student_association' as CommunityType, city: '', campus: '', languages: [] as string[],
  about: '', instagram: '', line: '', website: '', facebook: '', parentSlug: '', teacherName: '',
})
const proofFiles = ref<File[]>([])
const parents = ref<{ slug: string; name: string }[]>([])
const busy = ref(false)
const submitted = ref(false)

const hasContact = computed(() => !!(form.value.instagram.trim() || form.value.line.trim() || form.value.website.trim() || form.value.facebook.trim()))
const canSubmit = computed(() => {
  const f = form.value
  if (f.name.trim().length < 2) return false
  if (!hasContact.value) return false // an official contact is how members reach the community, so it is required
  if (f.type === 'study_circle' && (!f.parentSlug || !f.teacherName.trim())) return false
  return true
})

onMounted(async () => {
  try { parents.value = await EventsService.parentOptions() } catch (e) { console.warn('[apply] parents', e) }
})

function onProof(e: Event) {
  const input = e.target as HTMLInputElement
  for (const file of Array.from(input.files ?? [])) if (proofFiles.value.length < 5) proofFiles.value.push(file)
  input.value = ''
}

async function submit() {
  if (!canSubmit.value || busy.value) return
  busy.value = true
  try {
    const proofPaths: string[] = []
    for (const f of proofFiles.value) {
      const p = await EventsService.uploadProof(f)
      if (p) proofPaths.push(p)
    }
    await EventsService.applyCommunity({ ...form.value, proofPaths })
    submitted.value = true
  } catch (e) {
    await showError(e)
  } finally {
    busy.value = false
  }
}
</script>

<style scoped>
.form { display: flex; flex-direction: column; gap: 14px; max-width: 560px; margin: 0 auto; padding-bottom: 32px; }
.intro, .hint { margin: 0; color: var(--ion-color-medium); font-size: 0.88rem; line-height: 1.45; }
.field { display: flex; flex-direction: column; gap: 6px; }
.field > span { font-size: 0.82rem; font-weight: 700; }
.field small { color: var(--ion-color-medium); font-size: 0.75rem; }
.inp { --padding-start: 12px; --padding-end: 12px; border: 1px solid rgba(127, 127, 127, 0.28); border-radius: 12px; min-height: 46px; }
.section { margin: 10px 0 0; font-size: 0.74rem; font-weight: 800; text-transform: uppercase; letter-spacing: 0.05em; color: var(--ion-color-carrot); }
.file { font-size: 0.85rem; }
.files { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
.files li { display: flex; justify-content: space-between; gap: 8px; padding: 8px 12px; border-radius: 10px; background: rgba(var(--ion-color-carrot-rgb), 0.08); font-size: 0.82rem; }
.x { background: none; border: none; font-size: 1.2rem; line-height: 1; color: var(--ion-color-medium); cursor: pointer; }
.go { margin-top: 8px; }
.done { text-align: center; max-width: 460px; margin: 40px auto; display: flex; flex-direction: column; gap: 10px; }
.done-icon { font-size: 72px; align-self: center; }
.done h1 { margin: 0; font-size: 1.4rem; font-weight: 800; }
.done p { margin: 0 0 12px; color: var(--ion-color-medium); }
</style>
