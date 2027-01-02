<template>
  <ion-page>
    <ion-header class="ion-no-border">
      <app-header :title="!wasComplete ? $t('profile.editProfile.mustCompleteTitle') : $t('profile.editProfile.title')" icon="none" :showBack="wasComplete" backRoute="/profile" />
    </ion-header>

    <ion-content class="ion-padding">
      <!-- ================= FIRST-RUN SETUP (one screen) =================
           Only what's needed to start: a display name, the referral choice and consent.
           Photo, bio and the optional details live in the regular Edit Profile below,
           so a new user gets back to what they came for (usually the scanner) fast. -->
      <template v-if="!wasComplete">
        <div class="setup-stagger">
          <div class="onboarding-intro ion-text-center">
            <h2>{{ $t('profile.editProfile.quickSetupTitle') }}</h2>
            <p>{{ $t('profile.editProfile.quickSetupSubtitle') }}</p>
          </div>

          <ion-card class="fade-in">
            <ion-list lines="none">
              <ion-item>
                <div class="icon-box" slot="start">
                  <ion-icon :icon="personOutline" />
                </div>
                <ion-input
                    v-model="editDisplayName"
                    label-placement="stacked"
                    :label="$t('profile.editProfile.name') || $t('ui.editProfile.displayName')"
                    :placeholder="$t('profile.editProfile.namePlaceholder') || $t('ui.editProfile.enterYourDisplayName')"
                    :maxlength="40"
                    :helper-text="$t('profile.editProfile.nameRequiredHint') || $t('ui.editProfile.requiredAtLeast1Character')"
                    :class="{ 'ion-invalid': fieldErrors.displayName, 'ion-touched': fieldErrors.displayName }"
                    :error-text="fieldErrors.displayName"
                    @ionInput="clearFieldError('displayName')"
                ></ion-input>
              </ion-item>
            </ion-list>
          </ion-card>

          <!-- 🎟️ Referral code — required choice, no silent skip -->
          <ion-card class="fade-in">
            <ion-card-content>
              <template v-if="referralMode === 'applied'">
                <p class="referral-status-line">
                  {{ $t('profile.editProfile.referralApplied') || $t('ui.editProfile.referralCodeApplied') }}
                  <strong>{{ referralAppliedCode }}</strong>
                </p>
              </template>
              <template v-else-if="referralMode === 'none'">
                <p class="referral-status-line">
                  {{ $t('profile.editProfile.referralNoneRecorded') || "No referral code — that's all set." }}
                </p>
              </template>
              <template v-else>
                <p class="referral-prompt">
                  {{ $t('profile.editProfile.referralPrompt') || $t('ui.editProfile.wereYouInvitedBySomeone') }}
                </p>

                <template v-if="referralMode === 'choose'">
                  <div class="button-row-onboarding">
                    <ion-button expand="block" fill="outline" color="carrot" @click="referralMode = 'code'">
                      {{ $t('profile.editProfile.referralHaveCode') || $t('ui.editProfile.iHaveACode') }}
                    </ion-button>
                    <ion-button expand="block" fill="clear" color="medium" :disabled="referralSubmitting" @click="declineReferralCode">
                      {{ $t('profile.editProfile.referralNoCode') || "I don't have a referral code" }}
                    </ion-button>
                  </div>
                </template>

                <template v-else-if="referralMode === 'code'">
                  <ion-item lines="none">
                    <ion-input
                        v-model="referralCodeInput"
                        label-placement="stacked"
                        :label="$t('profile.editProfile.referralCodeLabel') || $t('ui.editProfile.referralCode')"
                        placeholder="HF7K2M"
                        :maxlength="6"
                        @ionInput="referralError = ''"
                    ></ion-input>
                  </ion-item>
                  <p v-if="referralError" class="referral-error">{{ referralError }}</p>
                  <div class="button-row-onboarding">
                    <ion-button expand="block" color="carrot" shape="round" :disabled="!referralCodeInput.trim() || referralSubmitting" @click="applyReferralCodeInput">
                      {{ $t('common.apply') || $t('ui.editProfile.apply') }}
                    </ion-button>
                    <ion-button v-if="!referralPrefilled" expand="block" fill="clear" color="medium" :disabled="referralSubmitting" @click="referralMode = 'choose'">
                      {{ $t('common.back') || $t('ui.editProfile.back') }}
                    </ion-button>
                  </div>
                </template>
              </template>
            </ion-card-content>
          </ion-card>

          <ion-card class="fade-in ion-padding-bottom">
            <ion-list lines="inset">
              <ion-item>
                <div class="icon-box" slot="start">
                  <ion-icon :icon="trophyOutline" />
                </div>
                <ion-label class="ion-text-wrap" style="font-size: 0.85rem;">
                  {{ $t('settings.publicProfile') }}
                  <p style="margin: 4px 0 0; font-size: 0.8rem; color: var(--ion-color-medium);">
                    {{ $t('settings.publicProfileNote') }}
                  </p>
                </ion-label>
                <ion-toggle
                    slot="end"
                    :checked="isPublicProfile ?? false"
                    @ionChange="setPublicProfile($event.detail.checked)"
                    color="carrot"
                ></ion-toggle>
              </ion-item>
            </ion-list>

            <ion-item lines="none" class="consent-item">
              <ion-checkbox
                  :checked="acknowledged"
                  @ionChange="acknowledged = $event.detail.checked"
                  slot="start"
                  color="carrot"
              />
              <ion-label class="ion-text-wrap consent-text">
                {{ $t('profile.editProfile.consentTitle') }}
                <ul class="consent-list">
                  <li>{{ $t('profile.editProfile.consentContentPhone') }}</li>
                  <li>{{ $t('profile.editProfile.consentContentStats') }}</li>
                  <li>{{ $t('profile.editProfile.consentContentBio') }}</li>
                </ul>
              </ion-label>
            </ion-item>
          </ion-card>

          <p class="onboarding-later-hint ion-text-center">{{ $t('profile.editProfile.quickSetupLaterHint') }}</p>

          <div class="button-row-onboarding ion-padding">
            <ion-button expand="block" fill="clear" color="medium" :disabled="!referralChoiceMade" @click="skipOnboarding">
              {{ $t('common.skip') || $t('ui.editProfile.skip') }}
            </ion-button>
            <ion-button
                expand="block"
                color="carrot"
                shape="round"
                :class="{ 'ready-pop': canContinue }"
                @click="saveProfile"
                :disabled="!canContinue"
            >
              {{ $t('profile.editProfile.quickSetupContinue') }}
            </ion-button>
          </div>
        </div>
      </template>

      <!-- ================= STANDARD REGULAR EDIT MODE ================= -->
      <template v-else>
        <!-- 👤 Beautiful Avatar Upload Section -->
        <div class="avatar-edit-container ion-text-center fade-in">
          <div class="avatar-wrapper" @click="presentUploadOptions">
            <img 
              :src="editAvatarUrl || currentUser?.user_metadata?.avatar_url || DEFAULT_AVATAR_PLACEHOLDER" 
              class="profile-avatar-img" 
              :alt="$t('ui.editProfile.profileAvatar')"
            />
            <div class="camera-badge">
              <ion-icon :icon="cameraOutline" />
            </div>
            <div v-if="uploadingAvatar" class="avatar-loading-overlay">
              <ion-spinner name="crescent" color="carrot" />
            </div>
          </div>
          <p class="click-hint">{{ $t('profile.editProfile.clickToChange') }}</p>
        </div>

        <ion-card class="fade-in">
          <ion-list lines="inset">
            <ion-item>
              <div class="icon-box" slot="start">
                <ion-icon :icon="calendarOutline" />
              </div>
              <ion-label>
                {{ $t('profile.editProfile.dob') }}
              </ion-label>
              <ion-note slot="end">
                <ion-datetime-button datetime="dobPicker" />
              </ion-note>
            </ion-item>
            <ion-text v-if="fieldErrors.dob" color="danger" class="field-error-text">
              {{ fieldErrors.dob }}
            </ion-text>

            <ion-item button @click="showCountryModal = true">
              <div class="icon-box" slot="start">
                <ion-icon :icon="globeOutline" />
              </div>
              <ion-label>
                {{ $t('profile.editProfile.nationality') }}
              </ion-label>
              <ion-text slot="end" style="color: var(--ion-color-dark)">
                <template v-if="!countries.length">
                  <ion-skeleton-text animated style="width:100px;height:16px;" />
                </template>
                <template v-else-if="selectedCountry">
                  <img :src="selectedCountry.flags.png" style="width:24px; height:16px; margin-right:8px; border-radius: 2px;" :alt="$t('ui.editProfile.countryFlag')" />
                  {{ selectedCountry.name.common }}
                </template>
                <template v-else>
                  {{ $t('profile.editProfile.selectCountry') }}
                </template>
              </ion-text>
            </ion-item>

            <ion-item>
              <div class="icon-box" slot="start">
                <ion-icon :icon="personOutline" />
              </div>
              <ion-label>
                {{ $t('profile.editProfile.gender') }}
              </ion-label>
              <ion-select v-model="editGender" interface="popover" slot="end" :placeholder="$t('profile.editProfile.selectGender')">
                <ion-select-option value="Male">{{ $t('profile.editProfile.genderMale') }}</ion-select-option>
                <ion-select-option value="Female">{{ $t('profile.editProfile.genderFemale') }}</ion-select-option>
                <ion-select-option value="Other">{{ $t('profile.editProfile.genderOther') }}</ion-select-option>
              </ion-select>
            </ion-item>

            <ion-item>
              <div class="icon-box" slot="start">
                <ion-icon :icon="callOutline" />
              </div>
              <ion-input
                  v-model="editPhone"
                  type="tel"
                  label-placement="stacked"
                  :label="$t('profile.editProfile.phone') || $t('ui.editProfile.phoneNumber')"
                  :placeholder="$t('profile.editProfile.phonePlaceholder') || '09xxxxxxxx'"
                  :helper-text="$t('profile.editProfile.phoneHint') || $t('ui.editProfile.usedForStoreDeliveryNotificationsNever')"
                  :class="{ 'ion-invalid': fieldErrors.phone, 'ion-touched': fieldErrors.phone }"
                  :error-text="fieldErrors.phone"
                  @ionInput="clearFieldError('phone')"
              ></ion-input>
            </ion-item>

            <ion-item>
              <div class="icon-box" slot="start">
                <ion-icon :icon="personOutline" />
              </div>
              <ion-input
                  v-model="editDisplayName"
                  label-placement="stacked"
                  :label="$t('profile.editProfile.name') || $t('ui.editProfile.displayName')"
                  :placeholder="$t('profile.editProfile.namePlaceholder') || $t('ui.editProfile.enterYourDisplayName')"
                  :maxlength="40"
                  :helper-text="$t('profile.editProfile.nameRequiredHint') || $t('ui.editProfile.requiredAtLeast1Character')"
                  :class="{ 'ion-invalid': fieldErrors.displayName, 'ion-touched': fieldErrors.displayName }"
                  :error-text="fieldErrors.displayName"
                  @ionInput="clearFieldError('displayName')"
              ></ion-input>
            </ion-item>

            <ion-item>
              <div class="icon-box" slot="start" style="align-self: flex-start; margin-top: 12px;">
                <ion-icon :icon="createOutline" />
              </div>
              <ion-textarea
                  v-model="editBio"
                  auto-grow
                  label-placement="stacked"
                  :maxlength="300"
                  :label="$t('profile.editProfile.bio')"
                  :placeholder="$t('profile.editProfile.bioPlaceholder')"
                  :class="{ 'ion-invalid': fieldErrors.bio, 'ion-touched': fieldErrors.bio }"
                  :error-text="fieldErrors.bio"
                  @ionInput="clearFieldError('bio')"
              ></ion-textarea>
            </ion-item>

            <ion-item>
              <div class="icon-box" slot="start">
                <ion-icon :icon="trophyOutline" />
              </div>
              <ion-label class="ion-text-wrap" style="font-size: 0.85rem;">
                {{ $t('settings.publicProfile') }}
                <p style="margin: 4px 0 0; font-size: 0.8rem; color: var(--ion-color-medium);">
                  {{ $t('settings.publicProfileNote') }}
                </p>
              </ion-label>
              <ion-toggle
                  slot="end"
                  :checked="isPublicProfile ?? false"
                  @ionChange="setPublicProfile($event.detail.checked)"
                  color="carrot"
              ></ion-toggle>
            </ion-item>
          </ion-list>
        </ion-card>

        <ion-card class="fade-in ion-padding-bottom">
          <ion-item lines="none" class="consent-item">
            <ion-checkbox
                :checked="acknowledged"
                @ionChange="acknowledged = $event.detail.checked"
                slot="start"
                color="carrot"
            />
            <ion-label class="ion-text-wrap" style="font-size: 0.85rem;">
              {{ $t('profile.editProfile.consentTitle') }}
              <ul style="margin: 8px 0 0; padding-left: 1.2rem; font-size: 0.8rem; color: var(--ion-color-medium);">
                <li>{{ $t('profile.editProfile.consentContentPhone') }}</li>
                <li>{{ $t('profile.editProfile.consentContentStats') }}</li>
                <li>{{ $t('profile.editProfile.consentContentBio') }}</li>
              </ul>
            </ion-label>
          </ion-item>

          <div style="padding: 16px;">
            <ion-button
                expand="block"
                color="carrot"
                shape="round"
                @click="saveProfile"
                :disabled="!acknowledged || !hasValidDisplayName"
                style="--box-shadow: var(--card-shadow-hover);"
            >
              {{ $t('profile.editProfile.save') }}
            </ion-button>
          </div>
        </ion-card>
      </template>

      <!-- Country Selection Modal (Used in both modes) -->
      <ion-modal :is-open="showCountryModal" @didDismiss="showCountryModal = false">
        <ion-header class="ion-no-border">
          <ion-toolbar>
            <ion-title>{{ $t('profile.editProfile.selectNationality') }}</ion-title>
            <ion-buttons slot="end">
              <ion-button @click="showCountryModal = false">{{ $t('common.close') }}</ion-button>
            </ion-buttons>
          </ion-toolbar>
          <ion-toolbar>
            <ion-searchbar v-model="searchQuery" :placeholder="$t('profile.editProfile.searchCountry')"></ion-searchbar>
          </ion-toolbar>
        </ion-header>

        <ion-content>
          <ion-list lines="inset">
            <ion-item button @click="clearNationality">
              <ion-label style="color: var(--ion-color-medium)">
                {{ $t('profile.editProfile.clearNationality') || $t('ui.editProfile.clearNationality') }}
              </ion-label>
            </ion-item>
            <ion-item
                v-for="c in filteredCountries"
                :key="c.cca2"
                button
                @click="selectCountry(c)"
            >
              <img :src="c.flags.png" style="width:24px; height:16px; margin-right:8px; border-radius: 2px;"  :alt="$t('ui.editProfile.countryFlag')"/>
              <ion-label>{{ c.name.common }}</ion-label>
            </ion-item>
          </ion-list>
        </ion-content>
      </ion-modal>

      <!-- DOB Date Picker Modal (Used in both modes) -->
      <ion-modal :keep-contents-mounted="true" class="dob-modal">
        <ion-datetime
            id="dobPicker"
            color="carrot"
            v-model="editDOB"
            presentation="date"
            :prefer-wheel="true"
            :max="todayISO"
            :show-default-buttons="true"
            :done-text="$t('common.ok')"
            :cancel-text="$t('common.cancel')"
            @ionChange="clearFieldError('dob')"
        ></ion-datetime>
      </ion-modal>
    </ion-content>
  </ion-page>
</template>

<script setup lang="ts">
import {
  IonPage, IonHeader, IonToolbar, IonTitle, IonContent, IonButtons,
  IonBackButton, IonList, IonItem, IonLabel, IonDatetime,
  IonSelect, IonSelectOption, IonTextarea, IonButton, IonModal,
  IonNote, IonSearchbar, IonDatetimeButton, IonText, IonCheckbox,
  IonSkeletonText, IonCard, IonCardContent, IonIcon, IonInput, IonToggle,
  actionSheetController, IonSpinner, toastController
} from "@ionic/vue";
import AppHeader from "@/components/AppHeader.vue";

import {
  editDOB,
  editNationality,
  editGender,
  editBio,
  editPhone,
  editAvatarUrl,
  editDisplayName,
  acknowledged,
  isProfileComplete,
  hasValidDisplayName,
  isPublicProfile,
  setPublicProfile,
  loadUserProfile,
  updateUserProfile, currentUser,
  profileSkipped
} from "@/composables/userProfile";

import {
  calendarOutline,
  createOutline,
  globeOutline,
  personOutline,
  callOutline,
  trophyOutline,
  cameraOutline
} from "ionicons/icons";
import { Camera, CameraResultType, CameraSource } from "@capacitor/camera";
import { useImageResizer } from "@/composables/useImageResizer";
import { useI18n } from "vue-i18n";

import { countries, loadCountries } from "@/composables/useCountries"
import { onBeforeMount, ref, computed } from "vue";
import { supabase } from "@/plugins/supabaseClient";
import { ActivityLogService } from '@/services/ActivityLogService'
import { getMyPrivateProfile } from "@/services/PrivateProfileService";
import { useRouter, onBeforeRouteLeave } from "vue-router";
import { useNotifier } from "@/composables/useNotifier";

const { notifyEvent } = useNotifier();
const { t } = useI18n();
const { resizeImage } = useImageResizer();

const router = useRouter();
// First-run setup is ready to submit (drives the button state and its small "ready" pop).
const canContinue = computed(() => acknowledged.value && hasValidDisplayName.value && referralChoiceMade.value)

const uploadingAvatar = ref(false);

/* ---------------- Field validation ----------------
 * Onboarding fields are optional and skippable, so each optional field is only
 * validated IF the user actually filled it. Errors are surfaced inline under the
 * field. */
type ProfileField = 'displayName' | 'bio' | 'dob' | 'phone';
const fieldErrors = ref<Partial<Record<ProfileField, string>>>({});

// Latest selectable DOB (today) — also fed to the date picker's :max.
const todayISO = computed(() => new Date().toISOString().split('T')[0]);

function clearFieldError(field: ProfileField) {
  if (fieldErrors.value[field]) {
    const next = { ...fieldErrors.value };
    delete next[field];
    fieldErrors.value = next;
  }
}

function validateProfileFields(): boolean {
  const errors: Partial<Record<ProfileField, string>> = {};

  // Display name — REQUIRED (at least one non-whitespace character)
  const name = (editDisplayName.value ?? '').trim();
  if (name.length < 1) {
    errors.displayName = t('profile.editProfile.nameRequired') || t('ui.editProfile.pleaseEnterADisplayName');
  } else if (name.length > 40) {
    errors.displayName = t('profile.editProfile.nameTooLong') || t('ui.editProfile.displayNameMustBe40Characters');
  }

  // Bio — optional; only validate if filled
  const bio = (editBio.value ?? '').trim();
  if (bio.length > 300) {
    errors.bio = t('profile.editProfile.bioTooLong') || t('ui.editProfile.bioMustBe300CharactersOr');
  }

  // Phone — optional; only validate if filled
  const rawPhone = (editPhone.value ?? '').trim();
  if (rawPhone.length > 0) {
    const normalized = rawPhone.replace(/[\s\-()]/g, '');
    if (!/^\+?\d{7,15}$/.test(normalized)) {
      errors.phone = t('profile.editProfile.phoneInvalid') || t('ui.editProfile.enterAValidPhoneNumber7');
    }
  }

  // Date of birth — optional; only validate if filled
  const dob = editDOB.value;
  if (dob) {
    const dobDate = new Date(dob);
    if (isNaN(dobDate.getTime())) {
      errors.dob = t('profile.editProfile.dobInvalid') || t('ui.editProfile.pleaseEnterAValidDateOf');
    } else if (dobDate > new Date()) {
      errors.dob = t('profile.editProfile.dobFuture') || t('ui.editProfile.dateOfBirthCannotBeIn');
    }
  }

  fieldErrors.value = errors;
  return Object.keys(errors).length === 0;
}

async function presentUploadOptions() {
  const actionSheet = await actionSheetController.create({
    header: t("profile.editProfile.avatarOptionsTitle"),
    buttons: [
      {
        text: t("addProduct.photoActions.takePhoto"),
        handler: () => {
          captureImage(CameraSource.Camera);
        }
      },
      {
        text: t("addProduct.photoActions.uploadPhoto"),
        handler: () => {
          captureImage(CameraSource.Photos);
        }
      },
      {
        text: t("common.cancel"),
        role: "cancel"
      }
    ]
  });
  await actionSheet.present();
}

async function captureImage(source: CameraSource) {
  try {
    const image = await Camera.getPhoto({
      quality: 90,
      allowEditing: false,
      resultType: CameraResultType.Uri,
      source
    });

    if (image.webPath) {
      uploadingAvatar.value = true;
      try {
        const resizedFile = await resizeImage(image.webPath, 500, 0.8);
        const url = await uploadAvatarToSupabase(resizedFile);
        if (url) {
          editAvatarUrl.value = url;
        }
      } catch (err) {
        console.error("❌ Failed to process/upload image:", err);
      } finally {
        uploadingAvatar.value = false;
      }
    }
  } catch (error) {
    console.error("Error capturing photo:", error);
  }
}

async function uploadAvatarToSupabase(file: File): Promise<string | null> {
  if (!userId) return null;

  // 🧹 Clean up the old avatar if it exists in Supabase Storage
  const oldUrl = editAvatarUrl.value;
  if (oldUrl && oldUrl.includes("/storage/v1/object/public/avatars/")) {
    const oldPath = oldUrl.split("/storage/v1/object/public/avatars/")[1];
    if (oldPath) {
      try {
        await supabase.storage.from("avatars").remove([oldPath]);
        console.log("🧹 Cleaned up old avatar:", oldPath);
      } catch (err) {
        console.warn("⚠️ Failed to clean up old avatar:", err);
      }
    }
  }

  try {
    const fileExt = "jpg";
    const fileName = `${userId}/${Date.now()}.${fileExt}`;

    const { error: uploadError } = await supabase.storage
      .from("avatars")
      .upload(fileName, file, {
        upsert: true
      });

    if (uploadError) throw uploadError;

    const { data } = supabase.storage
      .from("avatars")
      .getPublicUrl(fileName);

    return data.publicUrl;
  } catch (error: any) {
    console.error("❌ uploadAvatarToSupabase failed:", error);
    return null;
  }
}

interface Country {
  cca2: string;
  name: { common: string };
  flags: { png: string; svg: string };
}


let userId: string | null = null;

const wasComplete = ref(false);

/* ---------------- Referral code (onboarding, Step 1) ----------------
 * Required choice: enter a referral code, or explicitly say "I don't have
 * one" — no silent skip, so attribution isn't lost. Pre-filled and locked
 * in if a ?ref=CODE deep link was captured (see main.ts captureReferralCodeFromUrl). */
const REFERRAL_STORAGE_KEY = 'hf_pending_referral_code';
const referralChoiceMade = ref(false); // true once a redemption row exists (either a code or 'no_code')
const referralMode = ref<'choose' | 'code' | 'applied' | 'none'>('choose');
const referralCodeInput = ref('');
const referralAppliedCode = ref('');
const referralError = ref('');
const referralPrefilled = ref(false);
const referralSubmitting = ref(false);

async function checkExistingReferralChoice() {
  if (!userId) return;
  const { data } = await supabase
    .from('referral_redemptions')
    .select('status, code')
    .eq('referred_user_id', userId)
    .maybeSingle();
  if (data) {
    referralChoiceMade.value = true;
    if (data.status === 'no_code') {
      referralMode.value = 'none';
    } else {
      referralMode.value = 'applied';
      referralAppliedCode.value = data.code || '';
    }
  }
}

async function submitReferralCode(code: string | null) {
  referralError.value = '';
  referralSubmitting.value = true;
  try {
    const { error } = await supabase.rpc('redeem_referral_code', { p_code: code });
    if (error && !/already recorded/i.test(error.message)) {
      ActivityLogService.log('referral_code_redeem_failed', { source: 'edit_profile', error_message: error.message });
      referralError.value = error.message || (t('profile.editProfile.referralInvalid') as string) || t('ui.editProfile.invalidReferralCode');
      return;
    }
    referralChoiceMade.value = true;
    if (code) ActivityLogService.log('referral_code_redeem_success', { source: 'edit_profile' });
    if (code) {
      referralMode.value = 'applied';
      referralAppliedCode.value = code.toUpperCase();
    } else {
      referralMode.value = 'none';
    }
    try { localStorage.removeItem(REFERRAL_STORAGE_KEY); } catch { /* empty */ }
  } finally {
    referralSubmitting.value = false;
  }
}

function applyReferralCodeInput() {
  const code = referralCodeInput.value.trim();
  if (!code) return;
  submitReferralCode(code);
}

function declineReferralCode() {
  submitReferralCode(null);
}

// country modal state
const showCountryModal = ref(false);
const searchQuery = ref("");
const selectedCountry = ref<Country | null>(null);
const loadingProfile = ref(true);
const DEFAULT_AVATAR_PLACEHOLDER = "/placeholders/person.svg";

/* Where to go after first-run setup. The router guard sends a new user here with
 * ?redirect=<where they were going> (usually /scan after tapping Scan on Home), so
 * honour it instead of parking them on the Profile tab. Internal paths only. */
function postSetupDestination(): string {
  const r = router.currentRoute.value.query.redirect;
  const target = typeof r === 'string' ? r.trim() : '';
  if (target.startsWith('/') && !target.startsWith('//') && !target.startsWith('/profile/edit')) {
    return target;
  }
  return wasComplete.value ? '/profile' : '/home';
}

async function skipOnboarding() {
  profileSkipped.value = true;
  // 'quick_setup' = the one-screen first-run setup (the old 3-step wizard logged steps 1–3).
  ActivityLogService.log('onboarding_skip', { step: 'quick_setup', redirect: postSetupDestination() });

  // 🔔 Send skipped notification to Discord
  if (userId) {
    const message = [
      '⏭️ User Skipped Onboarding',
      '',
      `📧 Email: ${currentUser.value?.email ?? 'unknown'}`,
      `👤 Name: ${currentUser.value?.user_metadata?.display_name || currentUser.value?.user_metadata?.full_name || 'Not provided'}`,
    ].join('\n');

    notifyEvent(
        'registration',
        '⏭️ Onboarding Skipped',
        message,
        undefined,
        {
          user_id: userId,
          email: currentUser.value?.email,
        },
        ['discord']
    ).catch(console.error);

    // Mark as completed/skipped so they don't trigger completion notifications later
    await supabase
        .from('user_profiles')
        .update({ profile_completed_notified: true })
        .eq('id', userId);
  }

  router.replace(postSetupDestination());
}



const filteredCountries = computed(() =>
    countries.value.filter(c =>
        c.name.common.toLowerCase().includes(searchQuery.value.toLowerCase())
    )
)

function selectCountry(c: Country) {
  editNationality.value = c.cca2;
  selectedCountry.value = c;
  showCountryModal.value = false;
}

function clearNationality() {
  editNationality.value = null;
  selectedCountry.value = null;
  showCountryModal.value = false;
}



onBeforeMount(async () => {
  const { data: userData } = await supabase.auth.getUser()
  if (!userData?.user) {
    router.push("/login")
    return
  }

  userId = userData.user.id
  await loadUserProfile(userId)
  wasComplete.value = isProfileComplete.value

  if (!wasComplete.value) {
    // Pre-fill the name from the sign-in provider when the profile row has none
    // (Apple only shares the name once, so it often arrives via auth metadata).
    if (!(editDisplayName.value ?? '').trim()) {
      const meta = userData.user.user_metadata ?? {}
      const fromProvider = String(meta.display_name || meta.full_name || meta.name || '').trim().slice(0, 40)
      if (fromProvider) editDisplayName.value = fromProvider
    }
    ActivityLogService.log('onboarding_step_view', { step: 'quick_setup' })
  }

  if (!wasComplete.value) {
    await checkExistingReferralChoice();
    if (!referralChoiceMade.value) {
      try {
        const pending = localStorage.getItem(REFERRAL_STORAGE_KEY);
        if (pending) {
          referralPrefilled.value = true;
          referralCodeInput.value = pending;
          referralMode.value = 'code';
          await submitReferralCode(pending);
          // If the prefilled code turned out invalid (e.g. edited/expired), fall
          // back to letting the user choose manually instead of getting stuck.
          if (!referralChoiceMade.value) {
            referralPrefilled.value = false;
            referralMode.value = 'choose';
          }
        }
      } catch { /* empty */ }
    }
  }

  // If countries already in memory, skip fetch
  if (!countries.value.length) {
    await loadCountries()
  }

  if (editNationality.value) {
    selectedCountry.value =
        countries.value.find(c => c.cca2 === editNationality.value) || null
  }

  loadingProfile.value = false
})

onBeforeRouteLeave((to, from, next) => {
  profileSkipped.value = true;
  next();
})


async function saveProfile() {
  if (!userId) return;

  // Normalize to the trimmed value so " R " is stored as "R"
  editDisplayName.value = (editDisplayName.value ?? '').trim();

  /* 0️⃣ Validate all fields; tell the user exactly which one is wrong */
  if (!validateProfileFields()) {
    const messages = Object.values(fieldErrors.value);
    const toast = await toastController.create({
      message: messages.length === 1
        ? messages[0]
        : (t('profile.editProfile.fixErrors') || t('ui.editProfile.pleaseFixTheHighlightedFields')),
      duration: 3000,
      position: 'bottom',
      color: 'danger'
    });
    await toast.present();
    return;
  }

  /* 1️⃣ Save profile fields */
  const saveError = await updateUserProfile(userId);
  if (saveError) {
    ActivityLogService.log('profile_update_failed', { user_id: userId, error_message: saveError.message });
    const toast = await toastController.create({
      message: (t('profile.editProfile.saveFailed') || t('ui.editProfile.couldNotSaveYourProfile'))
        + (saveError.message ? `: ${saveError.message}` : ''),
      duration: 4000,
      position: 'bottom',
      color: 'danger'
    });
    await toast.present();
    return;
  }

  /* Update auth metadata for avatar and name */
  const { error: authUpdateError } = await supabase.auth.updateUser({
    data: {
      avatar_url: editAvatarUrl.value,
      display_name: editDisplayName.value,
      full_name: editDisplayName.value
    }
  });
  if (authUpdateError) {
    console.error('Failed to update auth metadata for avatar/name', authUpdateError);
  }

  ActivityLogService.log('profile_update_success', { user_id: userId, onboarding: !wasComplete.value, consent_acknowledged: acknowledged.value });

  /* 2️⃣ Re-fetch profile (authoritative state after save) */
  const { data: profileRow, error } = await supabase
      .from('user_profiles')
      .select(`
      display_name,
      bio,
      profile_completed_notified
    `)
      .eq('id', userId)
      .single();

  // Sensitive fields come from a server function, not from user_profiles.
  const priv = await getMyPrivateProfile();
  const profile = profileRow
      ? { ...profileRow, date_of_birth: priv?.date_of_birth ?? null, phone: priv?.phone ?? null }
      : null;

  if (error || !profile) {
    console.warn('Failed to reload profile after save', error);
    router.replace(postSetupDestination());
    return;
  }

  /* 3️⃣ Check completion state & Notify (ONCE) */
  if (!wasComplete.value && !profile.profile_completed_notified) {
    const genderName = editGender.value === 'Other' ? 'Prefer not to say' : (editGender.value || 'Not provided');
    const countryName = selectedCountry.value?.name.common || 'Not provided';

    const message = [
      '🎉 User Completed Onboarding',
      '',
      `📧 Email: ${currentUser.value?.email ?? 'unknown'}`,
      `👤 Name: ${profile.display_name || 'Not provided'}`,
      `🎂 Date of Birth: ${profile.date_of_birth || 'Not provided'}`,
      `🌍 Nationality: ${countryName}`,
      `👤 Gender: ${genderName}`,
      `📞 Phone: ${profile.phone || 'Not provided'}`,
      `📝 Bio: ${profile.bio || 'Not provided'}`,
    ].join('\n');

    notifyEvent(
        'registration',
        '🎉 User Completed Onboarding',
        message,
        undefined,
        {
          user_id: userId,
          email: currentUser.value?.email,
          name: profile.display_name,
          date_of_birth: profile.date_of_birth,
          nationality: countryName,
          gender: genderName,
          bio: profile.bio,
        },
        ['discord']
    ).catch(console.error);

    /* 4️⃣ Mark as notified (CRITICAL) */
    await supabase
        .from('user_profiles')
        .update({ profile_completed_notified: true })
        .eq('id', userId);
  }

  /* 5️⃣ Leave edit page (explicit navigation for native) */
  router.replace(postSetupDestination());
}
</script>

<style scoped>
ion-card {
  margin: 16px 0 24px;
  border-radius: var(--radius-lg);
  box-shadow: var(--card-shadow);
  overflow: hidden;
}

.field-error-text {
  display: block;
  font-size: 0.78rem;
  padding: 4px 16px 8px;
}

.icon-box {
  width: 36px;
  height: 36px;
  border-radius: var(--radius-md);
  display: flex;
  align-items: center;
  justify-content: center;
  margin-right: 12px;
  background: rgba(var(--ion-color-carrot-rgb), 0.1);
  border: 1px solid rgba(var(--ion-color-carrot-rgb), 0.1);
}

.icon-box ion-icon {
  font-size: 20px;
  color: var(--ion-color-carrot);
}

ion-item {
  --padding-start: 16px;
  --padding-end: 16px;
  --inner-padding-top: 12px;
  --inner-padding-bottom: 12px;
}

.consent-item {
  --background: transparent;
  padding: 8px 16px;
}

/* Animations */
.fade-in {
  animation: fadeIn 0.6s ease-out;
}

@keyframes fadeIn {
  from { opacity: 0; transform: translateY(10px); }
  to { opacity: 1; transform: translateY(0); }
}

ion-toolbar {
  --background: transparent;
  --border-width: 0;
}

.required-star {
  color: var(--ion-color-danger);
  margin-left: 4px;
}

/* Avatar edit styling */
.avatar-edit-container {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  margin: 24px 0 16px;
}

.avatar-wrapper {
  position: relative;
  width: 120px;
  height: 120px;
  border-radius: 50%;
  cursor: pointer;
  box-shadow: var(--card-shadow);
}

.profile-avatar-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  border-radius: 50%;
  border: 4px solid var(--ion-card-background, #fff);
  background: var(--ion-color-step-100);
}

.camera-badge {
  position: absolute;
  bottom: 0;
  right: 0;
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: var(--ion-color-carrot);
  color: white;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: var(--card-shadow-hover);
  border: 2px solid var(--ion-card-background, #fff);
}

.camera-badge ion-icon {
  font-size: 18px;
}

.avatar-loading-overlay {
  position: absolute;
  inset: 0;
  background: rgba(var(--ion-card-background-rgb, 255, 255, 255), 0.7);
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
}

.click-hint {
  font-size: 0.85rem;
  color: var(--ion-color-medium);
  margin-top: 8px;
  margin-bottom: 0;
}

/* First-run setup: sections arrive one after another, quickly (≈0.5 s in all),
   and stay tappable throughout. */
.setup-stagger > * {
  animation: setupIn 0.28s ease-out both;
}
.setup-stagger > *:nth-child(2) { animation-delay: 0.05s; }
.setup-stagger > *:nth-child(3) { animation-delay: 0.1s; }
.setup-stagger > *:nth-child(4) { animation-delay: 0.15s; }
.setup-stagger > *:nth-child(5) { animation-delay: 0.2s; }
.setup-stagger > *:nth-child(n+6) { animation-delay: 0.25s; }

@keyframes setupIn {
  from { opacity: 0; transform: translateY(8px); }
  to { opacity: 1; transform: translateY(0); }
}

/* A small nudge the moment everything required is filled in. */
.ready-pop {
  animation: readyPop 0.32s ease-out;
}

@keyframes readyPop {
  0% { transform: scale(1); }
  45% { transform: scale(1.04); }
  100% { transform: scale(1); }
}

@media (prefers-reduced-motion: reduce) {
  .setup-stagger > *,
  .ready-pop {
    animation: none;
  }
}

/* First-run setup */
.onboarding-intro {
  margin: 8px 16px 0;
}

.onboarding-intro h2 {
  font-size: var(--hf-text-title);
  font-weight: var(--hf-weight-bold);
  margin: 0 0 6px;
}

.onboarding-intro p {
  font-size: var(--hf-text-body);
  color: var(--ion-color-medium);
  margin: 0;
}

.onboarding-later-hint {
  font-size: var(--hf-text-caption);
  color: var(--ion-color-medium);
  margin: 0 16px;
}

.button-row-onboarding {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.button-row-onboarding ion-button {
  flex: 1;
  margin: 0;
  height: 44px;
  --border-width: 1px;
  font-size: var(--hf-text-body);
}

/* First-run setup fits one screen: tighter cards, sentence-case buttons and
   compact consent text (same wording). */
.setup-stagger ion-card { margin: 12px 16px; }
.setup-stagger ion-card-content { padding: 16px; }
.setup-stagger ion-item { --inner-padding-top: 8px; --inner-padding-bottom: 8px; }
.setup-stagger ion-button {
  text-transform: none;
  letter-spacing: 0;
  font-weight: var(--hf-weight-bold);
}
.setup-stagger .consent-item {
  --inner-padding-top: 0;
  --inner-padding-bottom: 0;
  --min-height: 0;
  margin-top: 0;
  padding: 0;
}
.consent-text {
  font-size: var(--hf-text-caption);
  line-height: 1.45;
}
.consent-list { margin: 4px 0; padding-left: 16px; color: var(--ion-color-medium); }

.referral-prompt {
  margin: 0 0 8px;
  font-size: var(--hf-text-body);
  font-weight: var(--hf-weight-bold);
}

.referral-status-line {
  margin: 0;
}

.referral-error {
  color: var(--ion-color-danger, #eb445a);
  font-size: 0.85rem;
  margin: 4px 0 12px;
}
</style>

