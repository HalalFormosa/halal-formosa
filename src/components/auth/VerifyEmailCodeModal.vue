<template>
  <ion-modal :is-open="isOpen" class="verify-code-modal" @didDismiss="emit('close')">
    <div class="verify-content">
      <div class="verify-icon">
        <ion-icon :icon="mailOutline" />
      </div>
      <h2 class="verify-title">{{ $t('auth.verifyEmail.title') }}</h2>
      <p class="verify-message">{{ $t('auth.verifyEmail.message', { email }) }}</p>

      <ion-input
          :value="code"
          class="verify-input"
          fill="outline"
          shape="round"
          inputmode="numeric"
          autocomplete="one-time-code"
          :placeholder="$t('auth.verifyEmail.codePlaceholder')"
          :aria-label="$t('auth.verifyEmail.codeLabel')"
          @ionInput="onCodeInput"
          @keyup.enter="verify"
      />

      <ion-text v-if="errorMsg" color="danger" class="verify-error">{{ errorMsg }}</ion-text>
      <p v-if="infoMsg" class="verify-info">{{ infoMsg }}</p>

      <ion-button
          expand="block"
          color="carrot"
          class="verify-btn"
          :disabled="verifying || cleanCode.length < 6"
          @click="verify"
      >
        <ion-spinner v-if="verifying" name="crescent" />
        <span v-else>{{ $t('auth.verifyEmail.verify') }}</span>
      </ion-button>

      <button type="button" class="verify-link" :disabled="resending || cooldown > 0" @click="resend">
        {{ cooldown > 0 ? $t('auth.verifyEmail.resendIn', { seconds: cooldown }) : $t('auth.verifyEmail.resend') }}
      </button>

      <p class="verify-hint">{{ $t('auth.verifyEmail.linkHint') }}</p>
    </div>
  </ion-modal>
</template>

<script setup lang="ts">
/**
 * Confirms a new email/password account with the code from the sign-up email, inside the app.
 * The old flow only had the link in the email, which opened a browser, and people then tried
 * to log in before confirming ("Email not confirmed" was the top login error). Verifying here
 * signs the user in, and main.ts's SIGNED_IN handler takes them on to ?redirect (e.g. /scan).
 *
 * The code only reaches people if the Supabase "Confirm signup" email template includes
 * {{ .Token }} next to the link (Dashboard → Authentication → Emails). The link keeps working.
 */
import { ref, computed, watch, onBeforeUnmount } from 'vue'
import { IonModal, IonIcon, IonInput, IonButton, IonText, IonSpinner } from '@ionic/vue'
import { mailOutline } from 'ionicons/icons'
import { useI18n } from 'vue-i18n'
import { supabase } from '@/plugins/supabaseClient'
import { ActivityLogService } from '@/services/ActivityLogService'
import { digitsOnly, arrivedAllAtOnce } from '@/composables/useAuthGate'
import { beginSignIn, endSignIn, failSignIn } from '@/composables/useSignInProgress'

const props = defineProps<{ isOpen: boolean; email: string }>()
const emit = defineEmits<{ (e: 'close'): void; (e: 'verified'): void }>()

const { t } = useI18n()

const code = ref('')
const errorMsg = ref('')
const infoMsg = ref('')
const verifying = ref(false)
const resending = ref(false)
const cooldown = ref(0)
let timer: ReturnType<typeof setInterval> | null = null

const cleanCode = computed(() => code.value.replace(/\D/g, ''))

// A paste or the keyboard's one-time-code suggestion verifies straight away (see arrivedAllAtOnce).
function onCodeInput(ev: CustomEvent) {
  errorMsg.value = ''
  const previous = cleanCode.value
  const next = digitsOnly(String(ev.detail?.value ?? ''))
  code.value = next
  // Show the cleaned digits even when the field already held them (e.g. a stray letter typed).
  const field = ev.target as HTMLIonInputElement | null
  if (field && field.value !== next) field.value = next
  if (arrivedAllAtOnce(previous, next)) void verify()
}

watch(() => props.isOpen, (open) => {
  if (open) {
    code.value = ''
    errorMsg.value = ''
    infoMsg.value = ''
  }
})

function startCooldown(seconds = 60) {
  cooldown.value = seconds
  if (timer) clearInterval(timer)
  timer = setInterval(() => {
    cooldown.value -= 1
    if (cooldown.value <= 0 && timer) {
      clearInterval(timer)
      timer = null
    }
  }, 1000)
}

onBeforeUnmount(() => { if (timer) clearInterval(timer) })

async function verify() {
  const token = cleanCode.value
  if (verifying.value || token.length < 6 || !props.email) return
  verifying.value = true
  errorMsg.value = ''
  // A correct code signs the user in, and main.ts takes them on.
  beginSignIn()
  try {
    // 'signup' checks the confirmation code; 'email' is the newer name for the same check.
    let { error } = await supabase.auth.verifyOtp({ email: props.email, token, type: 'signup' })
    if (error) {
      const retry = await supabase.auth.verifyOtp({ email: props.email, token, type: 'email' })
      if (!retry.error) error = null
    }
    if (error) {
      failSignIn()
      errorMsg.value = t('auth.verifyEmail.invalidCode')
      ActivityLogService.log('auth_email_code_failed', { error_message: error.message })
      return
    }
    endSignIn()
    ActivityLogService.log('auth_email_code_verified', { method: 'email' })
    emit('verified')
  } catch (e) {
    failSignIn()
    errorMsg.value = t('auth.signInFailed')
    console.warn('[Auth] code check failed', e)
  } finally {
    verifying.value = false
  }
}

async function resend() {
  if (resending.value || cooldown.value > 0 || !props.email) return
  resending.value = true
  errorMsg.value = ''
  infoMsg.value = ''
  try {
    const { error } = await supabase.auth.resend({ type: 'signup', email: props.email })
    if (error) {
      errorMsg.value = error.message
      return
    }
    infoMsg.value = t('auth.verifyEmail.resent')
    ActivityLogService.log('auth_email_code_resent', {})
    startCooldown()
  } finally {
    resending.value = false
  }
}
</script>

<style scoped>
.verify-code-modal {
  --height: auto;
  --width: 90%;
  --max-width: 400px;
  --border-radius: var(--radius-xl);
  --background: var(--card-bg);
}

.verify-content {
  padding: 32px 24px 24px;
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
}

.verify-icon {
  width: 72px;
  height: 72px;
  background: rgba(var(--ion-color-carrot-rgb), 0.1);
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 20px;
}

.verify-icon ion-icon {
  font-size: 36px;
  color: var(--ion-color-carrot);
}

.verify-title {
  font-size: 1.3rem;
  font-weight: 800;
  margin: 0 0 8px;
}

.verify-message {
  font-size: 0.9rem;
  color: var(--ion-color-medium);
  margin: 0 0 20px;
  overflow-wrap: anywhere;
}

.verify-input {
  width: 100%;
  text-align: center;
  font-size: 1.4rem;
  font-weight: 700;
  letter-spacing: 0.3em;
}

.verify-error,
.verify-info {
  display: block;
  font-size: 0.8rem;
  margin-top: 10px;
}

.verify-info {
  color: var(--ion-color-medium);
}

.verify-btn {
  width: 100%;
  margin-top: 16px;
  height: 48px;
  font-weight: 700;
  --border-radius: var(--radius-pill);
}

.verify-link {
  margin-top: 14px;
  background: none;
  border: none;
  color: var(--ion-color-carrot-shade);
  font-weight: 600;
  font-size: 0.85rem;
  cursor: pointer;
}

.verify-link:disabled {
  color: var(--ion-color-medium);
  cursor: default;
}

.verify-hint {
  margin: 12px 0 0;
  font-size: 0.75rem;
  color: var(--ion-color-medium);
}
</style>
