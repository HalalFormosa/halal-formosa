<template>
  <div class="reels">
    <div v-if="loading && posts.length === 0" class="reel-card skeleton">
      <ion-skeleton-text animated class="skeleton-media" />
      <ion-skeleton-text animated style="width: 60%; height: 14px; margin: 12px;" />
    </div>

    <div v-else-if="posts.length === 0" class="empty">
      <ion-icon :icon="sparklesOutline" class="empty-icon" />
      <h3>{{ $t('marketplace.reels.emptyTitle') }}</h3>
      <p>{{ $t('marketplace.reels.emptyBody') }}</p>
      <ion-button fill="outline" color="carrot" @click="$emit('browse')">{{ $t('marketplace.reels.browse') }}</ion-button>
    </div>

    <article v-for="p in posts" :key="p.post_id" class="reel-card">
      <header class="reel-head" @click="router.push('/store/merchant/' + p.store_id)">
        <img v-if="p.store_logo" :src="p.store_logo" alt="" class="logo" />
        <ion-icon v-else :icon="storefrontOutline" class="logo-icon" />
        <div class="head-text">
          <strong>{{ localized(p.store_name_zh, p.store_name) }}</strong>
          <span v-if="p.seller_type !== 'business'" class="seller-type">{{ $t('marketplace.sellerType.' + p.seller_type) }}</span>
        </div>
        <span v-if="p.phase === 'open'" class="phase open">{{ $t('marketplace.drop.closesIn', { time: timeLeft(p.closes_at!, now) }) }}</span>
        <span v-else-if="p.phase === 'upcoming'" class="phase upcoming">{{ $t('marketplace.drop.opensIn', { time: timeLeft(p.opens_at!, now) }) }}</span>
      </header>

      <div v-if="p.images.length" class="media" @click="openTarget(p)">
        <img v-for="(src, i) in p.images" :key="i" :src="src" :alt="caption(p) || p.store_name" loading="lazy" />
        <span v-if="p.images.length > 1" class="count">{{ p.images.length }} <ion-icon :icon="imagesOutline" /></span>
      </div>
      <button v-if="p.external_video_url" type="button" :class="['video-link', { solo: !p.images.length }]" @click="openVideo(p)">
        <ion-icon :icon="playCircleOutline" />
        {{ p.external_video_url.includes('tiktok') ? $t('marketplace.reels.watchTiktok') : $t('marketplace.reels.watchInstagram') }}
      </button>

      <div class="reel-body">
        <h3 v-if="p.drop_id" class="target-title">{{ localized(p.drop_title_zh, p.drop_title) }}</h3>
        <h3 v-else-if="p.product_name" class="target-title">{{ p.product_name }}</h3>
        <p v-if="caption(p)" class="caption">{{ caption(p) }}</p>
        <div class="meta-row">
          <span v-if="p.price_from !== null" class="price">{{ p.drop_id ? $t('marketplace.reels.from') + ' ' : '' }}{{ $t('store.twd') }}{{ Number(p.price_from).toLocaleString() }}</span>
          <span v-if="p.area_note" class="area"><ion-icon :icon="locationOutline" /> {{ p.area_note }}</span>
        </div>
        <div class="actions">
          <ion-button color="carrot" class="black-text" size="small" @click="openTarget(p)">
            {{ p.drop_id ? (p.phase === 'open' ? $t('marketplace.reels.orderNow') : $t('marketplace.reels.seeMenu')) : $t('marketplace.reels.viewProduct') }}
          </ion-button>
          <ion-button fill="clear" size="small" color="medium" :aria-label="$t('marketplace.report.button')" @click="report(p)">
            <ion-icon :icon="flagOutline" slot="icon-only" />
          </ion-button>
        </div>
      </div>
    </article>

    <ion-infinite-scroll :disabled="noMore || posts.length === 0" @ionInfinite="loadMore">
      <ion-infinite-scroll-content />
    </ion-infinite-scroll>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import { IonButton, IonIcon, IonSkeletonText, IonInfiniteScroll, IonInfiniteScrollContent } from '@ionic/vue'
import { storefrontOutline, imagesOutline, playCircleOutline, locationOutline, flagOutline, sparklesOutline } from 'ionicons/icons'
import { useI18n } from 'vue-i18n'
import { supabase } from '@/plugins/supabaseClient'
import { ActivityLogService } from '@/services/ActivityLogService'
import { getMarketplaceReels, timeLeft, type ReelPost } from '@/services/MarketplaceService'
import { reportMarketplaceItem } from '@/services/MarketplaceReport'

defineEmits<{ (e: 'browse'): void }>()
const { locale } = useI18n()
const router = useRouter()

const PAGE = 10
const posts = ref<ReelPost[]>([])
const loading = ref(true)
const noMore = ref(false)
const now = ref(Date.now())
let timer: ReturnType<typeof setInterval> | null = null

function localized(zh: string | null | undefined, en: string | null | undefined) {
  return (locale.value === 'zh' ? zh || en : en || zh) || ''
}
function caption(p: ReelPost) { return localized(p.caption_zh, p.caption) }

function openTarget(p: ReelPost) {
  ActivityLogService.log('store_reel_open', { post_id: p.post_id, drop_id: p.drop_id, product_id: p.product_id })
  if (p.drop_id) router.push('/store/drop/' + p.drop_id)
  else if (p.product_id) router.push('/store/product/' + p.product_id)
}

function openVideo(p: ReelPost) {
  ActivityLogService.log('store_reel_video', { post_id: p.post_id })
  window.open(p.external_video_url!, '_blank', 'noopener')
}

async function report(p: ReelPost) {
  const { data: { session } } = await supabase.auth.getSession()
  if (!session || session.user.is_anonymous) return router.push({ path: '/login', query: { redirect: '/store' } })
  reportMarketplaceItem('post', p.post_id)
}

async function load(reset = false) {
  if (reset) { posts.value = []; noMore.value = false }
  loading.value = true
  try {
    const page = await getMarketplaceReels(PAGE, posts.value.length)
    posts.value.push(...page)
    if (page.length < PAGE) noMore.value = true
  } catch (err) {
    console.warn('Reels load failed', err)
    noMore.value = true
  } finally {
    loading.value = false
  }
}

async function loadMore(ev: any) {
  await load()
  ev.target.complete()
}

defineExpose({ refresh: () => load(true) })

onMounted(() => {
  load(true)
  timer = setInterval(() => (now.value = Date.now()), 30000)
})
onUnmounted(() => { if (timer) clearInterval(timer) })
</script>

<style scoped>
.reels { display: flex; flex-direction: column; gap: 14px; padding: 4px 0 24px; }
.reel-card { border-radius: 18px; overflow: hidden; background: var(--card-bg, var(--ion-card-background, #fff)); box-shadow: var(--card-shadow); border: 1px solid var(--card-border, transparent); }
.reel-head { display: flex; align-items: center; gap: 10px; padding: 10px 12px; cursor: pointer; }
.logo { width: 32px; height: 32px; border-radius: 50%; object-fit: cover; }
.logo-icon { font-size: 26px; color: var(--ion-color-carrot); }
.head-text { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.head-text strong { font-size: 0.9rem; color: var(--ion-text-color); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.seller-type { font-size: 0.7rem; color: var(--ion-color-medium); }
.phase { font-size: 0.72rem; font-weight: 700; padding: 3px 8px; border-radius: 10px; flex-shrink: 0; }
.phase.open { background: var(--ion-color-carrot); color: #000; }
.phase.upcoming { background: rgba(var(--ion-color-carrot-rgb), 0.15); color: var(--ion-text-color); }
.media { position: relative; display: flex; overflow-x: auto; scroll-snap-type: x mandatory; cursor: pointer; }
.media::-webkit-scrollbar { display: none; }
.media img { width: 100%; flex-shrink: 0; aspect-ratio: 4 / 5; object-fit: cover; scroll-snap-align: start; }
.count { position: absolute; top: 10px; right: 10px; display: flex; align-items: center; gap: 4px; padding: 2px 8px; border-radius: 10px; background: rgba(0, 0, 0, 0.55); color: #fff; font-size: 0.75rem; font-weight: 700; }
.video-link { display: flex; align-items: center; justify-content: center; gap: 8px; width: 100%; padding: 10px; border: 0; background: rgba(var(--ion-color-carrot-rgb), 0.1); color: var(--ion-text-color); font: inherit; font-weight: 700; font-size: 0.85rem; }
.video-link.solo { aspect-ratio: 16 / 9; background: #111; color: #fff; font-size: 1rem; }
.video-link ion-icon { font-size: 22px; color: var(--ion-color-carrot); }
.reel-body { padding: 10px 12px 8px; }
.target-title { margin: 0 0 4px; font-size: 1rem; font-weight: 800; color: var(--ion-text-color); }
.caption { margin: 0 0 6px; font-size: 0.86rem; line-height: 1.45; color: var(--ion-text-color); white-space: pre-line; display: -webkit-box; -webkit-line-clamp: 4; -webkit-box-orient: vertical; overflow: hidden; }
.meta-row { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; font-size: 0.82rem; }
.price { font-weight: 800; color: var(--ion-color-carrot); }
.area { display: inline-flex; align-items: center; gap: 3px; color: var(--ion-color-medium); }
.actions { display: flex; justify-content: space-between; align-items: center; margin-top: 6px; }
.black-text { --color: #000; font-weight: 700; }
.empty { display: flex; flex-direction: column; align-items: center; text-align: center; padding: 48px 24px; color: var(--ion-color-medium); }
.empty h3 { margin: 8px 0 4px; color: var(--ion-text-color); }
.empty p { margin: 0 0 16px; font-size: 0.88rem; }
.empty-icon { font-size: 56px; color: var(--ion-color-carrot); opacity: 0.8; }
.skeleton-media { width: 100%; height: 320px; margin: 0; }
</style>
