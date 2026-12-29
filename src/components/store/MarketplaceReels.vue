<template>
  <!-- Full-screen cards like the Discover feed: one post per swipe, text over the photo, actions on the side,
       so the price and the order button are always on screen. -->
  <div ref="feedRef" class="reels" :style="{ height: feedHeight + 'px' }" @scroll.passive="onScroll">
    <div v-if="loading && posts.length === 0" class="reel-slide">
      <div class="reel-card skeleton"><ion-skeleton-text animated class="skeleton-media" /></div>
    </div>

    <div v-else-if="posts.length === 0" class="empty">
      <ion-icon :icon="sparklesOutline" class="empty-icon" />
      <h3>{{ $t('marketplace.reels.emptyTitle') }}</h3>
      <p>{{ $t('marketplace.reels.emptyBody') }}</p>
      <ion-button fill="outline" color="carrot" @click="$emit('browse')">{{ $t('marketplace.reels.browse') }}</ion-button>
    </div>

    <template v-for="(p, i) in posts" :key="p.post_id">
    <div class="reel-slide">
      <article class="reel-card">
        <div v-if="p.images.length" class="media" @scroll.passive="onPhotoScroll(p, $event)" @click="openTarget(p)">
          <div v-for="(src, i) in p.images" :key="i" class="photo">
            <img class="photo-backdrop" :src="src" alt="" aria-hidden="true" loading="lazy" />
            <img class="photo-main" :src="src" :alt="caption(p) || p.store_name" loading="lazy" decoding="async" />
          </div>
        </div>
        <div v-else class="media video-only" @click="openVideo(p)">
          <ion-icon :icon="playCircleOutline" />
        </div>

        <div class="scrim-top" aria-hidden="true"></div>
        <div class="scrim-bottom" aria-hidden="true"></div>

        <header class="reel-head" role="button" tabindex="0" @click="router.push('/store/merchant/' + p.store_id)" @keydown.enter="router.push('/store/merchant/' + p.store_id)">
          <img v-if="p.store_logo" :src="p.store_logo" alt="" class="logo" />
          <span v-else class="logo logo-fallback"><ion-icon :icon="storefrontOutline" /></span>
          <span class="head-text">
            <strong>{{ localized(p.store_name_zh, p.store_name) }}</strong>
            <span v-if="p.seller_type !== 'business'">{{ $t('marketplace.sellerType.' + p.seller_type) }}</span>
          </span>
        </header>

        <img class="brand-mark" src="/android-chrome-192x192.png" alt="Halal Formosa" />

        <div class="top-chips">
          <span v-if="p.phase === 'open'" class="chip phase-open">{{ $t('marketplace.drop.closesIn', { time: timeLeft(p.closes_at!, now) }) }}</span>
          <span v-else-if="p.phase === 'upcoming'" class="chip">{{ $t('marketplace.drop.opensIn', { time: timeLeft(p.opens_at!, now) }) }}</span>
          <span v-if="p.images.length > 1" class="chip">{{ (photoIndex[p.post_id] || 0) + 1 }}/{{ p.images.length }}</span>
        </div>

        <div class="rail">
          <button type="button" class="rail-btn" :aria-label="$t('search.details.share')" @click="share(p)">
            <ion-icon :icon="shareOutline" aria-hidden="true" />
          </button>
          <button type="button" class="rail-btn small" :aria-label="$t('marketplace.report.button')" @click="report(p)">
            <ion-icon :icon="flagOutline" aria-hidden="true" />
          </button>
        </div>

        <div class="reel-bottom">
          <h3 v-if="p.drop_id" class="title">{{ localized(p.drop_title_zh, p.drop_title) }}</h3>
          <h3 v-else-if="p.product_name" class="title">{{ p.product_name }}</h3>
          <p v-if="caption(p)" class="caption">{{ caption(p) }}</p>
          <div class="meta-row">
            <span v-if="p.price_from !== null" class="price">{{ p.drop_id ? $t('marketplace.reels.from') + ' ' : '' }}{{ $t('store.twd') }}{{ Number(p.price_from).toLocaleString() }}</span>
            <span v-if="p.area_note" class="area"><ion-icon :icon="locationOutline" /> {{ p.area_note }}</span>
          </div>
          <button v-if="p.external_video_url" type="button" class="video-link" @click="openVideo(p)">
            <ion-icon :icon="playCircleOutline" />
            {{ p.external_video_url.includes('tiktok') ? $t('marketplace.reels.watchTiktok') : $t('marketplace.reels.watchInstagram') }}
          </button>
          <button v-if="p.drop_id || p.product_id" type="button" class="cta" @click="openTarget(p)">
            {{ p.drop_id ? (p.phase === 'open' ? $t('marketplace.reels.orderNow') : $t('marketplace.reels.seeMenu')) : $t('marketplace.reels.viewProduct') }}
          </button>
        </div>
      </article>
    </div>
    <div v-if="!isAdFree && (i + 1) % PRO_EVERY === 0" class="reel-slide">
      <pro-invite-card variant="reel" source="pro_card_store_reels" />
    </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, nextTick, onMounted, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import ProInviteCard from '@/components/ads/ProInviteCard.vue'
import { isAdFree } from '@/composables/useSubscriptionStatus'
import { IonButton, IonIcon, IonSkeletonText } from '@ionic/vue'
import { storefrontOutline, playCircleOutline, locationOutline, flagOutline, sparklesOutline, shareOutline } from 'ionicons/icons'
import { useI18n } from 'vue-i18n'
import { supabase } from '@/plugins/supabaseClient'
import { ActivityLogService } from '@/services/ActivityLogService'
import { getMarketplaceReels, timeLeft, type ReelPost } from '@/services/MarketplaceService'
import { reportMarketplaceItem } from '@/services/MarketplaceReport'
import { shareStore, shareStoreDrop, shareStoreProduct } from '@/utils/shareStoreLink'

const emit = defineEmits<{ (e: 'browse'): void; (e: 'at-top', atTop: boolean): void }>()
const { t, locale } = useI18n()
const router = useRouter()

const PAGE = 10
const PRO_EVERY = 6
const posts = ref<ReelPost[]>([])
const loading = ref(true)
const noMore = ref(false)
const now = ref(Date.now())
const photoIndex = reactive<Record<string, number>>({})
let timer: ReturnType<typeof setInterval> | null = null

function localized(zh: string | null | undefined, en: string | null | undefined) {
  return (locale.value === 'zh' ? zh || en : en || zh) || ''
}
function caption(p: ReelPost) { return localized(p.caption_zh, p.caption) }

/* ---- Size: exactly the space between the switch row and the bottom bar ---- */
const feedRef = ref<HTMLElement | null>(null)
const feedHeight = ref(520)
let resizeWatcher: ResizeObserver | null = null

function fitHeight() {
  const el = feedRef.value
  if (!el) return
  const top = el.getBoundingClientRect().top
  if (!el.getClientRects().length) return // the page is hidden: keep the last size
  const bar = document.querySelector('ion-tab-bar')?.getBoundingClientRect()
  const bottom = bar && bar.height > 0 ? bar.top : window.innerHeight
  feedHeight.value = Math.max(360, Math.round(bottom - top - 8))
}

function onScroll() {
  const el = feedRef.value
  if (!el) return
  emit('at-top', el.scrollTop < 8)
  if (el.scrollHeight - el.scrollTop - el.clientHeight < el.clientHeight * 1.5) void load()
}

function onPhotoScroll(p: ReelPost, ev: Event) {
  const el = ev.target as HTMLElement
  photoIndex[p.post_id] = Math.round(el.scrollLeft / Math.max(1, el.clientWidth))
}

function openTarget(p: ReelPost) {
  ActivityLogService.log('store_reel_open', { post_id: p.post_id, drop_id: p.drop_id, product_id: p.product_id })
  if (p.drop_id) router.push('/store/drop/' + p.drop_id)
  else if (p.product_id) router.push('/store/product/' + p.product_id)
}

function openVideo(p: ReelPost) {
  ActivityLogService.log('store_reel_video', { post_id: p.post_id })
  window.open(p.external_video_url!, '_blank', 'noopener')
}

/** Shares what the post sells: the pre-order, else the product, else the store. */
async function share(p: ReelPost) {
  ActivityLogService.log('store_reel_share', { post_id: p.post_id, drop_id: p.drop_id, product_id: p.product_id })
  const storeName = localized(p.store_name_zh, p.store_name)
  const price = p.price_from !== null ? `${t('store.twd')}${Number(p.price_from).toLocaleString()} · ` : ''
  const common = { photoUrl: p.images[0] ?? null, dialogTitle: t('search.details.share') }
  if (p.drop_id) await shareStoreDrop({ ...common, id: p.drop_id, title: localized(p.drop_title_zh, p.drop_title), detail: price + storeName })
  else if (p.product_id) await shareStoreProduct({ ...common, id: p.product_id, title: p.product_name || storeName, detail: price + storeName })
  else await shareStore({ ...common, id: p.store_id, title: storeName, detail: caption(p).slice(0, 120) || undefined })
}

async function report(p: ReelPost) {
  const { data: { session } } = await supabase.auth.getSession()
  if (!session || session.user.is_anonymous) return router.push({ path: '/login', query: { redirect: '/store' } })
  reportMarketplaceItem('post', p.post_id)
}

let inFlight = false
let generation = 0

async function load(reset = false) {
  if (reset) { generation++; inFlight = false; noMore.value = false }
  if (inFlight || noMore.value) return
  const mine = generation
  inFlight = true
  loading.value = true
  try {
    const page = await getMarketplaceReels(PAGE, reset ? 0 : posts.value.length)
    if (mine !== generation) return
    posts.value = reset ? page : [...posts.value, ...page]
    if (page.length < PAGE) noMore.value = true
  } catch (err) {
    console.warn('Reels load failed', err)
    if (mine === generation) noMore.value = true
  } finally {
    if (mine === generation) { inFlight = false; loading.value = false }
  }
}

defineExpose({
  refresh: async () => {
    await load(true)
    feedRef.value?.scrollTo({ top: 0 })
  },
  fitHeight,
})

onMounted(async () => {
  load(true)
  timer = setInterval(() => (now.value = Date.now()), 30000)
  await nextTick()
  fitHeight()
  requestAnimationFrame(fitHeight)
  // Header ads load late and move the feed down: measure again whenever the page's size changes.
  const content = feedRef.value?.closest('ion-content')
  if (content && 'ResizeObserver' in window) {
    resizeWatcher = new ResizeObserver(fitHeight)
    resizeWatcher.observe(content)
  }
  window.addEventListener('resize', fitHeight)
})
onUnmounted(() => {
  if (timer) clearInterval(timer)
  resizeWatcher?.disconnect()
  window.removeEventListener('resize', fitHeight)
})
</script>

<style scoped>
.reels { overflow-y: auto; overscroll-behavior-y: contain; scroll-snap-type: y mandatory; width: 100%; max-width: 480px; margin: 0 auto; box-sizing: border-box; scrollbar-width: none; }
.reels::-webkit-scrollbar { display: none; }
.reel-slide { height: 100%; padding: 0 12px; box-sizing: border-box; scroll-snap-align: start; scroll-snap-stop: always; }
.reel-card { position: relative; height: 100%; border-radius: 28px; overflow: hidden; background: #111; color: #fff; }

.media { position: absolute; inset: 0; display: flex; overflow-x: auto; scroll-snap-type: x mandatory; cursor: pointer; scrollbar-width: none; }
.media::-webkit-scrollbar { display: none; }
.photo { position: relative; flex: 0 0 100%; height: 100%; overflow: hidden; scroll-snap-align: start; }
/* The photo is shown whole; a blurred copy fills the space around it. */
.photo-backdrop { position: absolute; inset: -30px; width: calc(100% + 60px); height: calc(100% + 60px); object-fit: cover; filter: blur(26px) brightness(0.55); }
.photo-main { position: relative; width: 100%; height: 100%; object-fit: contain; display: block; }
.video-only { align-items: center; justify-content: center; font-size: 72px; color: var(--ion-color-carrot); }

.scrim-top { position: absolute; inset: 0 0 auto 0; height: 120px; background: linear-gradient(to bottom, rgba(0, 0, 0, 0.6), transparent); pointer-events: none; }
.scrim-bottom { position: absolute; inset: auto 0 0 0; height: 270px; background: linear-gradient(to top, rgba(0, 0, 0, 0.88), rgba(0, 0, 0, 0.45) 55%, transparent); pointer-events: none; }

.reel-head { position: absolute; top: 12px; left: 12px; right: 130px; display: flex; align-items: center; gap: 10px; cursor: pointer; z-index: 2; }
.logo { width: 40px; height: 40px; border-radius: 50%; object-fit: cover; flex-shrink: 0; background: #fff; }
.logo-fallback { display: flex; align-items: center; justify-content: center; color: #111; font-size: 22px; }
.head-text { display: flex; flex-direction: column; min-width: 0; text-shadow: 0 1px 4px rgba(0, 0, 0, 0.7); }
.head-text strong { font-size: 15px; font-weight: 800; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.head-text span { font-size: 12px; color: rgba(255, 255, 255, 0.85); }
.brand-mark { position: absolute; top: 14px; right: 12px; width: 34px; height: 34px; border-radius: 8px; z-index: 2; pointer-events: none; box-shadow: 0 1px 6px rgba(0, 0, 0, 0.45); }
.top-chips { position: absolute; top: 56px; right: 12px; display: flex; flex-direction: column; align-items: flex-end; gap: 6px; z-index: 2; pointer-events: none; }
.chip { padding: 4px 10px; border-radius: 999px; font-size: 12px; font-weight: 700; background: rgba(0, 0, 0, 0.6); }
.chip.phase-open { background: var(--ion-color-carrot); color: #000; }

.rail { position: absolute; right: 8px; bottom: 96px; display: flex; flex-direction: column; align-items: center; gap: 14px; z-index: 3; }
.rail-btn { min-height: 44px; width: 48px; padding: 0; border: 0; background: none; color: #fff; font-size: 32px; display: flex; align-items: center; justify-content: center; cursor: pointer; filter: drop-shadow(0 1px 4px rgba(0, 0, 0, 0.55)); }
.rail-btn.small { font-size: 24px; opacity: 0.85; }

.reel-bottom { position: absolute; left: 14px; right: 14px; bottom: 14px; display: flex; flex-direction: column; align-items: flex-start; gap: 6px; z-index: 2; }
.title, .caption, .meta-row { max-width: calc(100% - 52px); }
.title { margin: 0; font-size: 18px; line-height: 1.25; font-weight: 800; color: #fff; text-shadow: 0 1px 6px rgba(0, 0, 0, 0.65); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.caption { margin: 0; font-size: 13px; line-height: 1.4; color: rgba(255, 255, 255, 0.92); white-space: pre-line; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.meta-row { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; font-size: 13px; }
.price { font-size: 17px; font-weight: 800; color: var(--ion-color-carrot); }
.area { display: inline-flex; align-items: center; gap: 3px; color: rgba(255, 255, 255, 0.85); }
.video-link { display: inline-flex; align-items: center; gap: 6px; padding: 7px 12px; border: 0; border-radius: 999px; background: rgba(255, 255, 255, 0.18); color: #fff; font: inherit; font-size: 13px; font-weight: 700; cursor: pointer; }
.video-link ion-icon { font-size: 18px; }
.cta { align-self: stretch; height: 44px; margin-top: 4px; border: 0; border-radius: 22px; background: var(--ion-color-carrot); color: #000; font: inherit; font-size: 15px; font-weight: 700; cursor: pointer; }

.empty { display: flex; flex-direction: column; align-items: center; justify-content: center; height: 100%; text-align: center; padding: 0 24px; box-sizing: border-box; color: var(--ion-color-medium); }
.empty h3 { margin: 8px 0 4px; color: var(--ion-text-color); }
.empty p { margin: 0 0 16px; font-size: 0.88rem; }
.empty-icon { font-size: 56px; color: var(--ion-color-carrot); opacity: 0.8; }
.skeleton-media { width: 100%; height: 100%; margin: 0; }
</style>
