<template>
  <!-- Says only whether the seller attached proof. Neutral colours on purpose: green, blue, yellow
       and red belong to the app's own verdicts. -->
  <div v-if="state" :class="['halal-proof', state, { detailed }]" data-testid="halal-proof-label">
    <ion-icon :icon="state === 'submitted' ? documentTextOutline : documentOutline" aria-hidden="true" />
    <span class="proof-text">
      <span class="proof-title">{{ $t('marketplace.halalProof.' + state) }}</span>
      <span v-if="detailed" class="proof-note">{{ $t('marketplace.halalProof.' + state + 'Note') }}</span>
    </span>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { IonIcon } from '@ionic/vue'
import { documentOutline, documentTextOutline } from 'ionicons/icons'
import { halalProofState } from '@/utils/halalProof'

const props = defineProps<{
  product: { category_id?: number | null; has_halal_proof?: boolean | null }
  /** Product page: a card with a line on what the label does and doesn't mean. */
  detailed?: boolean
}>()

const state = computed(() => halalProofState(props.product))
</script>

<style scoped>
.halal-proof { display: flex; align-items: flex-start; gap: 4px; font-size: 0.7rem; font-weight: 600; line-height: 1.3; color: var(--ion-text-color); }
.halal-proof ion-icon { flex-shrink: 0; margin-top: 1px; font-size: 0.8rem; }
.halal-proof:not(.detailed) { font-size: var(--hf-text-caption); font-weight: var(--hf-weight-regular); }
.halal-proof.missing { color: var(--ion-color-medium); }
.proof-text { display: flex; flex-direction: column; min-width: 0; }
.halal-proof.detailed { gap: 10px; margin: 0 0 16px; padding: 14px 16px; font-size: 0.88rem; background: var(--card-bg); border: 1px solid var(--card-border); border-radius: var(--radius-lg); box-shadow: var(--card-shadow); color: var(--ion-text-color); }
.halal-proof.detailed ion-icon { margin-top: 0; font-size: 1.25rem; }
.proof-note { margin-top: 3px; font-size: 0.8rem; font-weight: 400; line-height: 1.45; color: var(--ion-color-medium); }
</style>
