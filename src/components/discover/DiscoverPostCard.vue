<template>
  <article class="post-card" :class="statusClass">
    <header class="post-head">
      <div class="store-avatar" aria-hidden="true">{{ storeInitials }}</div>
      <div class="head-text">
        <span class="head-store">{{ post.storeNames[0] ? t('discover.post.at', { store: post.storeNames[0] }) : categoryLabel }}</span>
        <span class="head-meta">
          <template v-if="post.storeNames[0] && categoryLabel">{{ categoryLabel }} · </template>{{ ago }}
          <template v-if="post.contributorName"> · {{ t('discover.post.addedBy', { name: post.contributorName }) }}</template>
        </span>
      </div>
    </header>

    <button type="button" class="post-photo" :aria-label="post.name" @click="onPhotoTap">
      <img
        :src="getOptimizedImageUrl(post.photoFrontUrl, 500, 500, 'contain')"
        :alt="post.name"
        loading="lazy"
        decoding="async"
        @error="onProductImageError"
      />
      <span v-if="post.partnerTier" class="tier-badge" :class="post.partnerTier.toLowerCase()">{{ post.partnerTier.toUpperCase() }}</span>
      <span class="verdict-pill" :class="verdictClass">
        <component :is="verdictIcon" :size="14" aria-hidden="true" />
        <span>{{ t('search.status.' + post.status) }}</span>
      </span>
      <span v-if="hintVisible" class="post-hint">{{ t('discover.post.doubleTapHint') }}</span>
      <template v-if="burst">
        <span class="burst-ring" aria-hidden="true"></span>
        <svg class="burst" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7-4.5-9-9a4.5 4.5 0 0 1 9-2 4.5 4.5 0 0 1 9 2c-2 4.5-9 9-9 9z" /></svg>
      </template>
    </button>

    <div class="post-actions">
      <love-button :product-id="post.id" source="feed" />
      <button type="button" class="act act-save" :aria-label="t('search.details.save')" @click.stop="emit('save', post)">
        <ion-icon :icon="saved ? bookmark : bookmarkOutline" aria-hidden="true" />
      </button>
      <button type="button" class="act act-share" :aria-label="t('search.details.share')" @click.stop="emit('share', post)">
        <ion-icon :icon="shareOutline" aria-hidden="true" />
      </button>
      <span class="spacer"></span>
      <button type="button" class="act-why" @click.stop="emit('why', post)">{{ t('discover.post.why') }}</button>
    </div>

    <h3 class="post-name" @click="emit('open', post)">{{ post.name }}</h3>
  </article>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { IonIcon } from '@ionic/vue'
import { bookmark, bookmarkOutline, shareOutline } from 'ionicons/icons'
import { CheckCircle2, ShieldCheck, AlertCircle, XCircle, AlertTriangle } from 'lucide-vue-next'
import { useI18n } from 'vue-i18n'
import dayjs from 'dayjs'
import utc from 'dayjs/plugin/utc'
import relativeTime from 'dayjs/plugin/relativeTime'
import LoveButton from '@/components/discover/LoveButton.vue'
import { useLoves } from '@/composables/useLoves'
import { useSavedItems } from '@/composables/useSavedItems'
import { getOptimizedImageUrl, onProductImageError } from '@/utils/imageHelpers'
import type { DiscoverPost } from '@/types/Discover'

dayjs.extend(utc)
dayjs.extend(relativeTime)

const HINT_KEY = 'discover_double_tap_hint_seen'
const DOUBLE_TAP_MS = 300

const props = defineProps<{ post: DiscoverPost; showHint?: boolean }>()
const emit = defineEmits<{
  (e: 'open', post: DiscoverPost): void
  (e: 'save', post: DiscoverPost): void
  (e: 'share', post: DiscoverPost): void
  (e: 'why', post: DiscoverPost): void
}>()

const { t, te } = useI18n()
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
.post-card { background: var(--ion-card-background, #fff); border: 1px solid rgba(0, 0, 0, 0.07); border-radius: 22px; overflow: hidden; margin-bottom: 14px; }
.post-head { display: flex; align-items: center; gap: 10px; padding: 12px 14px; }
.store-avatar { width: 32px; height: 32px; border-radius: 50%; background: var(--ion-background-color); border: 1px solid rgba(0, 0, 0, 0.08); display: flex; align-items: center; justify-content: center; font-size: 10px; font-weight: 800; flex-shrink: 0; }
.head-text { display: flex; flex-direction: column; min-width: 0; }
.head-store { font-size: 13px; font-weight: 700; }
.head-meta { font-size: 12px; color: var(--ion-color-medium); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

.post-photo { position: relative; display: block; width: 100%; height: 340px; padding: 0; border: 0; background: var(--post-tint, #ede6dc); cursor: pointer; overflow: hidden; }
.post-photo img { width: 100%; height: 100%; object-fit: contain; padding: 28px 40px 52px; box-sizing: border-box; display: block; filter: drop-shadow(0 6px 14px rgba(0, 0, 0, 0.12)); }
.status-halal .post-photo { --post-tint: #edf3ea; }
.status-muslim-friendly .post-photo { --post-tint: #e6e3ee; }
.status-syubhah .post-photo { --post-tint: #f3eee0; }
.status-haram .post-photo { --post-tint: #f1e6e0; }
.ion-palette-dark .post-photo { --post-tint: #1f1f22; }
.verdict-pill { position: absolute; left: 12px; bottom: 12px; display: flex; align-items: center; gap: 5px; padding: 5px 10px; border-radius: 999px; font-size: 12px; font-weight: 700; color: #fff; box-shadow: 0 2px 8px rgba(0, 0, 0, 0.2); }
.verdict-pill.halal { background: var(--ion-color-success); }
.verdict-pill.muslim-friendly { background: var(--ion-color-primary); }
.verdict-pill.syubhah { background: var(--ion-color-warning); color: var(--ion-color-warning-contrast, #000); }
.verdict-pill.haram { background: var(--ion-color-danger); }
.tier-badge { position: absolute; left: 12px; top: 12px; padding: 4px 9px; border-radius: 999px; font-size: 11px; font-weight: 800; color: #fff; }
.tier-badge.gold { background: linear-gradient(135deg, #facc15, #ca8a04); color: #000; }
.tier-badge.silver { background: linear-gradient(135deg, #cbd5e1, #64748b); }
.tier-badge.bronze { background: linear-gradient(135deg, #d97706, #78350f); }
.post-hint { position: absolute; top: 12px; left: 50%; transform: translateX(-50%); background: rgba(20, 20, 20, 0.72); color: #fff; font-size: 12px; font-weight: 600; padding: 6px 12px; border-radius: 999px; white-space: nowrap; }

.burst { position: absolute; left: 50%; top: 50%; width: 120px; height: 120px; margin: -60px 0 0 -60px; fill: var(--ion-color-carrot); stroke: #fff; stroke-width: 1; filter: drop-shadow(0 4px 12px rgba(0, 0, 0, 0.18)); pointer-events: none; animation: burst 800ms ease-out forwards; }
.burst-ring { position: absolute; left: 50%; top: 50%; width: 140px; height: 140px; margin: -70px 0 0 -70px; border-radius: 50%; border: 4px solid var(--ion-color-carrot); box-sizing: border-box; pointer-events: none; animation: ring 600ms ease-out forwards; }
@keyframes ring { 0% { transform: scale(0.4); opacity: 0.9; } 100% { transform: scale(1.4); opacity: 0; } }
@keyframes burst { 0% { transform: scale(0); opacity: 0; } 20% { transform: scale(1.2); opacity: 1; } 35% { transform: scale(0.95); } 50% { transform: scale(1); } 80% { opacity: 1; } 100% { transform: scale(1); opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .burst, .burst-ring { animation: none; opacity: 0; } }

.post-actions { display: flex; align-items: center; gap: 2px; padding: 6px 8px 0; }
.act { width: 44px; height: 44px; border: 0; background: none; color: var(--ion-text-color); display: flex; align-items: center; justify-content: center; font-size: 23px; cursor: pointer; }
.spacer { flex-grow: 1; }
.act-why { height: 32px; padding: 0 12px; margin-right: 6px; border-radius: 999px; border: 1px solid rgba(0, 0, 0, 0.1); background: transparent; color: inherit; font: inherit; font-size: 13px; font-weight: 600; cursor: pointer; }
.post-name { margin: 0; padding: 2px 16px 16px; font-size: 16px; font-weight: 700; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; cursor: pointer; }
</style>
