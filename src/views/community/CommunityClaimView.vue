<template>
  <ion-page>
    <ion-header class="ion-no-border">
      <app-header :title="$t('events.claim.title')" show-back :back-route="`/community/${slug}`" icon="none" />
    </ion-header>

    <ion-content class="ion-padding">
      <div v-if="loading" class="center"><ion-spinner name="crescent" color="carrot" /></div>
      <div v-else-if="!community" class="empty"><h3>{{ $t('events.community.notFound') }}</h3></div>

      <div v-else-if="code" class="wrap" data-testid="claim-done">
        <h2>{{ $t('events.claim.sentTitle') }}</h2>
        <p>{{ $t('events.claim.sentBody') }}</p>
        <div class="code" data-testid="claim-code">{{ code }}</div>
        <p class="hint">{{ $t('events.claim.codeHelp') }}</p>
        <ion-button expand="block" color="carrot" mode="md" @click="pushOrBack(router, `/community/${slug}`)">{{ $t('events.claim.done') }}</ion-button>
      </div>

      <div v-else class="wrap">
        <h2>{{ community.name }}</h2>
        <p class="hint">{{ $t('events.claim.intro') }}</p>

        <label class="field"><span>{{ $t('events.claim.role') }}</span>
          <ion-input v-model="role" class="inp" :maxlength="80" :placeholder="$t('events.claim.rolePlaceholder')" data-testid="claim-role" />
        </label>
        <label class="field"><span>{{ $t('events.claim.contact') }}</span>
          <ion-input v-model="contact" class="inp" :maxlength="200" :placeholder="$t('events.claim.contactPlaceholder')" data-testid="claim-contact" />
        </label>
        <label class="field"><span>{{ $t('events.claim.message') }}</span>
          <ion-textarea v-model="message" class="inp" :rows="3" :maxlength="1000" data-testid="claim-message" />
        </label>

        <p class="section">{{ $t('events.claim.proofTitle') }}</p>
        <p class="hint">{{ $t('events.claim.proofHelp') }}</p>
        <input type="file" accept="image/*,application/pdf" multiple data-testid="claim-proof" @change="onProof" />
        <ul v-if="files.length" class="files"><li v-for="(f, i) in files" :key="i">{{ f.name }}</li></ul>

        <ion-button expand="block" color="carrot" mode="md" :disabled="busy || !canSend" data-testid="claim-submit" @click="submit">{{ $t('events.claim.submit') }}</ion-button>
      </div>
    </ion-content>
  </ion-page>
</template>

<script setup lang="ts">
import { pushOrBack } from '@/utils/pushOrBack'
import { ref, computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { IonPage, IonHeader, IonContent, IonButton, IonInput, IonTextarea, IonSpinner, onIonViewWillEnter } from '@ionic/vue'
import AppHeader from '@/components/AppHeader.vue'
import { EventsService } from '@/services/EventsService'
import { useEventsUi } from '@/composables/useEventsUi'
import type { CommunityPage } from '@/types/Events'

const route = useRoute()
const router = useRouter()
const { showError } = useEventsUi()

const slug = computed(() => String(route.params.slug))
const community = ref<CommunityPage | null>(null)
const loading = ref(true)
const busy = ref(false)
const role = ref('')
const contact = ref('')
const message = ref('')
const files = ref<File[]>([])
const code = ref('')

const canSend = computed(() => role.value.trim().length >= 2 && contact.value.trim().length >= 3)

onIonViewWillEnter(async () => {
  try {
    community.value = await EventsService.getCommunity(slug.value)
  } catch (e) {
    await showError(e)
  } finally {
    loading.value = false
  }
})

function onProof(e: Event) {
  files.value = Array.from((e.target as HTMLInputElement).files ?? []).slice(0, 5)
}

async function submit() {
  if (!community.value || busy.value) return
  busy.value = true
  try {
    const paths: string[] = []
    for (const f of files.value) {
      const p = await EventsService.uploadProof(f)
      if (p) paths.push(p)
    }
    code.value = await EventsService.submitClaim(community.value.id, role.value, contact.value, message.value, paths)
  } catch (e) {
    await showError(e)
  } finally {
    busy.value = false
  }
}
</script>

<style scoped>
.center { display: flex; justify-content: center; padding: 40px 0; }
.empty { text-align: center; padding: 40px 0; color: var(--ion-color-medium); }
.wrap { max-width: 560px; margin: 0 auto; display: flex; flex-direction: column; gap: 10px; padding-bottom: 32px; }
h2 { margin: 0; font-size: 1.2rem; font-weight: 800; }
.hint { margin: 0; font-size: 0.85rem; color: var(--ion-color-medium); }
.section { margin: 8px 0 0; font-size: 0.74rem; font-weight: 800; text-transform: uppercase; letter-spacing: 0.05em; color: var(--ion-color-carrot); }
.field { display: flex; flex-direction: column; gap: 4px; font-size: 0.82rem; font-weight: 600; }
.inp { border: 1px solid rgba(127, 127, 127, 0.3); border-radius: 12px; --padding-start: 12px; --padding-end: 12px; min-height: 44px; }
.files { margin: 0; padding-left: 18px; font-size: 0.82rem; }
.code { align-self: center; padding: 14px 26px; border-radius: 14px; border: 2px solid var(--ion-color-carrot); font-size: 1.6rem; font-weight: 800; letter-spacing: 0.12em; user-select: all; }
</style>
