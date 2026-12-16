<template>
  <article class="post-card" :class="[statusClass, { playing: active, expanded }]">
    <div class="post-photo" role="button" tabindex="0" :aria-label="post.name" @click="onPhotoTap" @keydown.enter="onPhotoTap">
      <!-- The same photo, blurred and enlarged, fills what the whole photo leaves empty. -->
      <img class="bg-blur" :src="getOptimizedImageUrl(post.photoFrontUrl, 800, 800, 'contain')" alt="" aria-hidden="true" decoding="async" />
      <div ref="slidesEl" class="slides" @scroll.passive="onSlidesScroll" @pointerdown="stopAutoSlide" @touchstart.passive="stopAutoSlide" @wheel.passive="stopAutoSlide">
        <div class="slide">
          <img
            :src="getOptimizedImageUrl(post.photoFrontUrl, 800, 800, 'contain')"
            :alt="post.name"
            loading="lazy"
            decoding="async"
            @error="onProductImageError"
          />
        </div>
        <div v-if="hasBack" class="slide" :class="{ 'has-hl': !!backHl }">
          <ingredient-highlight-image
            v-if="backHl"
            :src="post.photoBackUrl!"
            :ocr-image-width="backHl.width"
            :ocr-image-height="backHl.height"
            :highlights="backHl.highlights"
            fill
          />
          <img v-else :src="post.photoBackUrl!" :alt="t('discover.post.backPhoto', { name: post.name })" loading="lazy" decoding="async" @error="backFailed = true" />
        </div>
      </div>
      <div v-if="hasBack" class="dots" aria-hidden="true">
        <span class="dot" :class="{ on: slide === 0 }"></span>
        <span class="dot" :class="{ on: slide === 1 }"></span>
      </div>
      <div class="scrim-top" aria-hidden="true"></div>
      <div v-if="expanded" class="scrim-full" aria-hidden="true"></div>
      <div class="scrim-bottom" aria-hidden="true"></div>

      <span v-if="post.partnerTier" class="tier-badge" :class="post.partnerTier.toLowerCase()">{{ post.partnerTier.toUpperCase() }}</span>
      <template v-if="burst">
        <span class="burst-ring" aria-hidden="true"></span>
        <svg class="burst" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7-4.5-9-9a4.5 4.5 0 0 1 9-2 4.5 4.5 0 0 1 9 2c-2 4.5-9 9-9 9z" /></svg>
      </template>
    </div>

    <header class="post-head">
    <div class="byline">
      <component
        :is="post.storeNames[0] ? 'button' : 'div'"
        class="store-avatar"
        :class="{ tappable: !!post.storeNames[0] }"
        :type="post.storeNames[0] ? 'button' : undefined"
        :aria-label="post.storeNames[0] || undefined"
        :aria-hidden="post.storeNames[0] ? undefined : 'true'"
        @click.stop="post.storeNames[0] && emit('store', post.storeNames[0])"
      >
        <img v-if="storeLogo && !storeLogoFailed" :src="storeLogo" :alt="post.storeNames[0] || ''" class="store-avatar-img" @error="storeLogoFailed = true" />
        <span v-else>{{ storeInitials }}</span>
      </component>
      <div class="byline-text">
        <button v-if="post.storeNames[0]" type="button" class="by-store" @click.stop="emit('store', post.storeNames[0])">@{{ post.storeNames[0] }}</button>
        <span v-else class="by-store plain">{{ categoryLabel }}</span>
        <button v-if="post.contributorName" type="button" class="by-user" @click.stop="emit('contributor', post)">{{ t('discover.post.addedBy', { name: post.contributorName }) }}</button>
        <span class="by-meta"><template v-if="post.storeNames[0] && categoryLabel">{{ categoryLabel }} · </template>{{ ago }}</span>
      </div>
    </div>
    </header>

    <div class="post-bottom">
      <div class="post-info">
        <button type="button" class="verdict-pill" :class="verdictClass" :aria-label="t('discover.post.onlyStatus', { status: t('search.status.' + post.status) })" @click.stop="emit('status', post.status)">
          <component :is="verdictIcon" :size="20" aria-hidden="true" />
          <span>{{ t('search.status.' + post.status) }}</span>
        </button>
        <h3 class="post-name" @click="emit('open', post)">{{ post.name }}</h3>
        <div v-if="post.description" class="desc-wrap">
          <p ref="descEl" class="post-desc" :class="{ clamped: !expanded }" @click.stop="expanded ? (expanded = false) : emit('open', post)">{{ post.description }}</p>
          <button v-if="canExpand || expanded" type="button" class="more-btn" @click.stop="expanded = !expanded">{{ expanded ? t('discover.post.less') : t('discover.post.more') }}</button>
        </div>
      </div>

      <div class="post-rail">
        <rail-profile-button />
        <love-button :product-id="post.id" source="feed" stack />
        <button type="button" class="rail-btn" :aria-label="t('search.details.save')" @click.stop="emit('save', post)">
          <ion-icon :icon="saved ? bookmark : bookmarkOutline" aria-hidden="true" />
          <span v-if="(post.saveCount ?? 0) > 0" class="rail-count">{{ compact(post.saveCount ?? 0) }}</span>
        </button>
        <button type="button" class="rail-btn" :aria-label="t('search.details.share')" @click.stop="emit('share', post)">
          <ion-icon :icon="shareOutline" aria-hidden="true" />
          <span v-if="(post.shareCount ?? 0) > 0" class="rail-count">{{ compact(post.shareCount ?? 0) }}</span>
        </button>
        <button type="button" class="rail-btn" :aria-label="t('discover.post.menu.title')" @click.stop="emit('more', post)">
          <ion-icon :icon="ellipsisHorizontal" aria-hidden="true" />
        </button>
      </div>
    </div>
  </article>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { IonIcon } from '@ionic/vue'
import { bookmark, bookmarkOutline, ellipsisHorizontal, shareOutline } from 'ionicons/icons'
import { CheckCircle2, ShieldCheck, AlertCircle, XCircle, AlertTriangle } from 'lucide-vue-next'
import { useI18n } from 'vue-i18n'
import dayjs from 'dayjs'
import utc from 'dayjs/plugin/utc'
import relativeTime from 'dayjs/plugin/relativeTime'
import LoveButton from '@/components/discover/LoveButton.vue'
import RailProfileButton from '@/components/discover/RailProfileButton.vue'
import IngredientHighlightImage from '@/components/scan/IngredientHighlightImage.vue'
import { backPhotoHighlights, type BackPhotoHighlights } from '@/composables/useBackPhotoHighlights'
import { useLoves } from '@/composables/useLoves'
import { useSavedItems } from '@/composables/useSavedItems'
import { getOptimizedImageUrl, onProductImageError } from '@/utils/imageHelpers'
import type { DiscoverPost } from '@/types/Discover'

dayjs.extend(utc)
dayjs.extend(relativeTime)

const HINT_KEY = 'discover_double_tap_hint_seen'
const DOUBLE_TAP_MS = 300

const props = defineProps<{ post: DiscoverPost; showHint?: boolean; storeLogo?: string | null; active?: boolean }>()
const storeLogoFailed = ref(false)
// Swipe left for the back of the pack. Used raw: back photos have no stored thumbnail, and the image transform is billed per image.
const backFailed = ref(false)
const slide = ref(0)
// Caption: two lines with "more"; "more" opens the whole description over a darker photo.
const expanded = ref(false)
const canExpand = ref(false)
const descEl = ref<HTMLElement | null>(null)
function measureDesc() {
  const el = descEl.value
  canExpand.value = !!el && !expanded.value && el.scrollHeight > el.clientHeight + 1
}
onMounted(() => { void nextTick(measureDesc) })
watch(() => props.post.description, () => { expanded.value = false; void nextTick(measureDesc) })
const slidesEl = ref<HTMLElement | null>(null)
const hasBack = computed(() => !!props.post.photoBackUrl && !backFailed.value)
function onSlidesScroll() {
  const el = slidesEl.value
  if (el && el.clientWidth) slide.value = Math.round(el.scrollLeft / el.clientWidth)
}
// Like a TikTok photo post: the card on screen slides between its photos by itself (front, back, front...) until
// the person touches it, reads the full caption, or has reduce-motion on.
const AUTO_SLIDE_MS = 3500
let autoTimer: ReturnType<typeof setInterval> | null = null
const touched = ref(false)
function stopAutoSlide() {
  touched.value = true
  clearAutoSlide()
}
function clearAutoSlide() {
  if (autoTimer) { clearInterval(autoTimer); autoTimer = null }
}
function startAutoSlide() {
  clearAutoSlide()
  if (!props.active || !hasBack.value || touched.value || expanded.value) return
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
  autoTimer = setInterval(() => {
    const el = slidesEl.value
    if (!el || !el.clientWidth) return
    const next = slide.value === 0 ? 1 : 0
    el.scrollTo({ left: next * el.clientWidth, behavior: 'smooth' })
  }, AUTO_SLIDE_MS)
}
watch(() => [props.active, hasBack.value, expanded.value, touched.value], startAutoSlide, { immediate: true })

// On the back photo of a Syubhah or Haram product, mark the words that caused it (read on the device, nothing uploaded).
const backHl = ref<BackPhotoHighlights | null>(null)
let backHlAsked = false
watch(() => [props.active, slide.value, hasBack.value] as const, ([active, s, back]) => {
  if (!active || s !== 1 || !back || backHlAsked) return
  backHlAsked = true
  void backPhotoHighlights(props.post.photoBackUrl!, props.post.status).then((r) => { if (r) backHl.value = r })
})
onBeforeUnmount(clearAutoSlide)
watch(() => props.post.photoBackUrl, () => { backFailed.value = false })
watch(() => props.storeLogo, () => { storeLogoFailed.value = false })
const emit = defineEmits<{
  (e: 'open', post: DiscoverPost): void
  (e: 'save', post: DiscoverPost): void
  (e: 'share', post: DiscoverPost): void
  (e: 'more', post: DiscoverPost): void
  (e: 'store', name: string): void
  (e: 'contributor', post: DiscoverPost): void
  (e: 'status', status: string): void
}>()

const { t, te, locale } = useI18n()
const compact = (n: number) => new Intl.NumberFormat(locale?.value, { notation: 'compact', maximumFractionDigits: 1 }).format(n)
const loves = useLoves()
const savedItems = useSavedItems()

const verdictClass = computed(() => props.post.status.toLowerCase())
const statusClass = computed(() => 'status-' + props.post.status.toLowerCase())
const verdictIcon = computed(() => {
  switch (props.post.status) {
    case 'Halal': return CheckCircle2
    case 'Muslim-friendly': return ShieldCheck
    case 'Syubhah': return AlertCircle
    case 'Haram': return XCircle
    default: return AlertTriangle
  }
})
// Short names as they are ("7-11"), longer ones as initials ("FamilyMart" -> "FM", "PX Mart" -> "PX").
const storeInitials = computed(() => {
  const name = (props.post.storeNames[0] ?? props.post.categoryName ?? '?').trim()
  if (name.length <= 4) return name.toUpperCase()
  const caps = name.match(/\b[\p{L}\p{N}]|\p{Lu}/gu) ?? []
  return (caps.length >= 2 ? caps.slice(0, 2).join('') : name.slice(0, 2)).toUpperCase()
})
const categoryLabel = computed(() => {
  const name = props.post.categoryName
  if (!name) return ''
  return te('search.categoriesList.' + name) ? t('search.categoriesList.' + name) : name
})
const ago = computed(() => dayjs.utc(props.post.createdAt).fromNow())
const saved = computed(() => savedItems.isSaved(props.post.id))

// First-love hint: shown on the first post until the viewer has loved something.
const hintSeen = ref(typeof localStorage !== 'undefined' && localStorage.getItem(HINT_KEY) === '1')
const hintVisible = computed(() => !!props.showHint && !hintSeen.value)
watch(() => loves.stateOf(props.post.id).loved, (loved) => {
  if (loved) { hintSeen.value = true; try { localStorage.setItem(HINT_KEY, '1') } catch { /* private mode */ } }
})

// One tap opens (after a short wait to see if a second tap follows); two taps love.
let tapTimer: ReturnType<typeof setTimeout> | null = null
const burst = ref(false)
let burstTimer: ReturnType<typeof setTimeout> | null = null

function onPhotoTap() {
  if (expanded.value) { expanded.value = false; return }
  if (tapTimer) {
    clearTimeout(tapTimer); tapTimer = null
    loves.toggle(props.post.id, 'feed', { forceLove: true })
    burst.value = true
    if (burstTimer) clearTimeout(burstTimer)
    burstTimer = setTimeout(() => { burst.value = false }, 800)
    return
  }
  tapTimer = setTimeout(() => { tapTimer = null; emit('open', props.post) }, DOUBLE_TAP_MS)
}

onBeforeUnmount(() => { if (tapTimer) clearTimeout(tapTimer); if (burstTimer) clearTimeout(burstTimer) })
</script>

<style scoped>
.post-card { position: relative; width: 100%; height: 100%; border-radius: 22px; overflow: hidden; background: #111; color: #fff; }
.post-photo { position: absolute; inset: 0; display: block; width: 100%; height: 100%; padding: 0; border: 0; background: #111; cursor: pointer; overflow: hidden; }
.bg-blur { position: absolute; inset: -12%; width: 124%; height: 124%; object-fit: cover; filter: blur(32px) brightness(0.62) saturate(1.2); pointer-events: none; }
.slides { position: absolute; inset: 0; display: flex; overflow-x: auto; scroll-snap-type: x mandatory; overscroll-behavior-x: contain; scrollbar-width: none; }
.slides::-webkit-scrollbar { display: none; }
.slide { flex: 0 0 100%; height: 100%; scroll-snap-align: start; scroll-snap-stop: always; overflow: hidden; }
.slide img { width: 100%; height: 100%; object-fit: contain; padding: 0; display: block; }
/* A slow push-in while the card is on screen, so a still photo feels like a clip. Whole photo stays visible. */
.post-card.playing .slide img { animation: drift 9s ease-in-out infinite alternate; transform-origin: 50% 55%; will-change: transform; }
@keyframes drift { from { transform: scale(1) translate3d(0, 0, 0); } to { transform: scale(1.06) translate3d(-1.2%, -1%, 0); } }
@media (prefers-reduced-motion: reduce) { .post-card.playing .slide img { animation: none; } }
/* The marked words sit on the photo itself, so it must not drift under them. */
.post-card.playing .slide.has-hl img { animation: none; }
.dots { position: absolute; bottom: 8px; left: 0; right: 0; display: flex; justify-content: center; gap: 6px; pointer-events: none; z-index: 2; }
.dot { width: 7px; height: 7px; border-radius: 50%; background: rgba(255, 255, 255, 0.45); }
.dot.on { background: #fff; }
.scrim-top { position: absolute; inset: 0 0 auto 0; height: 130px; background: linear-gradient(to bottom, rgba(0, 0, 0, 0.58), transparent); pointer-events: none; }
.scrim-bottom { position: absolute; inset: auto 0 0 0; height: 220px; background: linear-gradient(to top, rgba(0, 0, 0, 0.82), rgba(0, 0, 0, 0.35) 55%, transparent); pointer-events: none; }

.store-avatar { width: 32px; height: 32px; border-radius: 50%; background: rgba(255, 255, 255, 0.92); backdrop-filter: blur(8px); border: 1px solid rgba(255, 255, 255, 0.45); color: #111; display: flex; align-items: center; justify-content: center; font-size: 10px; font-weight: 800; flex-shrink: 0; overflow: hidden; }
.store-avatar.tappable { padding: 0; cursor: pointer; font-family: inherit; }
.store-avatar-img { width: 100%; height: 100%; object-fit: cover; display: block; }
.head-text { display: flex; flex-direction: column; min-width: 0; text-shadow: 0 1px 4px rgba(0, 0, 0, 0.6); }
.head-store { font-size: 13px; font-weight: 700; color: #fff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.head-meta { font-size: 11.5px; color: rgba(255, 255, 255, 0.85); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

.post-bottom { position: absolute; left: 14px; right: 6px; bottom: 26px; display: flex; align-items: flex-end; justify-content: space-between; gap: 8px; z-index: 2; pointer-events: none; }
.post-info { min-width: 0; flex: 1; display: flex; flex-direction: column; align-items: flex-start; gap: 8px; }

.post-head { position: absolute; top: 12px; left: 12px; right: 96px; z-index: 2; pointer-events: none; }
.byline { display: flex; align-items: center; gap: 12px; pointer-events: auto; max-width: 100%; }
.byline .store-avatar { width: 42px; height: 42px; font-size: 12px; }
.byline-text { display: flex; flex-direction: column; align-items: flex-start; gap: 3px; min-width: 0; text-shadow: 0 1px 4px rgba(0, 0, 0, 0.7); }
.by-store, .by-user { padding: 0; border: 0; background: none; font: inherit; color: #fff; text-align: left; cursor: pointer; max-width: 100%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.by-store { font-size: 15px; font-weight: 800; line-height: 1.2; }
.by-store.plain { cursor: default; }
.by-user { font-size: 13px; font-weight: 600; line-height: 1.2; color: rgba(255, 255, 255, 0.95); }
.by-meta { font-size: 11.5px; line-height: 1.2; color: rgba(255, 255, 255, 0.8); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }
.verdict-pill { pointer-events: auto; border: 0; cursor: pointer; font-family: inherit; display: inline-flex; align-items: center; gap: 7px; padding: 9px 16px; border-radius: 999px; font-size: 16px; font-weight: 700; color: #fff; box-shadow: 0 2px 8px rgba(0, 0, 0, 0.28); }
.verdict-pill.halal { background: var(--ion-color-success); }
.verdict-pill.muslim-friendly { background: var(--ion-color-primary); }
.verdict-pill.syubhah { background: var(--ion-color-warning); color: var(--ion-color-warning-contrast, #000); }
.verdict-pill.haram { background: var(--ion-color-danger); }
.tier-badge { position: absolute; right: 12px; top: 56px; padding: 4px 9px; border-radius: 999px; font-size: 11px; font-weight: 800; color: #fff; z-index: 2; }
.tier-badge.gold { background: linear-gradient(135deg, #facc15, #ca8a04); color: #000; }
.tier-badge.silver { background: linear-gradient(135deg, #cbd5e1, #64748b); }
.tier-badge.bronze { background: linear-gradient(135deg, #d97706, #78350f); }
.post-hint { position: absolute; top: 80px; left: 50%; transform: translateX(-50%); background: rgba(20, 20, 20, 0.72); color: #fff; font-size: 12px; font-weight: 600; padding: 6px 12px; border-radius: 999px; white-space: nowrap; z-index: 2; }

.burst { position: absolute; left: 50%; top: 50%; width: 120px; height: 120px; margin: -60px 0 0 -60px; fill: var(--ion-color-carrot); stroke: #fff; stroke-width: 1; filter: drop-shadow(0 4px 12px rgba(0, 0, 0, 0.18)); pointer-events: none; animation: burst 800ms ease-out forwards; }
.burst-ring { position: absolute; left: 50%; top: 50%; width: 140px; height: 140px; margin: -70px 0 0 -70px; border-radius: 50%; border: 4px solid var(--ion-color-carrot); box-sizing: border-box; pointer-events: none; animation: ring 600ms ease-out forwards; }
@keyframes ring { 0% { transform: scale(0.4); opacity: 0.9; } 100% { transform: scale(1.4); opacity: 0; } }
@keyframes burst { 0% { transform: scale(0); opacity: 0; } 20% { transform: scale(1.2); opacity: 1; } 35% { transform: scale(0.95); } 50% { transform: scale(1); } 80% { opacity: 1; } 100% { transform: scale(1); opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .burst, .burst-ring { animation: none; opacity: 0; } }

.post-rail { display: flex; flex-direction: column; align-items: center; gap: 12px; pointer-events: auto; flex-shrink: 0; width: 48px; }
.post-rail :deep(.love-btn) { color: #fff; filter: drop-shadow(0 1px 4px rgba(0, 0, 0, 0.55)); }
.post-rail :deep(.love-btn.loved) { color: var(--ion-color-carrot); }
.rail-btn { min-height: 44px; width: 48px; padding: 0; border: 0; background: none; color: #fff; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; font-size: 30px; cursor: pointer; filter: drop-shadow(0 1px 4px rgba(0, 0, 0, 0.55)); }
.rail-count { font-size: 12px; font-weight: 700; line-height: 1; }
.scrim-full { position: absolute; inset: 0; background: rgba(0, 0, 0, 0.62); pointer-events: none; }
.desc-wrap { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; max-width: 100%; }
.post-card.expanded .post-info { max-height: 62%; }
.post-card.expanded .desc-wrap { overflow-y: auto; pointer-events: auto; max-height: 40dvh; }
.more-btn { padding: 0; border: 0; background: none; color: rgba(255, 255, 255, 0.78); font: inherit; font-size: 13px; font-weight: 700; cursor: pointer; pointer-events: auto; text-shadow: 0 1px 4px rgba(0, 0, 0, 0.7); }
.post-desc { margin: 0; padding: 0; font-size: 13px; line-height: 1.35; color: rgba(255, 255, 255, 0.92); text-shadow: 0 1px 4px rgba(0, 0, 0, 0.7); cursor: pointer; pointer-events: auto; }
.post-desc.clamped { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.post-name { margin: 0; padding: 0; font-size: 17px; line-height: 1.25; font-weight: 800; color: #fff; text-shadow: 0 1px 6px rgba(0, 0, 0, 0.65); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; cursor: pointer; pointer-events: auto; }
</style>
