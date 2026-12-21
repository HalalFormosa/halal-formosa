<template>
  <div class="guest-signin-card" data-testid="guest-signin-card">
    <h3 class="guest-signin-title">{{ t('guestScan.signInTitle', 'Sign in to scan more') }}</h3>
    <ion-button expand="block" color="carrot" class="guest-signin-button" @click="goToSignIn">
      <ion-icon slot="start" :icon="logInOutline" />
      {{ t('guestScan.signInButton', 'Sign in') }}
    </ion-button>
  </div>
</template>

<script setup lang="ts">
import { IonButton, IonIcon } from '@ionic/vue'
import { logInOutline } from 'ionicons/icons'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { ActivityLogService } from '@/services/ActivityLogService'

/**
 * Shown under a guest's scan result (a guest has one free scan and no account). The only way to
 * scan more is to sign in; the login page brings them back to the scanner afterwards.
 * Strings are added to the locale files in a later task; English is the inline fallback.
 */
const { t } = useI18n()
const router = useRouter()

function goToSignIn() {
  ActivityLogService.log('guest_scan_signin_tapped', {})
  void router.push({ path: '/login', query: { redirect: '/scan' } })
}
</script>

<style scoped>
.guest-signin-card {
  margin-top: 16px;
  padding: 14px 16px;
  border-radius: 16px;
  background: rgba(230, 126, 34, 0.1);
  border: 1px solid rgba(230, 126, 34, 0.45);
  color: var(--ion-text-color, #000);
}
.guest-signin-title {
  margin: 0 0 10px;
  font-size: 15px;
  font-weight: 700;
  text-align: center;
}
.guest-signin-button {
  --border-radius: 999px;
  margin: 0;
}
</style>
