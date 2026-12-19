<template>
  <div class="terms" data-testid="organizer-terms">
    <h2>{{ $t('events.terms.title') }}</h2>
    <p>{{ $t('events.terms.intro') }}</p>
    <ul>
      <li v-for="k in POINTS" :key="k">{{ $t(`events.terms.${k}`) }}</li>
    </ul>
    <label class="agree">
      <input v-model="agreed" type="checkbox" data-testid="terms-checkbox" />
      <span>{{ $t('events.terms.agree') }}</span>
    </label>
    <a :href="TERMS_URL" target="_blank" rel="noopener" data-testid="terms-link">{{ $t('events.terms.read') }}</a>
    <ion-button expand="block" color="carrot" mode="md" :disabled="!agreed || busy" data-testid="terms-accept" @click="accept">
      {{ $t('events.terms.continue') }}
    </ion-button>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { IonButton } from '@ionic/vue'
import { EventsService } from '@/services/EventsService'
import { useEventsUi } from '@/composables/useEventsUi'

const props = defineProps<{ version: number }>()
const emit = defineEmits<{ accepted: [] }>()

const TERMS_URL = 'https://halalformosa.com/organizer-terms'
const POINTS = ['realEvents', 'halalSafe', 'namesUse', 'namesKeep', 'sisters'] as const

const { showError } = useEventsUi()
const agreed = ref(false)
const busy = ref(false)

async function accept() {
  if (!agreed.value || busy.value) return
  busy.value = true
  try {
    await EventsService.acceptOrganizerTerms(props.version)
    emit('accepted')
  } catch (e) {
    await showError(e)
  } finally {
    busy.value = false
  }
}
</script>

<style scoped>
.terms { display: flex; flex-direction: column; gap: 12px; padding: 18px; border-radius: 18px; border: 1px solid rgba(127, 127, 127, 0.2); background: var(--ion-card-background, #fff); }
h2 { margin: 0; font-size: 1.15rem; font-weight: 800; }
p { margin: 0; font-size: 0.9rem; }
ul { margin: 0; padding-inline-start: 20px; display: flex; flex-direction: column; gap: 8px; font-size: 0.9rem; }
li::marker { color: var(--ion-color-carrot); }
.agree { display: flex; gap: 10px; align-items: center; min-height: 44px; font-size: 0.9rem; font-weight: 600; cursor: pointer; }
.agree input { width: 22px; height: 22px; flex: none; margin: 0; accent-color: var(--ion-color-carrot); }
a { align-self: flex-start; font-size: 0.85rem; color: inherit; text-decoration: underline; }
ion-button { margin: 0; }
</style>
