<template>
  <div v-if="signingIn" class="sign-in-overlay" role="status" aria-live="polite">
    <div class="sign-in-card">
      <ion-spinner name="crescent" color="carrot" />
      <p>{{ $t('auth.signingIn') }}</p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { IonSpinner } from '@ionic/vue'
import { useSignInProgress } from '@/composables/useSignInProgress'

const { signingIn } = useSignInProgress()
</script>

<style scoped>
.sign-in-overlay {
  position: fixed;
  inset: 0;
  /* above Ionic modals and alerts */
  z-index: 100000;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.45);
}

.sign-in-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  min-width: 180px;
  padding: 24px 28px;
  border-radius: 24px;
  background: var(--card-bg);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.25);
  color: var(--ion-text-color);
}

.sign-in-card p {
  margin: 0;
  font-weight: 600;
}
</style>
