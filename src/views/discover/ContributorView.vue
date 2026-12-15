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
        <header class="profile">
          <div class="avatar" aria-hidden="true">
            <img v-if="summary.avatarUrl && !avatarFailed" :src="summary.avatarUrl" alt="" @error="avatarFailed = true" />
            <template v-else>{{ initial }}</template>
          </div>
          <h1>{{ summary.name }}</h1>
          <p v-if="summary.isAlias" class="alias-note">{{ t('discover.contributor.aliasNote') }}</p>
          <dl class="stats">
            <div><dt>{{ t('discover.contributor.products') }}</dt><dd>{{ n(summary.productCount) }}</dd></div>
            <div><dt>{{ t('discover.contributor.places') }}</dt><dd>{{ n(summary.placeCount) }}</dd></div>
            <div><dt>{{ t('discover.contributor.reviews') }}</dt><dd>{{ n(summary.reviewCount) }}</dd></div>
            <div><dt>{{ t('discover.contributor.loves') }}</dt><dd>{{ n(summary.loveTotal) }}</dd></div>
            <div><dt>{{ t('discover.contributor.views') }}</dt><dd>{{ n(summary.viewTotal) }}</dd></div>
          </dl>
        </header>

        <div class="grid">
          <button v-for="p in posts" :key="p.id" type="button" class="tile" :aria-label="p.name" @click="router.push(`/item/${p.barcode}`)">
            <img :src="getOptimizedImageUrl(p.photoFrontUrl, 500, 500, 'contain')" :alt="p.name" loading="lazy" decoding="async" @error="onProductImageError" />
            <span class="dot" :class="p.status.toLowerCase()" aria-hidden="true"></span>
            <span class="name">{{ p.name }}</span>
          </button>
        </div>

        <ion-infinite-scroll :disabled="done" threshold="200px" @ionInfinite="onInfinite">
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
import { useI18n } from 'vue-i18n'
import { DISCOVER_PAGE_SIZE, fetchContributorPosts, fetchContributorSummary, type ContributorSummary } from '@/services/DiscoverService'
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
.profile { display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 24px 16px 16px; text-align: center; }
.avatar { width: 84px; height: 84px; border-radius: 50%; overflow: hidden; background: var(--ion-color-carrot); color: #000; display: flex; align-items: center; justify-content: center; font-size: 34px; font-weight: 800; }
.avatar img { width: 100%; height: 100%; object-fit: cover; display: block; }
h1 { margin: 6px 0 0; font-size: 20px; font-weight: 800; }
.alias-note { margin: 0; font-size: 12px; color: var(--ion-color-medium); }
.stats { display: flex; flex-wrap: wrap; justify-content: center; gap: 12px 22px; margin: 10px 0 0; }
.stats div { display: flex; flex-direction: column; align-items: center; }
.stats dt { font-size: 12px; color: var(--ion-color-medium); order: 2; }
.stats dd { margin: 0; font-size: 18px; font-weight: 800; }
.grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 2px; padding: 0 2px 24px; }
.tile { position: relative; aspect-ratio: 1; padding: 0; border: 0; background: #111; overflow: hidden; cursor: pointer; }
.tile img { width: 100%; height: 100%; object-fit: contain; display: block; }
.name { position: absolute; left: 0; right: 0; bottom: 0; padding: 14px 6px 5px; font-size: 11px; font-weight: 600; color: #fff; text-align: left; background: linear-gradient(to top, rgba(0, 0, 0, 0.75), transparent); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.dot { position: absolute; top: 6px; right: 6px; width: 12px; height: 12px; border-radius: 50%; border: 2px solid #fff; }
.dot.halal { background: var(--ion-color-success); }
.dot.muslim-friendly { background: var(--ion-color-primary); }
.dot.syubhah { background: var(--ion-color-warning); }
.dot.haram { background: var(--ion-color-danger); }
</style>
