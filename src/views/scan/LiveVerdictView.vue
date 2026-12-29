<template>
  <ion-page>
    <!-- The camera is drawn natively behind the webview; this page is deliberately transparent. -->
    <ion-content :fullscreen="true" class="live-content" :scroll-y="false">
      <div ref="stageRef" class="stage">
        <!-- Shown while the photo is taken and the label is read, then the add-product flow opens -->
        <div v-if="busy" class="busy-overlay">
          <ion-spinner name="crescent" />
          <div class="busy-text">{{ busyMessage }}</div>
        </div>

        <template v-if="supported">
          <div
            v-for="b in boxes"
            :key="b.key"
            class="hl-box"
            :style="{ left: b.x + 'px', top: b.y + 'px', width: b.width + 'px', height: b.height + 'px', borderColor: b.color }"
          >
            <span class="hl-label" :class="'hl-label--' + b.ion" :style="{ background: b.color }">{{ b.label }}</span>
          </div>
        </template>

        <!-- Only text inside this box is read; the verdict card at the bottom is never scanned. -->
        <div v-if="supported && running" class="scan-box" :class="'scan-box--' + verdictClass" :style="scanBoxStyle" aria-hidden="true">
          <span class="scan-hint" :class="'scan-hint--' + verdictClass">{{ searching ? $t('ui.liveVerdict.findAndPlaceItInThe') : verdict === 'scanning' ? $t('ui.liveVerdict.reading') : verdict }}</span>
        </div>

        <!-- Points at the ingredient heading so the user knows they are in the right place. -->
        <div v-for="(m, i) in headerBoxes" :key="'hdr' + i" class="hdr-box" :style="{ left: m.x + 'px', top: m.y + 'px', width: m.width + 'px', height: m.height + 'px' }"></div>

        <div class="top-bar">
          <button class="round-btn" :aria-label="$t('ui.liveVerdict.close')" @click="close">
            <ion-icon :icon="closeOutline" />
          </button>
          <div class="top-actions">
            <button class="round-btn" :aria-label="$t('ui.liveVerdict.whatIsLiveScan')" @click="helpOpen = true">
              <ion-icon :icon="helpCircleOutline" />
            </button>
            <button v-if="running" class="round-btn" :aria-label="torchOn ? $t('ui.liveVerdict.turnTorchOff') : $t('ui.liveVerdict.turnTorchOn')" @click="toggleTorch">
              <ion-icon :icon="torchOn ? flashlight : flashlightOutline" />
            </button>
          </div>
        </div>

        <div class="bottom-card" :class="'bottom-card--' + verdictClass">
          <template v-if="!supported">
            <div class="verdict-title">{{ $t('ui.liveVerdict.notAvailableHere') }}</div>
            <div class="verdict-sub">{{ $t('ui.liveVerdict.liveScanNeedsTheHalalFormosa') }}</div>
          </template>
          <template v-else-if="error">
            <div class="verdict-title">{{ $t('ui.liveVerdict.canTStart') }}</div>
            <div class="verdict-sub">{{ error }}</div>
            <ion-button size="small" color="carrot" class="retry" @click="start">{{ $t('ui.liveVerdict.tryAgain') }}</ion-button>
          </template>
          <template v-else>
            <div class="product-row">
              <span class="product-label">{{ $t('ui.liveVerdict.product') }}</span>
              <span class="product-name" :class="{ 'product-name--pending': !productName }">{{ productName || (verdict === 'scanning' ? '—' : $t('ui.liveVerdict.lookingForTheProductName')) }}</span>
              <span v-if="productNameEn" class="product-name-en">{{ productNameEn }}</span>
              <span v-else-if="translatingName" class="product-name-en product-name-en--pending">{{ $t('ui.liveVerdict.translating') }}</span>
            </div>
            <div class="verdict-title">{{ verdictTitle }}</div>
            <div class="verdict-sub">{{ verdictSub }}</div>

            <div v-if="showContributePrompt" class="contribute">
              <div v-if="contributeKind === 'missing'" class="contribute-text">
                <strong>{{ $t('ui.liveVerdict.newToHalalFormosa') }}</strong> {{ $t('ui.liveVerdict.weDonTHaveThisProduct') }}
              </div>
              <div v-else class="contribute-text">
                <strong>{{ $t('ui.liveVerdict.helpTheCommunity') }}</strong> {{ $t('ui.liveVerdict.addThisProductSoOthersCan') }}
              </div>
              <div class="contribute-actions">
                <ion-button size="small" color="carrot" @click="onContribute">{{ $t('ui.liveVerdict.addThisProduct') }}</ion-button>
                <ion-button size="small" fill="clear" color="light" @click="dismissPrompt">{{ $t('ui.liveVerdict.notNow') }}</ion-button>
              </div>
              <div class="contribute-note">{{ $t('ui.liveVerdict.takesAPhotoOfTheLabel') }}</div>
              <div v-if="contributeError" class="contribute-error">{{ contributeError }}</div>
            </div>
          </template>
          <div class="disclaimer">
            {{ $t('ui.liveVerdict.readsTheLabelOnYourPhone') }}
          </div>
        </div>

        <ScanModeSwitcher current="live" class="live-switcher" />
        <LiveVerdictHelpModal v-model:open="helpOpen" />
      </div>
    </ion-content>
  </ion-page>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { IonPage, IonContent, IonIcon, IonButton, IonSpinner, onIonViewDidEnter, onIonViewWillLeave } from '@ionic/vue'
import { closeOutline, flashlight, flashlightOutline, helpCircleOutline } from 'ionicons/icons'
import { useRouter } from 'vue-router'
import { isLiveVerdictSupported } from '@/utils/liveScanPlatform'
import useLiveVerdict from '@/composables/useLiveVerdict'
import useLiveContribute from '@/composables/useLiveContribute'
import ScanModeSwitcher from '@/components/scan/ScanModeSwitcher.vue'
import LiveVerdictHelpModal from '@/components/scan/LiveVerdictHelpModal.vue'
import { countMuslimFriendly } from '@/utils/liveVerdictTracker'
import { contributePromptKind } from '@/utils/liveContribute'
import { isContributionLimitReached } from '@/composables/useScanQuotaReward'
import { extractIonColor } from '@/utils/ingredientHelpers'
import { LIVE_SCAN_REGION } from '@/utils/liveScanRegion'
import { isDonor } from '@/composables/useSubscriptionStatus'
import { presentProPaywall } from '@/utils/proPaywall'
import { mapImageBoxToView, liveMatchKey, liveDisplayName, liveEnglishName } from '@/utils/liveVerdictMatcher'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()

const router = useRouter()
const supported = isLiveVerdictSupported()
const helpOpen = ref(false)

const {
  running, error, verdict, productName, productNameEn, translatingName, lookupName, productMatch,
  highlights, frameSize, torchOn, ingredientsFound, headerMarks, start, stop, toggleTorch,
} = useLiveVerdict({ getViewSize: () => viewSize.value })

const { busy, busyMessage, error: contributeError, contribute } = useLiveContribute({ stopCamera: stop })

// Products the user said "Not now" to, so the prompt does not nag during this visit. Keyed by the
// product name, so it comes back for the next product.
const dismissedKeys = ref<string[]>([])
const contributionLimitReached = ref(false)

const promptKey = computed(() => lookupName.value || productName.value)

const contributeKind = computed(() =>
  contributePromptKind({
    available: supported,
    running: running.value,
    hasError: !!error.value,
    limitReached: contributionLimitReached.value,
    // Any detection counts: enough label text read, a product name, or a flagged ingredient.
    detected: verdict.value !== 'scanning' || !!productName.value || highlights.value.length > 0,
    match: productMatch.value,
    dismissed: dismissedKeys.value.includes(promptKey.value),
  }),
)
const showContributePrompt = computed(() => contributeKind.value !== null)

function dismissPrompt() {
  dismissedKeys.value.push(promptKey.value)
}

function onContribute() {
  void contribute(productNameEn.value || productName.value)
}

const stageRef = ref<HTMLElement | null>(null)
const viewSize = ref({ width: window.innerWidth, height: window.innerHeight })

function measure() {
  const el = stageRef.value
  if (el) viewSize.value = { width: el.clientWidth, height: el.clientHeight }
}

const scanBoxStyle = computed(() => {
  const r = LIVE_SCAN_REGION
  return {
    left: r.left * 100 + '%',
    top: r.top * 100 + '%',
    width: r.width * 100 + '%',
    height: r.height * 100 + '%',
  }
})

const boxes = computed(() => {
  if (!frameSize.value.width) return []
  const out: { key: string; x: number; y: number; width: number; height: number; color: string; ion: string; label: string }[] = []
  for (const h of highlights.value) {
    const ion = extractIonColor(h.color)
    // Only flagged ingredients get a box; "Muslim-friendly" matches are not shown live.
    if (ion !== 'danger' && ion !== 'warning') continue
    h.boxes?.forEach((box, i) => {
      const mapped = mapImageBoxToView(box, frameSize.value, viewSize.value)
      out.push({
        key: `${liveMatchKey(h)}#${i}`,
        ...mapped,
        color: `var(--ion-color-${ion})`,
        ion,
        // English name only; the colour carries Haram / Syubhah, and the bottom banner spells it out.
        label: liveEnglishName(h),
      })
    })
  }
  return out
})

const headerBoxes = computed(() => {
  if (!frameSize.value.width) return []
  return headerMarks.value.map(m => ({ text: m.text, ...mapImageBoxToView(m.box, frameSize.value, viewSize.value) }))
})

const flagged = computed(() =>
  highlights.value.filter(h => ['danger', 'warning'].includes(extractIonColor(h.color))),
)

const MAX_FLAGGED_SHOWN = 3

// Haram first, then Syubhah; show the top few names and fold the rest into "+N".
const flaggedSummary = computed(() => {
  const rank = (h: (typeof flagged.value)[number]) => (extractIonColor(h.color) === 'danger' ? 0 : 1)
  const names = [...flagged.value].sort((a, b) => rank(a) - rank(b)).map(liveDisplayName)
  const shown = names.slice(0, MAX_FLAGGED_SHOWN).join(', ')
  const extra = names.length - MAX_FLAGGED_SHOWN
  return extra > 0 ? `${shown} +${extra}` : shown
})

const friendlyCount = computed(() => countMuslimFriendly(highlights.value))

const verdictClass = computed(() => {
  if (!supported || error.value) return 'idle'
  return { scanning: 'idle', Haram: 'danger', Syubhah: 'warning', 'Muslim-friendly': 'primary' }[verdict.value]
})

const searching = computed(() => running.value && !ingredientsFound.value)

const verdictTitle = computed(() => {
  if (searching.value) return t('ui.liveVerdict.findTheIngredientList')
  return verdict.value === 'scanning' ? 'Reading the ingredients…' : verdict.value
})

const verdictSub = computed(() => {
  if (headerMarks.value.length && verdict.value === 'scanning') return 'Ingredient list found. Keep it inside the box.'
  if (searching.value) return t('ui.liveVerdict.moveTheLabelUntilTheHeading')
  switch (verdict.value) {
    case 'Haram':
    case 'Syubhah':
      return 'Flagged: ' + flaggedSummary.value
    case 'Muslim-friendly':
      return friendlyCount.value > 0
        ? `${friendlyCount.value} Muslim-friendly ingredient${friendlyCount.value === 1 ? '' : 's'} detected. None flagged so far.`
        : t('ui.liveVerdict.noneFlaggedSoFarMoveAcross')
    default:
      return running.value ? t('ui.liveVerdict.holdSteadySoTheTextIs') : t('ui.liveVerdict.startingCamera')
  }
})

function close() {
  router.back()
}

onMounted(() => {
  measure()
  window.addEventListener('resize', measure)
})
onBeforeUnmount(() => {
  window.removeEventListener('resize', measure)
  void stop()
})

onIonViewDidEnter(async () => {
  measure()
  if (supported) {
    // Pro only. Also covers opening /scan/live directly, not just the mode switcher.
    if (!isDonor.value && !(await presentProPaywall('live_verdict'))) {
      router.back()
      return
    }
    void start()
  }
  try {
    contributionLimitReached.value = await isContributionLimitReached()
  } catch {
    contributionLimitReached.value = false
  }
})
onIonViewWillLeave(() => {
  void stop()
})
</script>

<style scoped>
.live-content {
  --background: transparent;
}
.stage {
  position: absolute;
  inset: 0;
  overflow: hidden;
  pointer-events: none;
}
.scan-box {
  position: absolute;
  border: 2px dashed rgba(255, 255, 255, 0.9);
  border-radius: 12px;
  box-sizing: border-box;
  box-shadow: 0 0 0 9999px rgba(0, 0, 0, 0.35);
}
.scan-box--danger { border: 3px solid var(--ion-color-danger); }
.scan-box--warning { border: 3px solid var(--ion-color-warning); }
.scan-box--primary { border: 3px solid var(--ion-color-primary); }
.scan-hint.scan-hint--danger { background: var(--ion-color-danger); color: #fff; font-weight: 700; }
.scan-hint.scan-hint--warning { background: var(--ion-color-warning); color: #000; font-weight: 700; }
.scan-hint.scan-hint--primary { background: var(--ion-color-primary); color: #fff; font-weight: 700; }
.scan-hint {
  position: absolute;
  left: 50%;
  bottom: 6px;
  transform: translateX(-50%);
  max-width: 90%;
  padding: 2px 10px;
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.55);
  color: #fff;
  font-size: 12px;
  white-space: nowrap;
}
.hdr-box {
  position: absolute;
  border: 2px solid #fff;
  border-radius: 6px;
  box-sizing: border-box;
}
.hl-box {
  position: absolute;
  border: 3px solid;
  border-radius: 6px;
  box-sizing: border-box;
}
.hl-label {
  position: absolute;
  left: -3px;
  bottom: 100%;
  margin-bottom: 2px;
  max-width: 70vw;
  padding: 2px 8px;
  border-radius: 6px;
  font-size: 12px;
  font-weight: 700;
  line-height: 1.3;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  color: #fff;
}
/* Yellow chips use black text (brand guidelines). */
.hl-label--warning {
  color: #000;
}
.top-bar {
  position: absolute;
  top: calc(env(safe-area-inset-top, 0px) + 12px);
  left: 12px;
  right: 12px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  pointer-events: auto;
}
.top-actions {
  display: flex;
  gap: 8px;
}
.round-btn,
.round-btn-spacer {
  width: 44px;
  height: 44px;
  border-radius: 50%;
  border: 0;
}
.round-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.55);
  color: #fff;
  font-size: 22px;
}
.bottom-card {
  position: absolute;
  left: 12px;
  right: 12px;
  /* sits above the mode switcher */
  bottom: calc(env(safe-area-inset-bottom, 0px) + 84px);
  padding: 14px 16px;
  border-radius: 16px;
  background: rgba(20, 20, 22, 0.88);
  color: #fff;
  pointer-events: auto;
  border-left: 8px solid transparent;
}
.bottom-card--danger { border-left-color: var(--ion-color-danger); }
.bottom-card--warning { border-left-color: var(--ion-color-warning); }
.bottom-card--primary { border-left-color: var(--ion-color-primary); }
.product-row {
  display: flex;
  flex-direction: column;
  margin-bottom: 8px;
}
.product-label {
  font-size: 11px;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  opacity: 0.6;
}
.product-name {
  font-size: 16px;
  font-weight: 600;
  overflow: hidden;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  -webkit-box-orient: vertical;
}
.product-name-en {
  margin-top: 2px;
  font-size: 14px;
  opacity: 0.85;
}
.product-name-en--pending {
  opacity: 0.5;
}
.product-name--pending {
  font-weight: 400;
  opacity: 0.6;
}
.verdict-title {
  font-size: 22px;
  font-weight: 800;
}
.verdict-sub {
  margin-top: 2px;
  font-size: 14px;
  opacity: 0.9;
}
.live-switcher {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
}
.contribute {
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid rgba(255, 255, 255, 0.15);
}
.contribute-text {
  font-size: 14px;
  line-height: 1.35;
}
.contribute-actions {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-top: 8px;
}
.contribute-note {
  margin-top: 4px;
  font-size: 11px;
  opacity: 0.65;
}
.contribute-error {
  margin-top: 6px;
  font-size: 12px;
  color: var(--ion-color-danger);
}
.busy-overlay {
  position: absolute;
  inset: 0;
  z-index: 20;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  background: var(--ion-background-color, #fff);
  color: var(--ion-text-color, #000);
  pointer-events: auto;
}
.busy-text {
  font-size: 15px;
  font-weight: 600;
}
.disclaimer {
  margin-top: 8px;
  font-size: 11px;
  opacity: 0.65;
}
.retry {
  margin-top: 8px;
}
</style>

<style>
/* While the native camera is behind the webview, every layer above it must be see-through. */
html.live-verdict-active,
html.live-verdict-active body,
html.live-verdict-active ion-app,
html.live-verdict-active ion-router-outlet,
html.live-verdict-active .ion-page,
html.live-verdict-active ion-content {
  background: transparent !important;
  --background: transparent !important;
}
</style>
