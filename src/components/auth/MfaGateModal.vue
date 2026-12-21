<template>
  <ion-modal
      :is-open="mfaRequired"
      :backdrop-dismiss="false"
      class="mfa-modal"
      aria-labelledby="mfa-title"
      @didPresent="focusInput"
  >
    <div class="mfa-content">
      <div class="mfa-icon">
        <ion-icon :icon="lockClosedOutline" aria-hidden="true" />
      </div>
      <h2 id="mfa-title" class="mfa-title">{{ $t('auth.mfa.title') }}</h2>
      <p class="mfa-message">{{ $t('auth.mfa.message') }}</p>

      <ion-input
          ref="inputRef"
          :value="code"
          class="mfa-input"
          fill="outline"
          shape="round"
          inputmode="numeric"
          autocomplete="one-time-code"
          placeholder="••••••"
          :aria-label="$t('auth.mfa.codeLabel')"
          @ionInput="onCodeInput"
          @keyup.enter="verify"
      />

      <ion-text v-if="errorMsg" color="danger" class="mfa-error" role="alert">{{ errorMsg }}</ion-text>

      <ion-button
          expand="block"
          color="carrot"
          class="mfa-btn"
          :disabled="busy || code.length !== CODE_LENGTH"
          @click="verify"
      >
        <ion-spinner v-if="verifying" name="crescent" />
        <span v-else>{{ $t('auth.mfa.verify') }}</span>
      </ion-button>

      <button type="button" class="mfa-link" :disabled="busy" @click="cancel">
        {{ $t('auth.mfa.cancel') }}
      </button>
    </div>
  </ion-modal>
</template>

<script setup lang="ts">
/**
 * Full-screen code step for accounts with an authenticator app (see useMfaGate). It can only be
 * left with a correct code or by signing out.
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { IonModal, IonIcon, IonInput, IonButton, IonText, IonSpinner } from '@ionic/vue'
import { lockClosedOutline } from 'ionicons/icons'
import { useI18n } from 'vue-i18n'
import { signOutExplicitly } from '@/plugins/supabaseClient'
import { ActivityLogService } from '@/services/ActivityLogService'
import { digitsOnly, arrivedAllAtOnce } from '@/composables/useAuthGate'
import { startMfaGate, useMfaGate, verifyMfaCode } from '@/composables/useMfaGate'

const CODE_LENGTH = 6

const { t } = useI18n()
const { mfaRequired } = useMfaGate()

const code = ref('')
const errorMsg = ref('')
const verifying = ref(false)
const signingOut = ref(false)
const busy = computed(() => verifying.value || signingOut.value)
const inputRef = ref<any>(null)

function focusInput() {
  inputRef.value?.$el?.setFocus?.()
}

watch(mfaRequired, () => {
  code.value = ''
  errorMsg.value = ''
})

function onCodeInput(ev: CustomEvent) {
  errorMsg.value = ''
  const previous = code.value
  const next = digitsOnly(String(ev.detail?.value ?? '')).slice(0, CODE_LENGTH)
  code.value = next
  // Show the cleaned digits even when the field already held them (e.g. a stray letter typed).
  const field = ev.target as HTMLIonInputElement | null
  if (field && field.value !== next) field.value = next
  // A paste or the keyboard's one-time-code suggestion verifies straight away.
  if (arrivedAllAtOnce(previous, next)) void verify()
}

async function verify() {
  if (busy.value || code.value.length !== CODE_LENGTH) return
  verifying.value = true
  errorMsg.value = ''
  try {
    const result = await verifyMfaCode(code.value)
    if (result === 'ok') {
      ActivityLogService.log('auth_mfa_verified', {})
      return
    }
    ActivityLogService.log('auth_mfa_failed', { reason: result })
    if (result === 'invalid') code.value = ''
    errorMsg.value = t(result === 'invalid' ? 'auth.mfa.invalidCode' : 'auth.mfa.failed')
  } catch (e) {
    console.warn('[MFA] code check failed', e)
    errorMsg.value = t('auth.mfa.failed')
  } finally {
    verifying.value = false
  }
}

async function cancel() {
  if (busy.value) return
  signingOut.value = true
  errorMsg.value = ''
  try {
    // 'local': the default scope would also end the admin console session on the computer.
    const { error } = await signOutExplicitly({ scope: 'local' })
    if (error) errorMsg.value = t('auth.mfa.signOutFailed')
  } catch (e) {
    console.warn('[MFA] sign-out failed', e)
    errorMsg.value = t('auth.mfa.signOutFailed')
  } finally {
    signingOut.value = false
  }
}

// Ionic lets the hardware back button through to the page below when a modal can't be dismissed.
function onIonBack(ev: any) {
  if (mfaRequired.value) ev.detail.register(1000, () => { /* stay on the code screen */ })
}

onMounted(() => {
  startMfaGate()
  document.addEventListener('ionBackButton', onIonBack)
})
onBeforeUnmount(() => document.removeEventListener('ionBackButton', onIonBack))
</script>

<style scoped>
.mfa-modal {
  --width: 100%;
  --height: 100%;
  --max-width: 100%;
  --max-height: 100%;
  --border-radius: 0;
  --background: var(--ion-background-color);
}

.mfa-content {
  box-sizing: border-box;
  width: 100%;
  max-width: 400px;
  min-height: 100%;
  margin: 0 auto;
  padding: calc(32px + var(--safe-area-inset-top, env(safe-area-inset-top))) 24px 32px;
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
}

.mfa-icon {
  width: 72px;
  height: 72px;
  background: rgba(var(--ion-color-carrot-rgb), 0.1);
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 20px;
}

.mfa-icon ion-icon {
  font-size: 36px;
  color: var(--ion-color-carrot);
}

.mfa-title {
  font-size: 1.3rem;
  font-weight: 800;
  margin: 0 0 8px;
}

.mfa-message {
  font-size: 0.9rem;
  color: var(--ion-color-medium);
  margin: 0 0 20px;
}

.mfa-input {
  width: 100%;
  text-align: center;
  font-size: 1.4rem;
  font-weight: 700;
  letter-spacing: 0.3em;
}

.mfa-error {
  display: block;
  font-size: 0.8rem;
  margin-top: 10px;
}

.mfa-btn {
  width: 100%;
  margin-top: 16px;
  height: 48px;
  font-weight: 700;
  text-transform: none;
  letter-spacing: normal;
  --border-radius: var(--radius-pill);
}

.mfa-link {
  margin-top: 14px;
  min-height: 44px;
  background: none;
  border: none;
  color: var(--ion-color-carrot-shade);
  font-weight: 600;
  font-size: 0.85rem;
  cursor: pointer;
}

.mfa-link:disabled {
  color: var(--ion-color-medium);
  cursor: default;
}
</style>
