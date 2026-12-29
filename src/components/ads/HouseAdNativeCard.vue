<template>
  <!-- Every third sponsor spot of a list (the 2nd, 5th, ...) is our own Pro invitation. -->
  <pro-invite-card
      v-if="proTurn"
      :variant="mode === 'reel' ? 'reel' : mode === 'grid' || mode === 'store' ? 'tile' : 'row'"
      :class="{ 'pro-invite-span': mode === 'grid' }"
      :source="'pro_card_' + mode"
  />

  <!-- REEL MODE — a full-height card in the Discover feed, laid out like a product reel:
       photo, a "Sponsored" byline at the top, headline and caption at the bottom. -->
  <article
      v-if="item && mode === 'reel'"
      :class="['ad-reel', 'tier-' + item.tier]"
      role="button"
      tabindex="0"
      @click="onOpen"
      @keydown.enter="onOpen"
  >
    <img
        class="ad-reel-photo"
        :class="{ 'is-logo': item.kind === 'partner' }"
        loading="lazy"
        decoding="async"
        :src="item.image || '/placeholders/image.svg'"
        :alt="item.title"
    />
    <div class="ad-reel-scrim-top" aria-hidden="true"></div>
    <div class="ad-reel-scrim-bottom" aria-hidden="true"></div>

    <header class="ad-reel-head">
      <div class="ad-reel-avatar" aria-hidden="true"><ion-icon :icon="kindIcon" /></div>
      <div class="ad-reel-head-text">
        <span class="ad-reel-name">{{ item.title }}</span>
        <span class="ad-reel-by">
          <span class="ad-reel-sponsored">{{ $t('home.sponsored') }}</span>
          <button type="button" class="house-ad-native-remove on-photo" @click.stop="onRemoveAds">{{ $t('home.removeAds') }}</button>
        </span>
      </div>
    </header>

    <div class="ad-reel-rail">
      <rail-profile-button />
      <button type="button" class="ad-rail-btn" :class="{ loved }" :aria-pressed="loved" :aria-label="$t(loved ? 'discover.love.remove' : 'discover.love.add')" @click.stop="onLove">
        <ion-icon :icon="loved ? heart : heartOutline" aria-hidden="true" />
        <span v-if="loveCount >= 1" class="ad-rail-count">{{ loveCount }}</span>
      </button>
      <button type="button" class="ad-rail-btn" :aria-label="$t('search.details.share')" @click.stop="onShare">
        <ion-icon :icon="shareOutline" aria-hidden="true" />
      </button>
    </div>

    <div class="ad-reel-bottom">
      <div :class="['ad-reel-tier', item.tier]">
        <ion-icon :icon="checkmarkCircle" v-if="item.tier === 'gold'" />
        <span>{{ item.tier.toUpperCase() }}</span>
      </div>
      <h3 class="ad-reel-title">{{ item.title }}</h3>
      <p class="ad-reel-meta">{{ providerLabel }}</p>
      <p v-if="item.subtitle" class="ad-reel-caption">{{ item.subtitle }}</p>
      <button type="button" class="ad-reel-cta" @click.stop="onOpen">{{ $t('home.learnMore') }}</button>
    </div>
  </article>

  <!-- LIST MODE — mirrors SearchView's .modern-product-card layout so it
       sits in the feed as a native-looking row, not a banner. -->
  <div
      v-if="item && mode === 'list'"
      :class="['modern-product-card', 'tier-card-' + item.tier]"
      @click="onOpen"
  >
    <div class="card-inner">
      <div class="card-image-section" :class="{ 'is-logo': item.kind === 'partner' }">
        <img
            loading="lazy"
            decoding="async"
            :src="item.image || '/placeholders/image.svg'"
            :alt="item.title"
        />
      </div>

      <div class="card-info-section">
        <div class="info-top">
          <div class="tier-header">
            <div :class="['tier-badge', item.tier]">
              <ion-icon :icon="checkmarkCircle" v-if="item.tier === 'gold'" />
              <span>{{ item.tier.toUpperCase() }}</span>
            </div>
            <span class="house-ad-native-sponsored">
              <ion-icon :icon="starOutline" />
              {{ $t('home.sponsored') }}
            </span>
            <button type="button" class="house-ad-native-remove" @click.stop="onRemoveAds">{{ $t('home.removeAds') }}</button>
          </div>
          <h3 class="name">{{ item.title }}</h3>
          <div class="metas metas-indent">
            <span class="meta house-ad-native-provider">
              <ion-icon :icon="kindIcon" class="lucide-meta-icon" />
              <span>{{ providerLabel }}</span>
            </span>
          </div>
          <p v-if="item.subtitle" class="house-ad-native-subtitle">{{ item.subtitle }}</p>
        </div>
      </div>
    </div>
    <div v-if="item.tier === 'gold' || item.tier === 'silver'" class="premium-flare"></div>
    <div class="house-ad-progress-track">
      <div :class="['house-ad-progress-bar', item.tier]" :style="{ width: progressPercent + '%' }" />
    </div>
  </div>

  <!-- GRID MODE — mirrors SearchView's .grid-product-card layout. -->
  <div
      v-else-if="item && mode === 'grid'"
      :class="['grid-product-card', 'tier-card-' + item.tier, item.tier === 'gold' ? 'grid-col-span-2' : '']"
      @click="onOpen"
  >
    <div class="grid-card-image" :class="{ 'is-logo': item.kind === 'partner' }">
      <img
          loading="lazy"
          decoding="async"
          :src="item.image || '/placeholders/image.svg'"
          :alt="item.title"
      />
      <div :class="['grid-tier-badge', item.tier]">
        <ion-icon :icon="checkmarkCircle" v-if="item.tier === 'gold'" />
        <span>{{ item.tier.toUpperCase() }}</span>
      </div>
      <div class="house-ad-native-grid-sponsored">
        <ion-icon :icon="starOutline" />
        <span>{{ $t('home.sponsored') }}</span>
      </div>
      <div class="house-ad-native-grid-title">{{ item.title }}</div>
      <button type="button" class="house-ad-native-remove on-photo at-corner" @click.stop="onRemoveAds">{{ $t('home.removeAds') }}</button>
    </div>
    <div v-if="item.tier === 'gold' || item.tier === 'silver'" class="premium-flare"></div>
    <div class="house-ad-progress-track">
      <div :class="['house-ad-progress-bar', item.tier]" :style="{ width: progressPercent + '%' }" />
    </div>
  </div>

  <!-- LOCATION MODE — mirrors ExploreView's list-mode .modern-location-card
       layout (that file's CSS is unscoped/global, so no duplication needed
       here, same as Search's list/grid modes). -->
  <div
      v-else-if="item && mode === 'location'"
      :class="['modern-location-card', 'list-mode-card', 'tier-' + item.tier]"
      @click="onOpen"
  >
    <div class="card-inner">
      <div class="card-image-section" :class="{ 'is-logo': item.kind === 'partner' }">
        <img
            loading="lazy"
            :src="item.image || '/placeholders/image.svg'"
            :alt="item.title"
        />
        <div class="floating-tier-badge">
          <div :class="['tier-pill', item.tier]">
            <ion-icon :icon="checkmarkCircle" v-if="item.tier === 'gold'" />
            <span>{{ item.tier.toUpperCase() }}</span>
          </div>
        </div>
        <div class="house-ad-native-sponsored house-ad-native-sponsored--overlay house-ad-native-sponsored--bottom">
          <ion-icon :icon="starOutline" />
          {{ $t('home.sponsored') }}
        </div>
      </div>
      <div class="card-info-section">
        <div class="info-top">
          <h5 class="title-text">{{ item.title }}</h5>
          <div class="metas">
            <span class="meta house-ad-native-provider">
              <ion-icon :icon="kindIcon" class="lucide-meta-icon" />
              <span>{{ providerLabel }}</span>
            </span>
          </div>
          <p v-if="item.subtitle" class="house-ad-native-subtitle">{{ item.subtitle }}</p>
          <button type="button" class="house-ad-native-remove" @click.stop="onRemoveAds">{{ $t('home.removeAds') }}</button>
        </div>
      </div>
      <div v-if="item.tier === 'gold' || item.tier === 'silver'" class="premium-flare"></div>
      <div class="house-ad-progress-track">
        <div :class="['house-ad-progress-bar', item.tier]" :style="{ width: progressPercent + '%' }" />
      </div>
    </div>
  </div>

  <!-- TRIP MODE — mirrors TripListView's .trip-card-v2 layout. -->
  <div
      v-else-if="item && mode === 'trip'"
      :class="['trip-card-v2', 'tier-card-' + item.tier, { 'is-compact': compact }]"
      @click="onOpen"
  >
    <div :class="['trip-cover-wrap', { 'trip-cover-wrap--logo': item.kind === 'partner' }]">
      <img
          loading="lazy"
          :src="item.image || '/placeholders/image.svg'"
          :alt="item.title"
          class="trip-cover"
      />
      <div :class="['trip-tier-badge', item.tier]">
        <ion-icon :icon="checkmarkCircle" v-if="item.tier === 'gold'" />
        <span>{{ item.tier.toUpperCase() }}</span>
      </div>
      <div class="house-ad-native-sponsored house-ad-native-sponsored--overlay">
        <ion-icon :icon="starOutline" />
        {{ $t('home.sponsored') }}
      </div>
      <div class="trip-cover-gradient" />
    </div>

    <div class="trip-card-body">
      <div v-if="compact" class="tier-header">
        <span :class="['house-ad-native-store-badge', 'is-inline', item.tier]">{{ item.tier.toUpperCase() }}</span>
        <span class="house-ad-native-sponsored">
          <ion-icon :icon="starOutline" />
          {{ $t('home.sponsored') }}
        </span>
      </div>
      <h3 class="trip-card-title">{{ item.title }}</h3>
      <div class="trip-card-provider-row">
        <span class="trip-card-provider house-ad-native-provider">
          <ion-icon :icon="kindIcon" class="lucide-meta-icon" />
          <span>{{ providerLabel }}</span>
        </span>
        <button type="button" class="house-ad-native-remove" @click.stop="onRemoveAds">{{ $t('home.removeAds') }}</button>
      </div>
    </div>

    <div v-if="item.tier === 'gold' || item.tier === 'silver'" class="premium-flare"></div>
    <div class="house-ad-progress-track">
      <div :class="['house-ad-progress-bar', item.tier]" :style="{ width: progressPercent + '%' }" />
    </div>
  </div>

  <!-- STORE MODE — mirrors StoreView's .store-product-card layout. -->
  <div
      v-else-if="item && mode === 'store'"
      :class="['store-product-card', 'tier-card-' + item.tier]"
      @click="onOpen"
  >
    <div class="product-image-wrapper">
      <img
          loading="lazy"
          :src="item.image || '/placeholders/image.svg'"
          :alt="item.title"
          class="product-image"
      />
      <div :class="['house-ad-native-store-badge', item.tier]">
        <ion-icon :icon="checkmarkCircle" v-if="item.tier === 'gold'" />
        <span>{{ item.tier.toUpperCase() }}</span>
      </div>
      <div class="house-ad-native-sponsored house-ad-native-sponsored--store">
        <ion-icon :icon="starOutline" />
        {{ $t('home.sponsored') }}
      </div>
    </div>
    <div class="product-info">
      <div class="product-category">{{ kindLabel }}</div>
      <h3 class="product-name">{{ item.title }}</h3>
      <div class="product-store-info house-ad-native-provider">
        <ion-icon :icon="kindIcon" class="store-icon" />
        <span class="store-name-text">{{ providerLabel }}</span>
      </div>
      <button type="button" class="house-ad-native-remove" @click.stop="onRemoveAds">{{ $t('home.removeAds') }}</button>
    </div>
    <div class="house-ad-progress-track">
      <div :class="['house-ad-progress-bar', item.tier]" :style="{ width: progressPercent + '%' }" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { IonIcon } from '@ionic/vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { Browser } from '@capacitor/browser'
import { Share } from '@capacitor/share'
import { checkmarkCircle, starOutline, storefront, pricetag, locationSharp, airplane, heart, heartOutline, shareOutline } from 'ionicons/icons'
import { fetchAdLove, setAdLove } from '@/services/DiscoverService'
import RailProfileButton from '@/components/discover/RailProfileButton.vue'
import ProInviteCard from '@/components/ads/ProInviteCard.vue'
import { openRemoveAds } from '@/utils/removeAds'
import { isAdFree } from '@/composables/useSubscriptionStatus'
import {
  useHouseAds,
  getHouseAdAtOffset,
  startHouseAdRotationTimer,
  shouldLogHouseAdImpression,
  turnDurationForTier,
  type HouseAdKind,
  type HouseAdTier,
} from '@/composables/useHouseAds'
import { ActivityLogService } from '@/services/ActivityLogService'
import { supabase } from '@/plugins/supabaseClient'

const props = defineProps<{
  mode: 'list' | 'grid' | 'trip' | 'store' | 'location' | 'reel'
  // Which slot occurrence this is (0, 1, 2, ...) — each recurring slot in
  // the feed shows a different item from the rotation, not the same one
  // repeated, by offsetting from the shared rotation index.
  slot: number
  // Overrides the mode's default excluded kind (see EXCLUDE_KIND_BY_MODE
  // below) — for reusing a mode's visual LAYOUT somewhere its usual
  // exclusion rule doesn't apply, e.g. the tall "trip" card style used as
  // a standalone placement on PlaceDetailsView, which should exclude
  // 'location' (that page IS a location) rather than 'trip'.
  excludeKind?: HouseAdKind
  // Restricts the rotation to only these categories, e.g. Place Details
  // wants partner/trip sponsors only, never another location or product.
  onlyKinds?: HouseAdKind[]
  // Restricts the rotation to only these tiers, e.g. Place Details wants
  // gold-tier sponsors only, never silver/bronze.
  onlyTiers?: HouseAdTier[]
  // Trip mode only: a short side-by-side card (square photo, text beside it) for pages where the tall
  // cover card takes too much room, e.g. a store product page.
  compact?: boolean
  // Set by scrolling feeds: some of their sponsor spots then show our own Pro invitation.
  proTurns?: boolean
}>()

const router = useRouter()
const { t } = useI18n()
const { rotationIndex, poolLoaded, loadHouseAdPool, turnStartedAt } = useHouseAds()

// Never rotate in the kind that matches what this feed is already about —
// e.g. Search's own gold products are already featured first at the top of
// that list, so a "sponsored product" card here would just be a duplicate.
const EXCLUDE_KIND_BY_MODE: Record<typeof props.mode, HouseAdKind | undefined> = {
  list: 'product',
  grid: 'product',
  trip: 'trip',
  store: 'product',
  location: 'location',
  reel: 'product',
}

const proTurn = computed(() => !!props.proTurns && !isAdFree.value && props.slot % 3 === 1)

function onRemoveAds() {
  void openRemoveAds('remove_ads_' + props.mode, t('profile.pro.nativeOnly'))
}

const item = computed(() => {
  if (proTurn.value) return null // no sponsor, and so no impression, on Pro's turn
  void rotationIndex.value
  void poolLoaded.value
  const exclude = props.excludeKind ?? EXCLUDE_KIND_BY_MODE[props.mode]
  return getHouseAdAtOffset(props.slot, {
    excludeKind: exclude,
    onlyKinds: props.onlyKinds,
    onlyTiers: props.onlyTiers,
  })
})

// Ticks every 500ms so progressPercent stays live — same approach as
// HouseAdCard.vue's banner (see that file for why this is a plain JS
// interval rather than a CSS animation: Ionic's <ion-tabs> keeps other
// tabs' pages alive with display:none, which interrupts CSS animations
// but not a running JS timer on a mounted-but-hidden component).
const nowTick = ref(Date.now())
let tickInterval: ReturnType<typeof setInterval> | null = null

const progressPercent = computed(() => {
  const ad = item.value
  if (!ad) return 0
  const total = turnDurationForTier(ad.tier)
  const elapsed = nowTick.value - turnStartedAt.value
  return Math.min(100, Math.max(0, (elapsed / total) * 100))
})

onMounted(() => {
  // Unlike HouseAdCard.vue (the banner fallback), nothing else on this
  // page necessarily triggers the pool fetch or rotation timer, since a
  // view using only native in-feed placements never mounts the banner
  // component at all. startHouseAdRotationTimer() is a no-op if some other
  // already-mounted card started it first.
  loadHouseAdPool()
  startHouseAdRotationTimer()
  tickInterval = setInterval(() => { nowTick.value = Date.now() }, 500)
  document.addEventListener('visibilitychange', onVisibilityChange)
})

onUnmounted(() => {
  if (tickInterval) clearInterval(tickInterval)
  document.removeEventListener('visibilitychange', onVisibilityChange)
})

const KIND_ICONS = {
  partner: storefront,
  product: pricetag,
  location: locationSharp,
  trip: airplane,
} as const

const kindIcon = computed(() => item.value ? KIND_ICONS[item.value.kind] : storefront)
const kindLabel = computed(() => item.value ? t('home.houseAdKind.' + item.value.kind) : '')

const PROVIDER_KEY_BY_KIND = {
  product: 'soldBy',
  location: 'certifiedBy',
  trip: 'providedBy',
} as const

const providerLabel = computed(() => {
  const ad = item.value
  if (!ad) return ''
  if (ad.kind === 'partner') return t('home.houseAdKind.partner')
  if (!ad.providerName) return t('home.houseAdKind.' + ad.kind)
  // Only a halal body certifies; any other partner is just affiliated.
  const key = ad.kind === 'location' && ad.providerType !== 'halal_body'
    ? 'affiliatedWith'
    : PROVIDER_KEY_BY_KIND[ad.kind]
  return t('home.houseAdProvider.' + key, { name: ad.providerName })
})

function adLogDetail(ad: NonNullable<typeof item.value>) {
  return {
    ad_kind: ad.kind,
    ad_id: ad.id,
    ad_tier: ad.tier,
    ad_title: ad.title,
    provider_name: ad.providerName ?? null,
    placement: 'native',
    mode: props.mode,
    slot: props.slot,
    route: String(router.currentRoute.value.name ?? router.currentRoute.value.path),
  }
}

async function onOpen() {
  const ad = item.value
  if (!ad) return

  ActivityLogService.log('house_ad_click', adLogDetail(ad))

  if (ad.kind === 'trip' && ad.externalUrl) {
    ActivityLogService.log('trip_click', { trip_id: ad.id, trip_title: ad.title, source: 'house_ad_native' })
    try { await supabase.rpc('increment_trip_view', { p_trip_id: ad.id }) } catch { /* non-critical */ }
    await Browser.open({
      url: ad.externalUrl,
      windowName: '_self',
      toolbarColor: '#e67e22',
      presentationStyle: 'fullscreen',
    })
    return
  }

  router.push(ad.to)
}

/* ---- Reel mode: heart and share, like a product card ---- */
const loved = ref(false)
const loveCount = ref(0)

async function loadLove() {
  loved.value = false
  loveCount.value = 0
  const ad = item.value
  if (!ad || props.mode !== 'reel') return
  const info = await fetchAdLove(ad.kind, String(ad.id))
  if (item.value === ad) { loved.value = info.loved; loveCount.value = info.count }
}
watch(() => (item.value ? item.value.kind + ':' + item.value.id : ''), () => { void loadLove() }, { immediate: true })

async function onLove() {
  const ad = item.value
  if (!ad) return
  const { data: { user } } = await supabase.auth.getUser()
  if (!user || user.is_anonymous === true) { router.push('/login?redirect=/search'); return }
  const next = !loved.value
  const before = { loved: loved.value, count: loveCount.value }
  loved.value = next
  loveCount.value = Math.max(0, loveCount.value + (next ? 1 : -1))
  try {
    loveCount.value = await setAdLove(ad.kind, String(ad.id), next)
  } catch {
    loved.value = before.loved
    loveCount.value = before.count
  }
}

/** The page the ad leads to: a trip's own booking page, otherwise the matching page in the app. */
function adLink(ad: NonNullable<typeof item.value>): string {
  if (ad.kind === 'trip' && ad.externalUrl) return ad.externalUrl
  return 'https://app.halalformosa.com' + router.resolve(ad.to).href
}

async function onShare() {
  const ad = item.value
  if (!ad) return
  ActivityLogService.log('house_ad_share', adLogDetail(ad))
  const url = adLink(ad)
  const text = ad.subtitle ? ad.title + ' — ' + ad.subtitle : ad.title
  try {
    await Share.share({ title: ad.title, text, url, dialogTitle: t('search.details.share') })
  } catch { /* the person closed the share sheet */ }
}

// Logs one impression each time a genuinely different ad rotates into this
// slot — not on every re-render (progressPercent ticks every 500ms but
// doesn't change `item`, so this watcher stays quiet in between turns).
function logImpression() {
  const ad = item.value
  if (ad && shouldLogHouseAdImpression(ad.kind, ad.id, 'native')) {
    ActivityLogService.log('house_ad_impression', adLogDetail(ad))
  }
}

watch(item, logImpression, { immediate: true })

// An impression skipped while the app was backgrounded is logged on return.
function onVisibilityChange() {
  if (document.visibilityState === 'visible') logImpression()
}
</script>

<style scoped>
/* Reel mode: same frame as a Discover product card (rounded, dark, photo shown whole). */
.ad-reel { position: relative; width: 100%; height: 100%; border-radius: 22px; overflow: hidden; background: #111; color: #fff; cursor: pointer; }
.ad-reel-photo { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; display: block; }
.ad-reel-photo.is-logo { padding: 18%; box-sizing: border-box; background: #fff; }
.ad-reel-scrim-top { position: absolute; inset: 0 0 auto 0; height: 130px; background: linear-gradient(to bottom, rgba(0, 0, 0, 0.58), transparent); pointer-events: none; }
.ad-reel-scrim-bottom { position: absolute; inset: auto 0 0 0; height: 260px; background: linear-gradient(to top, rgba(0, 0, 0, 0.85), rgba(0, 0, 0, 0.4) 55%, transparent); pointer-events: none; }
.ad-reel-head { position: absolute; top: 12px; left: 12px; right: 96px; display: flex; align-items: center; gap: 12px; z-index: 2; }
.ad-reel-avatar { width: 42px; height: 42px; border-radius: 50%; background: rgba(255, 255, 255, 0.92); color: #111; display: flex; align-items: center; justify-content: center; font-size: 22px; flex-shrink: 0; }
.ad-reel-head-text { display: flex; flex-direction: column; gap: 3px; min-width: 0; text-shadow: 0 1px 4px rgba(0, 0, 0, 0.7); }
.ad-reel-name { font-size: 15px; font-weight: 800; line-height: 1.2; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ad-reel-sponsored { font-size: 12px; font-weight: 600; line-height: 1.2; color: rgba(255, 255, 255, 0.85); }
.ad-reel-rail { position: absolute; right: 8px; bottom: 150px; display: flex; flex-direction: column; align-items: center; gap: 12px; z-index: 3; }
.ad-rail-btn { min-height: 44px; width: 48px; padding: 0; border: 0; background: none; color: #fff; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; font-size: 32px; cursor: pointer; filter: drop-shadow(0 1px 4px rgba(0, 0, 0, 0.55)); }
.ad-rail-btn.loved { color: var(--ion-color-carrot); }
.ad-rail-count { font-size: 12px; font-weight: 700; line-height: 1; }
.ad-reel-title, .ad-reel-meta, .ad-reel-caption { max-width: calc(100% - 52px); }
.ad-reel-bottom { position: absolute; left: 14px; right: 14px; bottom: 14px; display: flex; flex-direction: column; align-items: flex-start; gap: 8px; z-index: 2; }
.ad-reel-tier { display: inline-flex; align-items: center; gap: 6px; padding: 8px 14px; border-radius: 999px; font-size: 14px; font-weight: 800; color: #fff; background: #64748b; }
.ad-reel-tier.gold { background: linear-gradient(135deg, #facc15, #ca8a04); color: #000; }
.ad-reel-tier.silver { background: linear-gradient(135deg, #cbd5e1, #64748b); }
.ad-reel-tier.bronze { background: linear-gradient(135deg, #d97706, #78350f); }
.ad-reel-title { margin: 0; font-size: 17px; line-height: 1.25; font-weight: 800; text-shadow: 0 1px 6px rgba(0, 0, 0, 0.65); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.ad-reel-meta { margin: 0; font-size: 12.5px; color: rgba(255, 255, 255, 0.8); text-shadow: 0 1px 4px rgba(0, 0, 0, 0.7); }
.ad-reel-caption { margin: 0; font-size: 13px; line-height: 1.35; color: rgba(255, 255, 255, 0.92); text-shadow: 0 1px 4px rgba(0, 0, 0, 0.7); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.ad-reel-cta { align-self: stretch; height: 44px; margin-top: 4px; border: 0; border-radius: 10px; background: var(--ion-color-carrot); color: #000; font: inherit; font-size: 15px; font-weight: 700; cursor: pointer; }

/* Rotation progress bar — shared across every mode. Sits at the very
   bottom edge of whichever root card is active; each root already has
   position:relative + overflow:hidden (own or duplicated CSS above), so
   this anchors correctly without extra wrapper markup. */
.house-ad-progress-track {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 3px;
  background: rgba(0, 0, 0, 0.12);
  z-index: 4;
}
.house-ad-progress-bar {
  height: 100%;
  transition: width 0.5s linear;
}
.house-ad-progress-bar.gold { background: #d4af37; }
.house-ad-progress-bar.silver { background: #aaaaaa; }
.house-ad-progress-bar.bronze { background: #b07438; }

/* Trip/Store mode layout — duplicated (not imported) from
   TripListView.vue/StoreView.vue's own `<style scoped>` blocks. Vue's
   scoped CSS is per-component (it adds a unique data-v-* attribute
   selector), so reusing those class NAMES from here doesn't pick up their
   styling at all — hence the copies below, kept in sync by hand if those
   views' card layouts change. (Search's list/grid modes don't need this:
   SearchView.vue's card styles are in an unscoped <style> block, so those
   really are global and apply here for free.) */
.trip-card-v2 {
  margin: 0;
  background: var(--card-bg);
  border-radius: var(--radius-lg);
  overflow: hidden;
  box-shadow: var(--card-shadow);
  border: 1px solid var(--card-border);
  cursor: pointer;
  position: relative;
}
.trip-cover-wrap {
  position: relative;
  width: 100%;
  height: 190px;
  overflow: hidden;
  background: var(--ion-background-color-step-100, #f0f0f0);
  border-radius: var(--radius-lg) var(--radius-lg) 0 0;
}
.trip-cover {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
/* A sponsored partner's asset is its logo (square/icon-shaped, often with
   transparent padding) — never a wide landscape cover photo like a trip's.
   Force-cropping it to fill this 190px-tall box would cut off the mark or
   leave it looking blank. Contain it instead, letterboxed on the wrap's
   existing neutral background, same idea as the logo treatment in
   HouseAdCard.vue's banner. */
/* Partner sponsors are logos, not photos: show the whole logo on a plain
   white backdrop instead of cropping it to fill the image area (the card/grid
   image rules live in the host views' unscoped styles, hence the extra
   specificity here). */
.card-image-section.is-logo,
.grid-card-image.is-logo {
  background: #fff;
}
.card-image-section.is-logo img,
.grid-card-image.is-logo img {
  object-fit: contain;
  padding: 8px;
  box-sizing: border-box;
  background: #fff;
}

.trip-cover-wrap--logo .trip-cover {
  object-fit: contain;
  padding: 32px;
  box-sizing: border-box;
}
/* The bottom fade exists to keep overlay text legible over a photo — with
   no photo (just a logo on a flat background) it's just noise. */
.trip-cover-wrap--logo .trip-cover-gradient {
  display: none;
}
.trip-cover-gradient {
  position: absolute;
  bottom: 0;
  left: 0;
  right: 0;
  height: 60px;
  background: linear-gradient(to bottom, transparent, rgba(0, 0, 0, 0.35));
}
.trip-tier-badge {
  position: absolute;
  top: 12px;
  left: 12px;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 12px;
  border-radius: 999px;
  font-size: 0.66rem;
  font-weight: 800;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  backdrop-filter: blur(10px);
  border: 1px solid rgba(255, 255, 255, 0.35);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.18);
}
.trip-tier-badge ion-icon { font-size: 12px; }
.trip-tier-badge.gold { background: rgba(234, 179, 8, 0.85); color: #1a0e00; }
.trip-tier-badge.silver { background: rgba(160, 160, 175, 0.85); color: #1a1a2e; }
.trip-tier-badge.bronze { background: rgba(180, 110, 70, 0.85); color: #fff; }
.trip-card-body {
  padding: 16px 18px 18px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.trip-card-title {
  margin: 0;
  font-size: 1.1rem;
  font-weight: 800;
  letter-spacing: -0.01em;
  color: var(--ion-color-dark);
  line-height: 1.3;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.trip-card-provider-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

/* Compact trip card: photo on the left, text on the right. The tier and Sponsored labels move into the
   text column, since they would cover most of a small photo. */
.trip-card-v2.is-compact { display: flex; align-items: stretch; min-height: 112px; }
.trip-card-v2.is-compact .trip-cover-wrap { width: 112px; height: auto; flex-shrink: 0; border-radius: 0; }
.trip-card-v2.is-compact .trip-cover { position: absolute; inset: 0; }
.trip-card-v2.is-compact .trip-cover-wrap--logo .trip-cover { padding: 10px; }
.trip-card-v2.is-compact .trip-tier-badge,
.trip-card-v2.is-compact .house-ad-native-sponsored--overlay,
.trip-card-v2.is-compact .trip-cover-gradient { display: none; }
.trip-card-v2.is-compact .trip-card-body { flex: 1; min-width: 0; justify-content: center; padding: 12px 14px; gap: 6px; }
.trip-card-v2.is-compact .trip-card-title { font-size: 0.95rem; }
.house-ad-native-store-badge.is-inline { position: static; box-shadow: none; }

.store-product-card {
  position: relative;
  background: var(--card-bg);
  border-radius: var(--radius-lg);
  overflow: hidden;
  cursor: pointer;
  box-shadow: var(--card-shadow);
  border: 1px solid var(--card-border);
  height: 100%;
  display: flex;
  flex-direction: column;
}
.product-image-wrapper {
  position: relative;
  width: 100%;
  aspect-ratio: 1 / 1;
  overflow: hidden;
  background: var(--ion-color-step-50, #f4f5f8);
  flex-shrink: 0;
}
.product-image {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.product-info {
  padding: 12px 12px 14px;
  display: flex;
  flex-direction: column;
  flex-grow: 1;
  justify-content: space-between;
  gap: 3px;
  border-top: 1px solid var(--card-border);
}
.product-category {
  font-size: 0.62rem;
  color: var(--ion-color-medium);
  text-transform: uppercase;
  letter-spacing: 0.06em;
  font-weight: 700;
}
.product-name {
  margin: 2px 0;
  font-size: 0.88rem;
  font-weight: 700;
  letter-spacing: -0.01em;
  line-height: 1.3;
  color: var(--ion-text-color);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.product-store-info {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-top: 4px;
}
.store-icon {
  font-size: 0.72rem;
  color: var(--ion-color-carrot);
}
.store-name-text {
  font-size: 0.72rem;
  color: var(--ion-color-step-600, #666);
  font-weight: 500;
}

.house-ad-native-sponsored {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  font-size: 0.62rem;
  font-weight: 600;
  letter-spacing: 0.02em;
  color: var(--ion-color-medium);
  text-transform: uppercase;
}
.house-ad-native-sponsored ion-icon {
  font-size: 10px;
}

/* Trip mode: sponsored tag sits over the cover photo (top-right), so it
   needs its own contrast treatment instead of the plain inline version. */
.house-ad-native-sponsored--overlay {
  position: absolute;
  top: 10px;
  right: 10px;
  z-index: 3;
  padding: 3px 8px;
  border-radius: 10px;
  background: rgba(0, 0, 0, 0.55);
  backdrop-filter: blur(4px);
  color: #fff;
}

/* Location (list) mode: the image is a narrow square with the tier pill at
   the top-left, so a top-right tag collides with it. Sit it at the bottom-left
   instead, in the same spot Explore's Open/Closed status chip uses. */
.house-ad-native-sponsored--bottom {
  top: auto;
  right: auto;
  left: 8px;
  bottom: 8px;
}

/* Store mode: sponsored tag over the square product image (top-right),
   mirroring .featured-chip's top-left placement for the real "featured" tag. */
.house-ad-native-sponsored--store {
  position: absolute;
  top: 8px;
  right: 8px;
  z-index: 3;
  padding: 3px 7px;
  border-radius: 10px;
  background: rgba(0, 0, 0, 0.55);
  backdrop-filter: blur(4px);
  color: #fff;
}

.house-ad-native-store-badge {
  position: absolute;
  top: 8px;
  left: 8px;
  z-index: 3;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 3px 8px;
  border-radius: 10px;
  font-size: 0.62rem;
  font-weight: 800;
  letter-spacing: 0.03em;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.2);
}
.house-ad-native-store-badge.gold {
  background: linear-gradient(135deg, #facc15 0%, #ca8a04 100%);
  color: #422006;
}
.house-ad-native-store-badge.silver {
  background: linear-gradient(135deg, #cbd5e1 0%, #64748b 100%);
  color: #0f172a;
}
.house-ad-native-store-badge.bronze {
  background: linear-gradient(135deg, #d97706 0%, #78350f 100%);
  color: #fff;
}

.tier-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

/* Provider names ("By Islamic Commercial Development, Ltd.") can run long
   — let this one meta wrap onto two lines instead of the global .meta
   rule's single-line ellipsis truncation. */
.house-ad-native-provider {
  display: flex !important;
  align-items: flex-start !important;
  gap: 4px;
  white-space: normal !important;
  font-size: 0.75rem;
  color: var(--ion-color-medium);
}
.house-ad-native-provider .lucide-meta-icon,
.house-ad-native-provider .store-icon {
  margin-top: 1px;
  flex-shrink: 0;
}
.house-ad-native-provider > span {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  text-overflow: ellipsis;
  line-height: 1.3;
  font-size: inherit;
  color: inherit;
}

/* Brief blurb about the sponsored partner/product/location — clamped to 2
   lines with an ellipsis so a long bio/description never blows out the
   card's height (these cards otherwise mirror a real content card's size). */
.house-ad-native-subtitle {
  margin: 3px 0 0;
  font-size: 0.72rem;
  line-height: 1.35;
  color: var(--ion-color-medium);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  text-overflow: ellipsis;
}

.house-ad-native-grid-sponsored {
  position: absolute;
  top: 8px;
  right: 8px;
  display: flex;
  align-items: center;
  gap: 3px;
  height: 22px;
  padding: 0 7px;
  border-radius: 11px;
  background: rgba(0, 0, 0, 0.55);
  backdrop-filter: blur(4px);
  color: #fff;
  font-size: 0.58rem;
  font-weight: 700;
  letter-spacing: 0.02em;
  text-transform: uppercase;
  z-index: 2;
}
.house-ad-native-grid-sponsored ion-icon {
  font-size: 11px;
}

.house-ad-native-grid-title {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  padding: 18px 8px 8px;
  background: linear-gradient(to top, rgba(0, 0, 0, 0.75), transparent);
  color: #fff;
  font-size: 0.72rem;
  font-weight: 700;
  line-height: 1.25;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  z-index: 1;
}

/* "Remove ads" on every sponsor card; Pro members never see the cards at all. */
.house-ad-native-remove { position: relative; z-index: 3; align-self: flex-start; flex-shrink: 0; width: fit-content; margin-top: 4px; padding: 2px 8px; border: 1px solid rgba(var(--ion-color-carrot-rgb), 0.6); border-radius: 999px; background: transparent; color: var(--hf-carrot-text); font: inherit; font-size: 11px; font-weight: 700; line-height: 1.4; cursor: pointer; }
.house-ad-native-remove.on-photo { background: rgba(0, 0, 0, 0.55); border-color: rgba(255, 255, 255, 0.5); color: #fff; }
.house-ad-native-remove.at-corner { position: absolute; top: 8px; right: 8px; margin: 0; }
.tier-header .house-ad-native-remove { margin-top: 0; }
.pro-invite-span { grid-column: span 2; }
.ad-reel-by { display: flex; align-items: center; gap: 8px; }
.ad-reel-by .house-ad-native-remove { margin-top: 0; }
</style>
