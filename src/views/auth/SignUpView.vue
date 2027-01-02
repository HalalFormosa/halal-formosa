<template>
  <ion-page>
    <ion-content fullscreen class="auth-page auth-plain">
      <div class="auth-container">

        <!-- Hero -->
        <div class="auth-hero">
          <div class="top-bar">
            <div class="lang-wrapper">
              <LanguagePicker @update="setLanguage" />
            </div>

            <ion-button
                fill="clear"
                class="theme-btn"
                style="border-radius: 50px"
                @click="toggleTheme"
            >
              <ion-icon
                  :icon="theme === 'dark' ? sunnyOutline : moonOutline"
                  slot="icon-only"
              />
            </ion-button>
          </div>

          <div class="logo-badge">
            <img
                src="/android-chrome-512x512.png"
                :alt="$t('ui.auth.appLogo')"
                class="app-logo"
            />
          </div>

          <h1 class="hero-title">{{ reason === 'scan' ? $t('auth.gate.scanSignUpTitle') : $t('auth.signUp') }}</h1>
          <p class="hero-subtitle">{{ reason === 'scan' ? $t('auth.gate.scanSubtitle') : $t('auth.signUpSubtitle') }}</p>
        </div>

        <!-- Sheet -->
        <div class="auth-sheet">
          <form @submit.prevent="signup">
            <!-- Agreement by continuing (owner decision 2026-12-05): nothing to tick
                 before the sign-in buttons work. -->
            <p class="consent-note">
              <i18n-t keypath="auth.byContinuing" tag="span">
                <template #privacy>
                  <a href="#" @click.prevent.stop="openLegal('https://halalformosa.com/privacy')">{{ $t('auth.privacyPolicy') }}</a>
                </template>
                <template #terms>
                  <a href="#" @click.prevent.stop="openLegal('https://halalformosa.com/terms')">{{ $t('auth.termsOfService') }}</a>
                </template>
              </i18n-t>
            </p>

            <!-- Social sign-up -->
            <div class="social-stack">
              <button type="button" class="social-pill" @click="signUpWithGoogle" :disabled="busy">
                <ion-icon :icon="logoGoogle" />
                <span>{{ $t('auth.continueWithGoogle') }}</span>
              </button>
              <button
                  v-if="showAppleSignIn"
                  type="button"
                  class="social-pill"
                 
                  @click="signUpWithApple"
                  :disabled="busy"
              >
                <ion-icon :icon="logoApple" />
                <span>{{ $t('auth.continueWithApple') }}</span>
              </button>
              <button type="button" class="social-pill" @click="signUpWithLine" :disabled="busy">
                <svg viewBox="0 0 24 24" width="22" height="22" xmlns="http://www.w3.org/2000/svg" fill="#06C755">
                  <path d="M19.365 9.863c.349 0 .63.285.63.631 0 .345-.281.63-.63.63H17.61v1.125h1.755c.349 0 .63.283.63.63 0 .344-.281.629-.63.629h-2.386c-.345 0-.627-.285-.627-.629V8.108c0-.345.282-.63.63-.63h2.386c.346 0 .627.285.627.63 0 .349-.281.63-.63.63H17.61v1.125h1.755zm-3.855 3.016c0 .27-.174.51-.432.596-.064.021-.133.031-.199.031-.211 0-.391-.09-.51-.25l-2.443-3.317v2.94c0 .344-.279.629-.631.629-.346 0-.626-.285-.626-.629V8.108c0-.27.173-.51.43-.595.06-.023.136-.033.194-.033.195 0 .375.104.495.254l2.462 3.33V8.108c0-.345.282-.63.63-.63.345 0 .63.285.63.63v4.771zm-5.741 0c0 .344-.282.629-.631.629-.345 0-.627-.285-.627-.629V8.108c0-.345.282-.63.63-.63.346 0 .628.285.628.63v4.771zm-2.466.629H4.917c-.345 0-.63-.285-.63-.629V8.108c0-.345.285-.63.63-.63.348 0 .63.285.63.63v4.141h1.756c.348 0 .629.283.629.63 0 .344-.282.629-.629.629M24 10.314C24 4.943 18.615.572 12 .572S0 4.943 0 10.314c0 4.811 4.27 8.842 10.035 9.608.391.082.923.258 1.058.59.12.301.079.766.038 1.08l-.164 1.02c-.045.301-.24 1.186 1.049.645 1.291-.539 6.916-4.078 9.436-6.975C23.176 14.393 24 12.458 24 10.314"/>
                </svg>
                <span>{{ $t('auth.continueWithLine') }}</span>
              </button>
              <button
                  v-if="!showEmailForm"
                  type="button"
                  class="social-pill"
                  @click="openEmailForm"
              >
                <ion-icon :icon="mailOutline" />
                <span>{{ $t('auth.continueWithEmail') }}</span>
              </button>
            </div>

            <ion-text color="danger" v-if="errorMsg && errorAtTop" class="error-text">
              {{ errorMsg }}
            </ion-text>


            <div v-if="showEmailForm" class="email-form">
              <!-- Full Name -->
              <div class="input-card">
                <ion-input
                    fill="outline"
                    :label="$t('auth.displayName')"
                    label-placement="stacked"
                    type="text"
                    v-model="displayName"
                    class="pill-input"
                    shape="round"
                    required
                >
                  <ion-icon :icon="personOutline" slot="start" class="input-leading-icon" />
                </ion-input>
              </div>

              <!-- Email -->
              <div class="input-card">
                <ion-input
                    fill="outline"
                    :label="$t('auth.email')"
                    label-placement="stacked"
                    type="email"
                    v-model="email"
                    class="pill-input"
                    shape="round"
                    required
                >
                  <ion-icon :icon="mailOutline" slot="start" class="input-leading-icon" />
                </ion-input>
              </div>

              <!-- Password -->
              <div class="input-card">
                <ion-input
                    fill="outline"
                    :label="$t('auth.password')"
                    label-placement="stacked"
                    type="password"
                    v-model="password"
                    class="pill-input"
                    shape="round"
                    required
                >
                  <ion-icon :icon="lockClosedOutline" slot="start" class="input-leading-icon" />
                  <ion-input-password-toggle slot="end" />
                </ion-input>
                <!-- Rules shown while typing: "weak password" was the top sign-up error -->
                <ul v-if="password" class="password-rules">
                  <li :class="{ ok: pwChecks.longEnough }">
                    <ion-icon :icon="pwChecks.longEnough ? checkmarkCircle : ellipseOutline" />
                    {{ $t('auth.passwordRules.length', { min: MIN_PASSWORD_LENGTH }) }}
                  </li>
                  <li :class="{ ok: pwChecks.notCommon }">
                    <ion-icon :icon="pwChecks.notCommon ? checkmarkCircle : ellipseOutline" />
                    {{ $t('auth.passwordRules.notCommon') }}
                  </li>
                </ul>
              </div>

              <!-- Confirm Password -->
              <div class="input-card">
                <ion-input
                    fill="outline"
                    :label="$t('auth.confirmPassword')"
                    label-placement="stacked"
                    type="password"
                    v-model="confirmPassword"
                    class="pill-input"
                    shape="round"
                    required
                >
                  <ion-icon :icon="lockClosedOutline" slot="start" class="input-leading-icon" />
                  <ion-input-password-toggle slot="end" />
                </ion-input>
                <p v-if="confirmPassword && confirmPassword !== password" class="password-mismatch">
                  {{ $t('updatePassword.mismatchError') }}
                </p>
              </div>

              <!-- Error -->
              <ion-text color="danger" v-if="errorMsg && !errorAtTop" class="error-text">
                {{ errorMsg }}
              </ion-text>

              <!-- Signup button -->
              <ion-button
                  type="submit"
                  expand="block"
                  color="carrot"
                  class="primary-btn"
                  :disabled="loading || captchaLoading"
              >
                <ion-icon :icon="personAddOutline" slot="start" v-if="!loading && !captchaLoading"></ion-icon>
                {{ captchaLoading ? $t('ui.auth.verifying') : (loading ? $t('auth.signingUp') : $t('auth.signUp')) }}
              </ion-button>
            </div>

            <!-- Back to login -->
            <div class="signup-prompt">
              {{ $t('auth.alreadyHaveAccount') }}
              <span class="signup-link" @click="goToLogin()">{{ $t('auth.login') }}</span>
            </div>

            <!-- Back -->
            <div class="back-divider" @click="goHome">
              <span>{{ $t('common.backToHome') }}</span>
            </div>

          </form>

          <!-- reCAPTCHA disclosure -->
          <p class="hcaptcha-disclosure" v-if="showDisclosure">
            <i18n-t keypath="auth.recaptchaNotice" scope="global">
              <template #privacy><a href="https://policies.google.com/privacy" target="_blank">{{ $t('auth.recaptchaPrivacy') }}</a></template>
              <template #terms><a href="https://policies.google.com/terms" target="_blank">{{ $t('auth.recaptchaTerms') }}</a></template>
            </i18n-t>
          </p>
        </div>

      </div>
    </ion-content>

    <!-- Confirm the new account with the emailed code, then continue to ?redirect -->
    <VerifyEmailCodeModal
        :is-open="showSuccessModal"
        :email="email"
        @close="onVerifyModalClosed"
        @verified="verified = true; showSuccessModal = false"
    />
  </ion-page>
</template>

<script lang="ts">
import {
  IonPage,
  IonInput,
  IonButton,
  IonText,
  IonInputPasswordToggle,
  IonContent,
  IonIcon,
  alertController
} from '@ionic/vue';
import { defineComponent } from 'vue';

export default defineComponent({
  components: {
    IonPage,
    IonInput,
    IonButton,
    IonText,
    IonInputPasswordToggle,
    IonContent,
    IonIcon
  },
});
</script>

<script setup lang="ts">
import { ref, onMounted, computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { supabase } from '@/plugins/supabaseClient';
import { Capacitor } from '@capacitor/core';
import { Browser } from '@capacitor/browser';
import { useI18n } from 'vue-i18n'
import { setAppLocale } from '@/i18n'
import LanguagePicker from '@/components/LanguagePicker.vue'
import { personAddOutline, personOutline, moonOutline, sunnyOutline, mailOutline, lockClosedOutline, logoGoogle, logoApple, checkmarkCircle, ellipseOutline } from "ionicons/icons";
import { AppleSignIn, SignInScope } from '@capawesome/capacitor-apple-sign-in';
import { ActivityLogService } from '@/services/ActivityLogService'
import { useRecaptcha } from '@/composables/useRecaptcha'
import { startLineLogin } from '@/composables/useLineLogin'
import { useAuthGate, passwordChecks, MIN_PASSWORD_LENGTH, saveAppleName } from '@/composables/useAuthGate'
import VerifyEmailCodeModal from '@/components/auth/VerifyEmailCodeModal.vue'
import { useSignInProgress, beginSignIn, failSignIn, holdSignIn, holdSignInUntil } from '@/composables/useSignInProgress'

type Theme = 'dark' | 'light'

const theme = ref<Theme>(getInitialTheme())

// Apply immediately
document.documentElement.classList.toggle(
    'ion-palette-dark',
    theme.value === 'dark'
)

const { t } = useI18n()
const { loadScript, execute, isCaptchaEnabled, activeSiteKey } = useRecaptcha()
const showDisclosure = isCaptchaEnabled
const isDev = import.meta.env.DEV

// form fields
const displayName = ref('');
const email = ref('');
const password = ref('');
const confirmPassword = ref('');
const errorMsg = ref('');
const loading = ref(false);
const captchaLoading = ref(false);
const errorAtTop = ref(false);
// Email is one of the sign-in buttons; its fields open only when it is tapped,
// so the first thing people see is three one-tap choices, not a form.
const showEmailForm = ref(false);
function openEmailForm() {
  showEmailForm.value = true;
  errorMsg.value = '';
  ActivityLogService.log('auth_email_form_open', { screen: 'signup' });
}
const verified = ref(false);
const pwChecks = computed(() => passwordChecks(password.value));

async function openLegal(url: string) {
  await Browser.open({ url });
}
const showSuccessModal = ref(false);
// Locks the sign-in buttons while any sign-in is running, so a second tap does nothing.
const { signingIn } = useSignInProgress();
const socialBusy = ref(false);
const busy = computed(() => socialBusy.value || signingIn.value || loading.value);
const showAppleSignIn = computed(() => {
  return Capacitor.getPlatform() === 'ios';
});

const router = useRouter();
const route = useRoute();
const { reason, redirect } = useAuthGate(route);

// Initialize hCaptcha on mount
onMounted(async () => {
  ActivityLogService.log('auth_gate_view', { screen: 'signup', reason: reason.value, redirect: redirect.value });
  if (isCaptchaEnabled) {
    // Preload only; a blocked script is surfaced when the user submits.
    await loadScript().catch(() => {})
  }
})

async function signup() {
  errorAtTop.value = false;

  if (password.value !== confirmPassword.value) {
    errorMsg.value = t('updatePassword.mismatchError') || t('ui.auth.passwordsDoNotMatch');
    return;
  }

  if (!pwChecks.value.longEnough || !pwChecks.value.notCommon) {
    errorMsg.value = t('auth.passwordRules.weak');
    return;
  }

  errorMsg.value = ''

  // Step 1: Execute invisible reCAPTCHA
  if (isCaptchaEnabled) {
    try {
      captchaLoading.value = true
      const captchaToken = await execute('signup')

      // execute() resolves 'disabled' when there's no platform-appropriate check
      // to run (e.g. iOS, which has no native reCAPTCHA key yet) — skip verification
      // rather than sending that sentinel to the backend as if it were a real token.
      if (captchaToken !== 'disabled') {
        // Step 2: Verify captcha token with Edge Function
        const { data: verifyData, error: verifyError } = await supabase.functions.invoke('verify-captcha', {
          body: { token: captchaToken, action: 'signup', siteKey: activeSiteKey }
        })

        if (verifyError || !verifyData?.success) {
          errorMsg.value = t('ui.auth.verificationFailedPleaseTryAgain')
          captchaLoading.value = false
          return
        }
      }
    } catch (err) {
      errorMsg.value = t('ui.auth.captchaVerificationFailedPleaseTryAgain')
      captchaLoading.value = false
      return
    }
  }

  captchaLoading.value = false
  loading.value = true

  const { error } = await supabase.auth.signUp({
    email: email.value,
    password: password.value,
    options: {
      data: {
        display_name: displayName.value,
        full_name: displayName.value,
      }
    }
  })

  loading.value = false

  if (error) {
    errorMsg.value = /weak|easy to guess|at least \d+ characters/i.test(error.message)
        ? t('auth.passwordRules.weak')
        : error.message
    ActivityLogService.log('auth_signup_failed', { error_message: error.message })
  } else {
    ActivityLogService.log('auth_signup_success', {})
    showSuccessModal.value = true
  }
}

function setLanguage(lang: 'en' | 'id' | 'ms' | 'zh') {
  void setAppLocale(lang)
}

function getInitialTheme(): Theme {
  const saved = localStorage.getItem('preferred-theme') as Theme | null
  if (saved === 'dark' || saved === 'light') return saved
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

function applyTheme(t: Theme) {
  document.documentElement.classList.toggle('ion-palette-dark', t === 'dark')
  localStorage.setItem('preferred-theme', t)
  theme.value = t
}

function toggleTheme() {
  const newTheme = theme.value === 'dark' ? 'light' : 'dark'
  applyTheme(newTheme)
}

// Google/Apple OAuth creates the account automatically if it doesn't exist
// yet, so signup and login share the exact same flow here.
async function signUpWithGoogle() {
  if (busy.value) return;
  errorMsg.value = '';
  errorAtTop.value = true;


  const r = route.query.redirect;
  const safeRedirect: string =
      typeof r === 'string'
          ? r
          : Array.isArray(r) && r.length > 0
              ? r[0] ?? '/'
              : '/';

  const isNative = Capacitor.isNativePlatform();
  const redirectUrl = isNative
      ? 'myapp://callback'
      : window.location.origin + safeRedirect;

  socialBusy.value = true;
  try {
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: redirectUrl,
        queryParams: { next: safeRedirect },
        skipBrowserRedirect: isNative,
      },
    });

    if (error) {
      errorMsg.value = error.message;
      ActivityLogService.log('auth_signup_failed', { error_message: error.message, method: 'google' })
      return;
    }

    if (isNative && data?.url) {
      await Browser.open({ url: data.url });
    }

    ActivityLogService.log('auth_signup_success', { method: 'google' })
  } catch (e: any) {
    errorMsg.value = e?.message ?? t('auth.signInFailed');
    ActivityLogService.log('auth_signup_failed', { error_message: errorMsg.value, method: 'google' })
  } finally {
    // The provider's browser covers the screen from here; unlocking now means
    // closing it leaves the buttons usable.
    socialBusy.value = false;
  }
}

// Google/Apple/LINE OAuth creates the account automatically if it doesn't
// exist yet, so signup and login share the exact same flow here.
async function signUpWithLine() {
  if (busy.value) return;
  errorMsg.value = '';
  errorAtTop.value = true;


  const r = route.query.redirect;
  const safeRedirect: string =
      typeof r === 'string'
          ? r
          : Array.isArray(r) && r.length > 0
              ? r[0] ?? '/'
              : '/';

  socialBusy.value = true;
  try {
    await startLineLogin(safeRedirect);
  } catch (e: any) {
    errorMsg.value = e?.message ?? t('ui.auth.failedToStartLineLogin');
    ActivityLogService.log('auth_signup_failed', { error_message: errorMsg.value, method: 'line' })
  } finally {
    socialBusy.value = false;
  }
}

async function signUpWithApple() {
  if (busy.value) return;
  errorMsg.value = '';
  errorAtTop.value = true;


  socialBusy.value = true;

  try {
    const result = await AppleSignIn.signIn({
      scopes: [SignInScope.Email, SignInScope.FullName],
    });

    if (!result.idToken) {
      throw new Error('Apple authorization did not return an identity token.');
    }

    beginSignIn();
    // Held across saving the Apple name, so main.ts's redirect can't hide the spinner early.
    const release = holdSignIn();
    const { data, error } = await supabase.auth.signInWithIdToken({
      provider: 'apple',
      token: result.idToken,
    });

    if (error) throw error;

    await saveAppleName(result.givenName, result.familyName);

    ActivityLogService.log('auth_signup_success', { method: 'apple' });

    const r = route.query.redirect;
    const safeRedirect = typeof r === 'string' ? r : '/';
    holdSignInUntil(router.replace(safeRedirect));
    release();
  } catch (err: any) {
    failSignIn();
    if (err.message && err.message.includes('SIGN_IN_CANCELED')) {
      return;
    }
    errorMsg.value = err.message || t('ui.auth.appleSignInFailed');
    ActivityLogService.log('auth_signup_failed', { error_message: err.message, method: 'apple' });
  } finally {
    socialBusy.value = false;
  }
}

// Closing the code sheet without verifying: fall back to the old path (log in after
// tapping the link in the email). After a successful code, SIGNED_IN already moved on.
function onVerifyModalClosed() {
  if (verified.value) return;
  goToLogin('email');
}

function goToLogin(method?: 'email') {
  showSuccessModal.value = false;
  const r = route.query.redirect;
  const query: Record<string, string> = {};
  if (typeof r === 'string') query.redirect = r;
  if (method) query.method = method;
  router.replace({ path: '/login', query });
}

function goHome() {
  router.push('/');
}
</script>

<style src="./auth-plain.css"></style>

<style>
/* =========================
   AUTH PAGE BASE
========================= */
.auth-page {
  --background: var(--ion-background-color);
}

.auth-container {
  min-height: 100%;
  display: flex;
  flex-direction: column;
}

/* =========================
   HERO (brand gradient, same in both themes)
========================= */
.auth-hero {
  flex-shrink: 0;
  padding: calc(20px + var(--safe-area-inset-top, env(safe-area-inset-top))) 24px 56px;
  background: linear-gradient(155deg, var(--ion-color-carrot) 0%, #a8500f 48%, #241206 100%);
  text-align: center;
  overflow: hidden;
}

.logo-badge {
  width: 96px;
  height: 96px;
  margin: 12px auto 18px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.16);
  border: 1px solid rgba(255, 255, 255, 0.35);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.25);
}

.app-logo {
  width: 68px;
  height: 68px;
  border-radius: 18px;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.2);
}

.hero-title {
  margin: 0 0 6px;
  font-size: 26px;
  font-weight: 800;
  letter-spacing: -0.03em;
  color: #ffffff;
}

.hero-subtitle {
  margin: 0;
  font-size: 14px;
  color: rgba(255, 255, 255, 0.85);
}

/* =========================
   SHEET (overlaps the hero, holds the form)
========================= */
.auth-sheet {
  flex: 1;
  margin-top: -32px;
  background: var(--card-bg);
  border-radius: 32px 32px 0 0;
  box-shadow: 0 -8px 24px rgba(0, 0, 0, 0.06);
  padding: 44px 32px calc(24px + var(--safe-area-inset-bottom, env(safe-area-inset-bottom)));
}

/* =========================
   INPUTS
========================= */
.input-card {
  margin-bottom: 16px;
}

.pill-input {
  --min-height: 54px;
  --padding-start: 4px;
  --padding-end: 16px;

  --border-radius: var(--radius-pill);
  --border-color: var(--card-border);
  --border-width: 1.5px;
  --highlight-color-focused: var(--ion-color-carrot);

  --color: var(--ion-text-color);
  --placeholder-color: var(--ion-color-medium);

  background: var(--card-inner-bg);
  border-radius: var(--radius-pill);
  transition: box-shadow 0.15s ease;
}

.pill-input.has-focus {
  box-shadow: 0 0 0 3px rgba(var(--ion-color-carrot-rgb), 0.15);
}

.input-leading-icon {
  font-size: 19px;
  color: var(--ion-color-carrot);
  margin-inline-start: 16px;
  margin-inline-end: 4px;
}

/* Stacked label */
.pill-input::part(label) {
  font-size: 13px;
  font-weight: 600;
  color: var(--ion-color-medium);
  margin-bottom: 6px;
}

.pill-input.has-focus::part(label) {
  color: var(--ion-color-carrot);
}

/* =========================
   ERROR MESSAGE
========================= */
.error-text {
  display: block;
  margin-top: 12px;
  margin-bottom: 6px;
  font-size: 13px;
}

/* =========================
   PRIMARY BUTTON
========================= */
.primary-btn {
  margin-top: 22px;
  height: 52px;
  font-weight: 700;
  letter-spacing: -0.01em;
  --border-radius: var(--radius-pill);
  --box-shadow: 0 8px 20px rgba(var(--ion-color-carrot-rgb), 0.3);
}

.primary-btn::part(native):active {
  transform: scale(0.98);
  box-shadow: var(--card-shadow-hover);
}

.consent-note {
  margin: 0 0 14px;
  font-size: 0.75rem;
  line-height: 1.4;
  text-align: center;
  color: var(--ion-color-medium);
}

.consent-note a {
  color: var(--ion-color-carrot-shade);
  font-weight: 600;
}

/* Email fields slide open under the buttons when "Continue with email" is tapped. */
.email-form {
  margin-top: 22px;
  animation: emailOpen 0.24s ease-out both;
}

@keyframes emailOpen {
  from { opacity: 0; transform: translateY(-6px); }
  to { opacity: 1; transform: translateY(0); }
}

@media (prefers-reduced-motion: reduce) {
  .email-form { animation: none; }
}


/* =========================
   DIVIDER
========================= */
.divider {
  display: flex;
  align-items: center;
  margin: 24px 0 20px;
  font-size: 11px;
  letter-spacing: 1px;
  color: var(--ion-color-medium);
}

.divider::before,
.divider::after {
  content: '';
  flex: 1;
  height: 1px;
  background: var(--card-border);
}

.divider span {
  padding: 0 12px;
  opacity: 0.7;
}

/* =========================
   SOCIAL SIGN-IN (full-width, shown first: Google and Apple are
   most new accounts and need no email confirmation)
========================= */
.social-stack {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.social-pill {
  width: 100%;
  height: 50px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  border-radius: var(--radius-pill);
  background: var(--card-inner-bg);
  border: 1px solid var(--card-border);
  box-shadow: var(--card-shadow);
  font-family: inherit;
  font-size: 0.95rem;
  font-weight: 600;
  color: var(--ion-text-color);
  cursor: pointer;
  padding: 0 16px;
  transition: transform 0.15s ease, box-shadow 0.15s ease;
}

.social-pill ion-icon {
  font-size: 20px;
  flex-shrink: 0;
}

.social-pill svg {
  flex-shrink: 0;
}

.social-pill:hover {
  box-shadow: var(--card-shadow-hover);
}

.social-pill:active {
  transform: scale(0.98);
}

.social-pill:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.inline-link {
  display: inline-block;
  margin-left: 4px;
  color: var(--ion-color-carrot-shade);
  font-weight: 600;
  text-decoration: underline;
  cursor: pointer;
}

/* =========================
   PASSWORD RULES
========================= */
.password-rules {
  list-style: none;
  margin: 8px 0 0;
  padding: 0 12px;
  font-size: 0.75rem;
  color: var(--ion-color-medium);
}

.password-rules li {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 3px 0;
  transition: color 0.2s ease;
}

.password-rules li.ok {
  color: var(--ion-text-color);
}

.password-rules li.ok ion-icon {
  color: var(--ion-color-carrot);
}

.password-mismatch {
  margin: 6px 12px 0;
  font-size: 0.75rem;
  color: var(--ion-color-danger);
}

/* =========================
   ENTRANCE (short, never blocks taps)
========================= */
.auth-page .auth-sheet form > * {
  animation: authIn 0.26s ease-out both;
}
.auth-page .auth-sheet form > *:nth-child(2) { animation-delay: 0.04s; }
.auth-page .auth-sheet form > *:nth-child(3) { animation-delay: 0.08s; }
.auth-page .auth-sheet form > *:nth-child(4) { animation-delay: 0.12s; }
.auth-page .auth-sheet form > *:nth-child(n+5) { animation-delay: 0.16s; }

@keyframes authIn {
  from { opacity: 0; transform: translateY(6px); }
  to { opacity: 1; transform: translateY(0); }
}

.password-rules li.ok ion-icon {
  animation: tickPop 0.25s ease-out;
}

@keyframes tickPop {
  0% { transform: scale(0.6); }
  60% { transform: scale(1.2); }
  100% { transform: scale(1); }
}

@media (prefers-reduced-motion: reduce) {
  .auth-page .auth-sheet form > *,
  .password-rules li.ok ion-icon {
    animation: none;
  }
}

/* =========================
   SMALL SCREEN ADJUSTMENTS
========================= */
@media (max-height: 620px) {
  .auth-hero {
    padding-bottom: 44px;
  }

  .logo-badge {
    width: 76px;
    height: 76px;
    margin: 4px auto 14px;
  }

  .app-logo {
    width: 52px;
    height: 52px;
    border-radius: 14px;
  }
}

.back-divider {
  display: flex;
  align-items: center;
  justify-content: center;
  margin-top: 22px;
  font-size: 12px;
  letter-spacing: 1px;
  color: var(--ion-color-medium);
  cursor: pointer;
}

.back-divider span {
  opacity: 0.7;
  transition: opacity 0.15s ease;
}

.back-divider:hover span {
  opacity: 1;
}

.top-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  position: relative;
  z-index: 1;
}

.lang-wrapper {
  display: flex;
  align-items: center;
  --color: #ffffff;
  color: #ffffff;
}

.lang-wrapper .flag-icon {
  border-color: rgba(255, 255, 255, 0.35);
}

.theme-btn {
  --padding-start: 8px;
  --padding-end: 8px;
  --color: #ffffff;
  --border-radius: 50%;
  --background: rgba(255, 255, 255, 0.16);
  border: 1px solid rgba(255, 255, 255, 0.35);
  border-radius: 50%;
  font-size: 18px;
  transition: transform 0.15s ease;
}

.theme-btn:active {
  transform: scale(0.9);
}

.signup-prompt {
  text-align: center;
  margin-top: 24px;
  font-size: 14px;
  color: var(--ion-color-medium);
}

.signup-link {
  color: var(--ion-color-carrot);
  font-weight: 700;
  cursor: pointer;
  margin-left: 4px;
  text-decoration: underline;
}

.signup-link:hover {
  opacity: 0.8;
}

.hcaptcha-disclosure {
  font-size: 11px;
  line-height: 1.4;
  color: var(--ion-color-medium);
  text-align: center;
  margin: 16px 0 0;
  opacity: 0.7;
}

.hcaptcha-disclosure a {
  color: var(--ion-color-medium);
  text-decoration: underline;
  opacity: 0.8;
}

.hcaptcha-disclosure a:hover {
  opacity: 1;
}

/* =========================
   SUCCESS MODAL STYLES
========================= */
.success-modal {
  --height: auto;
  --width: 90%;
  --max-width: 400px;
  --border-radius: var(--radius-xl);
  --background: var(--card-bg);
}

.modal-content {
  padding: 40px 24px;
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
}

.modal-icon-wrapper {
  width: 80px;
  height: 80px;
  background: rgba(229, 126, 34, 0.1);
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 24px;
}

.modal-icon-wrapper ion-icon {
  font-size: 40px;
  color: var(--ion-color-carrot);
}

.modal-title {
  font-size: 24px;
  font-weight: 700;
  margin: 0 0 12px;
  color: var(--ion-color-step-900);
}

.modal-message {
  font-size: 16px;
  color: var(--ion-color-step-600);
  line-height: 1.6;
  margin: 0 0 32px;
}

.modal-btn {
  width: 100%;
  margin: 0;
  font-weight: 700;
  --border-radius: var(--radius-lg);
  height: 54px;
}
</style>
