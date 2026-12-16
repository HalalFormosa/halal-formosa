<template>
  <ion-page>
    <ion-header class="ion-no-border">
      <ion-toolbar>
        <ion-buttons slot="start"><ion-back-button default-href="/search" /></ion-buttons>
        <ion-title>{{ summary?.name ?? '' }}</ion-title>
      </ion-toolbar>
    </ion-header>

    <ion-content>
      <div v-if="loading" class="center"><ion-spinner /></div>
      <div v-else-if="!summary" class="center"><p>{{ t('discover.contributor.notFound') }}</p></div>

      <template v-else>
        <div v-if="summary.isSelf" class="preview-banner">
          <ion-icon :icon="eyeOutline" aria-hidden="true" />
          <span>{{ t(summary.isAlias ? 'discover.contributor.previewPrivate' : 'discover.contributor.previewPublic') }}</span>
        </div>

        <header class="profile">
          <div class="top-row">
            <div class="avatar" aria-hidden="true">
              <img v-if="summary.avatarUrl && !avatarFailed" :src="summary.avatarUrl" alt="" @error="avatarFailed = true" />
              <template v-else>{{ initial }}</template>
            </div>
            <dl class="stats">
              <div><dd>{{ n(summary.productCount) }}</dd><dt>{{ t('discover.contributor.products') }}</dt></div>
              <div><dd>{{ n(summary.placeCount) }}</dd><dt>{{ t('discover.contributor.places') }}</dt></div>
              <div><dd>{{ n(summary.reviewCount) }}</dd><dt>{{ t('discover.contributor.reviews') }}</dt></div>
            </dl>
          </div>

          <h1>{{ summary.name }}</h1>
          <p v-if="summary.bio" class="bio">{{ summary.bio }}</p>
          <div v-if="summary.rank || summary.showcase" class="badges">
            <button v-if="summary.rank" type="button" class="chip" @click="router.push('/leaderboard')">🏆 {{ t('discover.contributor.rank', { n: summary.rank }) }}</button>
            <span v-if="summary.showcase" class="chip">{{ summary.showcase.icon }} {{ t('achievements.categories.' + summary.showcase.category + '.tiers.' + summary.showcase.tier) }}</span>
          </div>
          <p class="reach">
            <ion-icon :icon="heartOutline" aria-hidden="true" /> {{ n(summary.loveTotal) }} {{ t('discover.contributor.loves') }}
            <span aria-hidden="true">·</span>
            <ion-icon :icon="eyeOutline" aria-hidden="true" /> {{ n(summary.viewTotal) }} {{ t('discover.contributor.views') }}
          </p>
          <p v-if="summary.isAlias && !summary.isSelf" class="alias-note">{{ t('discover.contributor.aliasNote') }}</p>

          <div v-if="summary.isSelf" class="actions">
            <button type="button" class="btn primary" @click="router.push('/profile/edit')">{{ t('discover.contributor.editProfile') }}</button>
          </div>
        </header>

        <div class="tabs" role="tablist">
          <button type="button" role="tab" :aria-selected="tab === 'products'" class="tab" :class="{ on: tab === 'products' }" :aria-label="t('discover.contributor.products')" @click="tab = 'products'"><ion-icon :icon="gridOutline" /></button>
          <button type="button" role="tab" :aria-selected="tab === 'places'" class="tab" :class="{ on: tab === 'places' }" :aria-label="t('discover.contributor.places')" @click="openPlaces"><ion-icon :icon="locationOutline" /></button>
        </div>

        <div v-if="tab === 'places'" class="places">
          <div v-if="placesLoading" class="center"><ion-spinner /></div>
          <p v-else-if="!places.length" class="empty">{{ t('discover.contributor.noPlaces') }}</p>
          <button v-for="pl in places" :key="pl.id" type="button" class="place" @click="router.push(`/place/${pl.id}`)">
            <img v-if="pl.image" :src="pl.image" :alt="pl.name" loading="lazy" decoding="async" />
            <span v-else class="place-ph" aria-hidden="true"><ion-icon :icon="locationOutline" /></span>
            <span class="place-body">
              <span class="place-name">{{ pl.name }}</span>
              <span v-if="pl.address" class="place-addr">{{ pl.address }}</span>
              <span class="place-meta">
                <span v-if="pl.avgRating"><ion-icon :icon="star" aria-hidden="true" /> {{ pl.avgRating.toFixed(1) }} ({{ pl.reviewCount }})</span>
                <span><ion-icon :icon="eyeOutline" aria-hidden="true" /> {{ n(pl.viewCount) }}</span>
              </span>
            </span>
          </button>
        </div>

        <div v-else class="grid">
          <button v-for="p in posts" :key="p.id" type="button" class="tile" :aria-label="p.name" @click="router.push(`/item/${p.barcode}`)">
            <img :src="getOptimizedImageUrl(p.photoFrontUrl, 500, 500, 'contain')" :alt="p.name" loading="lazy" decoding="async" @error="onProductImageError" />
            <span class="pill" :class="p.status.toLowerCase()">{{ t('search.status.' + p.status) }}</span>
            <span class="views" :aria-label="t('discover.contributor.views')"><ion-icon :icon="eyeOutline" aria-hidden="true" />{{ n(p.viewCount) }}</span>
            <span class="name"><span class="name-text">{{ p.name }}</span></span>
          </button>
        </div>

        <ion-infinite-scroll :disabled="tab === 'places' ? placesDone : done" threshold="200px" @ionInfinite="onInfinite">
          <ion-infinite-scroll-content />
        </ion-infinite-scroll>
      </template>
    </ion-content>
  </ion-page>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  IonPage, IonHeader, IonToolbar, IonButtons, IonBackButton, IonTitle, IonContent, IonSpinner,
  IonInfiniteScroll, IonInfiniteScrollContent,
} from '@ionic/vue'
import { IonIcon } from '@ionic/vue'
import { eyeOutline, gridOutline, heartOutline, locationOutline, star } from 'ionicons/icons'
import { useI18n } from 'vue-i18n'
import { DISCOVER_PAGE_SIZE, fetchContributorPlaces, fetchContributorPosts, fetchContributorSummary, PLACES_PAGE_SIZE, type ContributorPlace, type ContributorSummary } from '@/services/DiscoverService'
import { getOptimizedImageUrl, onProductImageError } from '@/utils/imageHelpers'
import type { DiscoverPost } from '@/types/Discover'

const { t, locale } = useI18n()
const n = (v: number) => new Intl.NumberFormat(locale.value, { notation: 'compact', maximumFractionDigits: 1 }).format(v)
const route = useRoute()
const router = useRouter()
const productId = String(route.params.productId)

const summary = ref<ContributorSummary | null>(null)
const posts = ref<DiscoverPost[]>([])
const loading = ref(true)
const avatarFailed = ref(false)
const done = ref(false)
let page = 0
const tab = ref<'products' | 'places'>('products')
const places = ref<ContributorPlace[]>([])
const placesLoading = ref(false)
const placesDone = ref(false)
let placesPage = 0
let placesLoaded = false

async function openPlaces() {
  tab.value = 'places'
  if (placesLoaded) return
  placesLoading.value = true
  try {
    const rows = await fetchContributorPlaces(productId, 0)
    places.value = rows
    placesDone.value = rows.length < PLACES_PAGE_SIZE
    placesLoaded = true
  } catch { placesDone.value = true } finally { placesLoading.value = false }
}

const initial = computed(() => (summary.value?.name ?? '?').trim().charAt(0).toUpperCase())

onMounted(async () => {
  try {
    const [s, rows] = await Promise.all([fetchContributorSummary(productId), fetchContributorPosts(productId, 0)])
    summary.value = s
    posts.value = rows
    done.value = rows.length < DISCOVER_PAGE_SIZE
  } catch {
    summary.value = null
  } finally {
    loading.value = false
  }
})

async function onInfinite(ev: CustomEvent) {
  const target = ev.target as HTMLIonInfiniteScrollElement
  if (tab.value === 'places') {
    try {
      const rows = await fetchContributorPlaces(productId, placesPage + 1)
      placesPage += 1
      const known = new Set(places.value.map((p) => p.id))
      places.value = [...places.value, ...rows.filter((r) => !known.has(r.id))]
      if (rows.length < PLACES_PAGE_SIZE) placesDone.value = true
    } catch { /* the next scroll tries again */ } finally { target.complete() }
    return
  }
  try {
    const rows = await fetchContributorPosts(productId, page + 1)
    page += 1
    const known = new Set(posts.value.map((p) => p.id))
    posts.value = [...posts.value, ...rows.filter((r) => !known.has(r.id))]
    if (rows.length < DISCOVER_PAGE_SIZE) done.value = true
  } catch { /* the next scroll tries again */ } finally {
    target.complete()
  }
}
</script>

<style scoped>
.center { display: flex; justify-content: center; padding: 48px 16px; color: var(--ion-color-medium); }
.preview-banner { display: flex; align-items: center; gap: 8px; margin: 10px 12px 0; padding: 10px 12px; border-radius: 12px; background: rgba(var(--ion-color-carrot-rgb, 237, 137, 46), 0.14); font-size: 12.5px; line-height: 1.35; }
.profile { padding: 16px 16px 12px; }
.top-row { display: flex; align-items: center; gap: 22px; }
.avatar { width: 86px; height: 86px; flex-shrink: 0; border-radius: 50%; overflow: hidden; background: var(--ion-color-carrot); color: #000; display: flex; align-items: center; justify-content: center; font-size: 34px; font-weight: 800; }
.avatar img { width: 100%; height: 100%; object-fit: cover; display: block; }
.stats { flex: 1; display: flex; justify-content: space-around; margin: 0; text-align: center; }
.stats div { display: flex; flex-direction: column; align-items: center; gap: 2px; }
.stats dd { margin: 0; font-size: 18px; font-weight: 800; }
.stats dt { font-size: 12.5px; color: var(--ion-color-medium); }
h1 { margin: 12px 0 0; font-size: 15px; font-weight: 800; }
.bio { margin: 4px 0 0; font-size: 14px; line-height: 1.4; white-space: pre-line; }
.badges { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.chip { padding: 5px 11px; border: 0; border-radius: 999px; background: rgba(var(--ion-color-carrot-rgb, 237, 137, 46), 0.18); color: inherit; font: inherit; font-size: 12.5px; font-weight: 700; }
.reach { display: flex; align-items: center; gap: 5px; margin: 8px 0 0; font-size: 13px; color: var(--ion-color-medium); }
.alias-note { margin: 6px 0 0; font-size: 12px; color: var(--ion-color-medium); }
.actions { margin-top: 14px; display: flex; gap: 8px; }
.btn { flex: 1; height: 36px; border: 0; border-radius: 9px; font: inherit; font-size: 14px; font-weight: 700; cursor: pointer; }
.btn.primary { background: var(--ion-color-carrot); color: #000; }
.tabs { display: flex; border-top: 1px solid var(--ion-border-color, rgba(128, 128, 128, 0.25)); }
.tab { flex: 1; height: 44px; border: 0; background: none; color: var(--ion-color-medium); font-size: 22px; display: flex; align-items: center; justify-content: center; border-bottom: 2px solid transparent; }
.tab.on { color: var(--ion-text-color, #000); border-bottom-color: var(--ion-text-color, #000); }
.places { display: flex; flex-direction: column; padding: 4px 0 24px; }
.empty { text-align: center; padding: 40px 16px; color: var(--ion-color-medium); }
.place { display: flex; gap: 12px; padding: 10px 14px; border: 0; background: none; color: inherit; text-align: left; font: inherit; cursor: pointer; align-items: center; }
.place img, .place-ph { width: 64px; height: 64px; flex-shrink: 0; border-radius: 12px; object-fit: cover; background: rgba(128, 128, 128, 0.2); display: flex; align-items: center; justify-content: center; font-size: 26px; color: var(--ion-color-medium); }
.place-body { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.place-name { font-size: 15px; font-weight: 700; line-height: 1.25; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.place-addr { font-size: 12.5px; color: var(--ion-color-medium); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.place-meta { display: flex; gap: 12px; font-size: 12.5px; color: var(--ion-color-medium); }
.place-meta span { display: inline-flex; align-items: center; gap: 3px; }
.grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 2px; padding: 0 2px 24px; }
.tile { position: relative; aspect-ratio: 1; padding: 0; border: 0; background: #111; overflow: hidden; cursor: pointer; }
.tile img { width: 100%; height: 100%; object-fit: contain; display: block; }
.name { position: absolute; left: 0; right: 0; bottom: 0; padding: 22px 8px 8px; text-align: left; background: linear-gradient(to top, rgba(0, 0, 0, 0.82) 35%, transparent); }
.name-text { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; font-size: 12px; font-weight: 700; line-height: 1.3; color: #fff; }
.views { position: absolute; top: 6px; right: 6px; display: inline-flex; align-items: center; gap: 3px; padding: 3px 7px; border-radius: 999px; font-size: 12px; font-weight: 700; line-height: 1.1; color: #fff; background: rgba(0, 0, 0, 0.55); }
.pill { position: absolute; top: 6px; left: 6px; max-width: calc(100% - 12px); padding: 4px 9px; border-radius: 999px; font-size: 12px; font-weight: 800; line-height: 1.1; color: #fff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; box-shadow: 0 1px 4px rgba(0, 0, 0, 0.45); }
.pill.halal { background: var(--ion-color-success); }
.pill.muslim-friendly { background: var(--ion-color-primary); }
.pill.syubhah { background: var(--ion-color-warning); color: #000; }
.pill.haram { background: var(--ion-color-danger); }
</style>
