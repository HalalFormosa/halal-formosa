<template>
  <div ref="feedEl" class="discover-feed" @scroll.passive="onFeedScroll">
    <div ref="topSentinel" class="top-sentinel"></div>
    <div v-if="!guest" class="quest-wrap" :class="{ compact: compact || immersive }">
      <discovery-quest-chip :compact="compact || immersive" @open-sheet="questOpen = true" />
      <div v-if="(!compact || immersive) && overall" class="overall" :class="{ tappable: immersive }" data-testid="discover-progress" :role="immersive ? 'button' : undefined" :tabindex="immersive ? 0 : undefined" @click="immersive && explainProgress()">
        <span class="overall-bar" aria-hidden="true"><i :style="{ width: overallPct + '%' }"></i></span>
        <span class="overall-text" :title="t('discover.feed.progress', { seen: overall.seen, total: overall.total, left: Math.max(overall.total - overall.seen, 0) })">{{ immersive ? overall.seen + ' / ' + overall.total : t('discover.feed.progress', { seen: overall.seen, total: overall.total, left: Math.max(overall.total - overall.seen, 0) }) }}</span>
      </div>
    </div>

    <template v-if="loading && posts.length === 0">
      <div class="skeleton-card" aria-hidden="true">
        <div class="sk-photo"></div>
        <div class="sk-rail"><i></i><i></i><i></i></div>
        <div class="sk-text"><i class="w60"></i><i class="w90"></i><i class="w40"></i></div>
      </div>
    </template>

    <div v-else-if="error && posts.length === 0" class="state">
      <p>{{ t('discover.feed.error') }}</p>
      <ion-button fill="outline" class="retry" @click="loadFirst">{{ t('discover.feed.retry') }}</ion-button>
    </div>

    <div v-else-if="posts.length === 0" class="state"><p>{{ t(filtered() ? 'discover.feed.noMatch' : 'discover.feed.empty') }}</p></div>

    <template v-else>
      <template v-for="(post, i) in posts" :key="post.id">
        <div class="feed-cell" :ref="(el) => trackImpression(el as Element | null, post.id)">
          <discover-post-card
            :post="post"
            :show-hint="i === 0"
            :active="activeCardId === post.id"
            :store-logo="storeLogoFor(post.storeNames?.[0])"
            @open="openPost(post, i)"
            @more="openMenu(post, i)"
            @why="whyPost(post, i)"
            @save="savePost"
            @share="sharePost"
            @store="(n: string) => emit('store', n)"
            @contributor="(p: DiscoverPost) => router.push(`/contributor/${p.id}`)"
            @status="(st: string) => emit('status', st)"
          />
        </div>
        <div v-if="offerAt(i)" class="feed-cell">
          <discover-offer-card :offer="offerAt(i)!" />
        </div>
        <div v-if="eventAt(i)" class="feed-cell">
          <discover-event-card :event="eventAt(i)!" />
        </div>
        <div v-if="reelAt(i)" class="feed-cell">
          <discover-reel-card :reel="reelAt(i)!" />
        </div>
        <div v-if="!adFree && (i + 1) % AD_EVERY === 0" class="feed-ad">
          <house-ad-native-card mode="reel" pro-turns :slot="Math.floor(i / AD_EVERY)" />
        </div>
      </template>

      <ion-infinite-scroll :disabled="done" threshold="300px" @ionInfinite="onInfinite">
        <ion-infinite-scroll-content />
      </ion-infinite-scroll>
    </template>

    <discovery-quest-sheet :is-open="questOpen" :guest="guest" @dismiss="questOpen = false" />
    <discover-why-sheet :is-open="!!whyOf" :post="whyOf" @dismiss="whyOf = null" @open="openFromWhy" />
    <save-product-sheet
      v-if="saving"
      :open="!!saving"
      :product-id="saving.id"
      :product-name="saving.name"
      :product-photo="saving.photoFrontUrl"
      :barcode="saving.barcode"
      source="feed"
      @saved="onSaved"
      @dismiss="saving = null"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { IonButton, IonInfiniteScroll, IonInfiniteScrollContent, actionSheetController, alertController, toastController } from '@ionic/vue'
import { Clipboard } from '@capacitor/clipboard'
import { useI18n } from 'vue-i18n'
import { supabase } from '@/plugins/supabaseClient'
import { ActivityLogService } from '@/services/ActivityLogService'
import { DISCOVER_PAGE_SIZE, fetchDiscoverFeed, fetchDiscoverProgress, recordProductShare, taipeiSeed } from '@/services/DiscoverService'
import { shareProduct } from '@/utils/shareProduct'
import { useLoves } from '@/composables/useLoves'
import { useSavedItems } from '@/composables/useSavedItems'
import { useDiscoveryQuest } from '@/composables/useDiscoveryQuest'
import { useFeedImpressions } from '@/composables/useFeedImpressions'
import DiscoverPostCard from '@/components/discover/DiscoverPostCard.vue'
import DiscoverReelCard from '@/components/discover/DiscoverReelCard.vue'
import { useRecentReels } from '@/composables/useRecentReels'
import DiscoverEventCard from '@/components/discover/DiscoverEventCard.vue'
import { useDiscoverEvents } from '@/composables/useDiscoverEvents'
import DiscoverOfferCard from '@/components/discover/DiscoverOfferCard.vue'
import { OfferService, type FeedOffer } from '@/services/OfferService'
import DiscoveryQuestChip from '@/components/discover/DiscoveryQuestChip.vue'
import DiscoveryQuestSheet from '@/components/discover/DiscoveryQuestSheet.vue'
import DiscoverWhySheet from '@/components/discover/DiscoverWhySheet.vue'
import SaveProductSheet from '@/components/SaveProductSheet.vue'
import HouseAdNativeCard from '@/components/ads/HouseAdNativeCard.vue'
import { hasDiscoverFilters, type DiscoverFilters } from '@/utils/discoverFilters'
import type { DiscoverPost } from '@/types/Discover'

const AD_EVERY = 6
// A What's New sneak peek after the 4th product, then every 12th: never right beside an ad.
const REEL_FIRST = 4
const REEL_EVERY = 12
// An upcoming event after the 2nd product, then every 12th: never right beside a sneak peek or an ad.
const EVENT_FIRST = 2
const EVENT_EVERY = 12
// A Gold partner's offer after the 1st product, then every 12th, so it stays one swipe away.
const OFFER_EVERY = 12

const props = defineProps<{ immersive?: boolean; adFree: boolean; stores?: { id: string; name: string; logo_url?: string }[]; filters?: DiscoverFilters }>()

function storeLogoFor(storeName?: string): string | null {
  if (!storeName || !props.stores?.length) return null
  const needle = storeName.trim().toLowerCase()
  const match = props.stores.find((s) => s.name?.trim().toLowerCase() === needle)
  return match?.logo_url || null
}

const emit = defineEmits<{ (e: 'store', name: string): void; (e: 'status', status: string): void; (e: 'at-top', atTop: boolean): void }>()
const { t } = useI18n()
const router = useRouter()
const loves = useLoves()
const savedItems = useSavedItems()
const quest = useDiscoveryQuest()
const impressions = useFeedImpressions('discover_feed')

const posts = ref<DiscoverPost[]>([])
const filtered = () => !!props.filters && hasDiscoverFilters(props.filters)
const { reels, load: loadReels } = useRecentReels()
/** The reel that follows the product at this position, if any. Not while filtering: they are looking for something. */
function reelAt(i: number) {
  const n = i + 1 - REEL_FIRST
  return !filtered() && n >= 0 && n % REEL_EVERY === 0 ? reels.value[n / REEL_EVERY] : undefined
}
const { events, load: loadEvents } = useDiscoverEvents()
/** The event that follows the product at this position, if any; the soonest come first. */
function eventAt(i: number) {
  const n = i + 1 - EVENT_FIRST
  return !filtered() && n >= 0 && n % EVENT_EVERY === 0 ? events.value[n / EVENT_EVERY] : undefined
}
const offers = ref<FeedOffer[]>([])
/** The offer that follows the product at this position, if any; several take turns. */
function offerAt(i: number) {
  return !filtered() && i % OFFER_EVERY === 0 ? offers.value[(i / OFFER_EVERY) % offers.value.length] : undefined
}
async function loadOffers() {
  try { offers.value = await OfferService.getFeedOffers() } catch { /* a bonus card: the feed works without it */ }
}
const overall = ref<{ seen: number; total: number } | null>(null)
const overallPct = computed(() => (overall.value && overall.value.total > 0 ? Math.min(100, Math.round((overall.value.seen / overall.value.total) * 100)) : 0))
async function refreshOverall() { overall.value = (await fetchDiscoverProgress()) ?? overall.value }
const loading = ref(true)
const error = ref(false)
const done = ref(false)
const compact = ref(false)
const questOpen = ref(false)
const guest = ref(true)
const saving = ref<DiscoverPost | null>(null)
const whyOf = ref<DiscoverPost | null>(null)
const topSentinel = ref<HTMLElement | null>(null)
const feedEl = ref<HTMLElement | null>(null)
const loadingMore = ref(false)

let page = 0
let seed = taipeiSeed()
let sentinelObserver: IntersectionObserver | null = null
let dwellObserver: IntersectionObserver | null = null
let activeDwellId: string | null = null
// The card on screen: only it plays the slow photo motion.
const activeCardId = ref<string | null>(null)
const dwellIds = new WeakMap<Element, string>()
const observed = new Map<string, Element>()

async function loadFirst() {
  void refreshOverall()
  void loadEvents()
  void loadOffers()
  loading.value = true; error.value = false; done.value = false; page = 0; seed = taipeiSeed()
  try {
    const rows = await fetchDiscoverFeed(0, seed, props.filters)
    posts.value = rows
    loves.seed(rows)
    savedItems.seedSaved(rows.filter((r) => r.viewerSaved).map((r) => r.id))
    done.value = rows.length < DISCOVER_PAGE_SIZE
  } catch {
    error.value = true
  } finally {
    loading.value = false
  }
}

async function loadMore() {
  if (loadingMore.value || done.value) return
  loadingMore.value = true
  try {
    const rows = await fetchDiscoverFeed(page + 1, seed, props.filters, posts.value.map((p) => p.id))
    page += 1
    const known = new Set(posts.value.map((p) => p.id))
    const fresh = rows.filter((r) => !known.has(r.id))
    posts.value = [...posts.value, ...fresh]
    loves.seed(fresh)
    savedItems.seedSaved(fresh.filter((r) => r.viewerSaved).map((r) => r.id))
    if (rows.length < DISCOVER_PAGE_SIZE) done.value = true
  } catch {
    /* leave the list as it is; the next scroll tries again */
  } finally {
    loadingMore.value = false
  }
}

// Each product discovered today moves the overall counter.
watch(() => quest.progress.value.countToday, () => { void refreshOverall() })

// Filters and sort are applied by the server: a change starts the feed over from the top.
watch(() => props.filters, () => {
  feedEl.value?.scrollTo({ top: 0 })
  void loadFirst()
}, { deep: true })

async function onInfinite(ev: CustomEvent) {
  const target = ev.target as HTMLIonInfiniteScrollElement
  try {
    await loadMore()
  } finally {
    target.complete()
  }
}

function onFeedScroll() {
  const el = feedEl.value
  if (!el) return
  // pull-to-refresh is the parent's: it may only start on the first card
  emit('at-top', el.scrollTop <= 1)
  if (loadingMore.value || done.value) return
  if (el.scrollTop + el.clientHeight >= el.scrollHeight - el.clientHeight * 1.5) {
    void loadMore()
  }
}

function ensureDwellObserver() {
  if (dwellObserver || typeof IntersectionObserver === 'undefined') return
  dwellObserver = new IntersectionObserver((entries) => {
    for (const e of entries) {
      const id = dwellIds.get(e.target)
      if (!id) continue
      if (e.isIntersecting && e.intersectionRatio >= 0.6) {
        if (activeDwellId !== id) {
          activeDwellId = id
          activeCardId.value = id
          quest.startDwell?.(id)
        }
      } else if (activeDwellId === id) {
        activeDwellId = null
        activeCardId.value = null
        quest.cancelDwell?.()
      }
    }
  }, { root: feedEl.value, threshold: [0.6] })
}

function trackImpression(el: Element | null, id: string) {
  if (el) {
    if (observed.get(id) !== el) {
      observed.set(id, el)
      void impressions.observe(el, id)
      ensureDwellObserver()
      dwellIds.set(el, id)
      dwellObserver?.observe(el)
    }
  } else {
    const old = observed.get(id)
    if (old) {
      impressions.unobserve(old)
      dwellObserver?.unobserve(old)
      if (activeDwellId === id) {
        activeDwellId = null
        activeCardId.value = null
        quest.cancelDwell?.()
      }
      observed.delete(id)
    }
  }
}

function openPost(post: DiscoverPost, position: number) {
  ActivityLogService.log('discover_post_open', { product_id: post.id, position })
  router.push(`/item/${post.barcode}`)
}
async function explainProgress() {
  if (!overall.value) return
  const alert = await alertController.create({
    header: t('discover.feed.progressTitle'),
    message: t('discover.feed.progressExplain', { seen: overall.value.seen, total: overall.value.total, left: Math.max(overall.value.total - overall.value.seen, 0) }),
    buttons: [t('discover.feed.progressOk')],
  })
  await alert.present()
}
function whyPost(post: DiscoverPost, position: number) {
  ActivityLogService.log('discover_why_open', { product_id: post.id, position })
  whyOf.value = post
}
function openFromWhy(post: DiscoverPost) {
  whyOf.value = null
  openPost(post, posts.value.findIndex((p) => p.id === post.id))
}

// The ⋯ menu on a card: why the verdict, open, share, copy link, report.
async function openMenu(post: DiscoverPost, position: number) {
  const sheet = await actionSheetController.create({
    header: post.name,
    buttons: [
      { text: t('discover.post.menu.why'), handler: () => { whyPost(post, position) } },
      { text: t('discover.post.menu.goTo'), handler: () => { openPost(post, position) } },
      { text: t('discover.post.menu.share'), handler: () => { void sharePost(post) } },
      { text: t('discover.post.menu.copyLink'), handler: () => { void copyLink(post) } },
      { text: t('discover.post.menu.report'), role: 'destructive', handler: () => { void reportPost(post) } },
      { text: t('discover.post.menu.cancel'), role: 'cancel' },
    ],
  })
  await sheet.present()
}

async function copyLink(post: DiscoverPost) {
  try {
    await Clipboard.write({ string: `https://app.halalformosa.com/item/${post.barcode}` })
    const toast = await toastController.create({ message: t('discover.post.menu.linkCopied'), duration: 1600, position: 'bottom' })
    await toast.present()
  } catch { /* the page lost focus: nothing to copy to */ }
}

async function reportPost(post: DiscoverPost) {
  const { data } = await supabase.auth.getSession()
  const user = data?.session?.user
  if (!user || user.is_anonymous === true) { router.push('/login?redirect=/search'); return }
  ActivityLogService.log('product_report_click', { barcode: post.barcode, product_name: post.name })
  router.push(`/report/${post.barcode}`)
}

async function savePost(post: DiscoverPost) {
  const { data } = await supabase.auth.getSession()
  const user = data?.session?.user
  if (!user || user.is_anonymous === true) { router.push('/login?redirect=/search'); return }
  saving.value = post
}
async function onSaved(result: 'saved' | 'already_saved' | 'error') {
  const justSaved = saving.value
  saving.value = null
  if (result === 'saved') {
    if (justSaved) justSaved.saveCount = (justSaved.saveCount ?? 0) + 1
    const toast = await toastController.create({ message: t('discover.save.saved'), duration: 1800, position: 'bottom' })
    await toast.present()
  }
}

async function sharePost(post: DiscoverPost) {
  ActivityLogService.log('product_share', { barcode: post.barcode, product_name: post.name, surface: 'discover' })
  const shown = await shareProduct({
    name: post.name,
    statusLabel: t('search.status.' + post.status),
    barcode: post.barcode,
    photoUrl: post.photoFrontUrl,
    dialogTitle: t('search.details.share'),
  })
  if (!shown) return
  const count = await recordProductShare(post.id)
  if (count !== null) post.shareCount = count
}

onMounted(async () => {
  void loadReels()
  ActivityLogService.log('discover_open', {})
  const { data } = await supabase.auth.getSession()
  const user = data?.session?.user
  guest.value = !user || user.is_anonymous === true
  void quest.refresh()
  if (typeof IntersectionObserver !== 'undefined' && topSentinel.value) {
    sentinelObserver = new IntersectionObserver(([e]) => { compact.value = !e.isIntersecting })
    sentinelObserver.observe(topSentinel.value)
  }
  await loadFirst()
})

onBeforeUnmount(() => {
  sentinelObserver?.disconnect()
  dwellObserver?.disconnect()
  activeDwellId = null
        activeCardId.value = null
  quest.cancelDwell?.()
})

defineExpose({ reload: loadFirst })
</script>

<style scoped>
.discover-feed {
  position: relative;
  height: calc(100dvh - 272px - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px));
  min-height: 400px;
  padding: 0 12px;
  overflow-y: auto;
  scroll-snap-type: y mandatory;
  overscroll-behavior-y: contain;
  scrollbar-width: none;
}
.discover-feed::-webkit-scrollbar { display: none; }
.top-sentinel { height: 1px; margin-top: -1px; }
.quest-wrap { position: sticky; top: 0; z-index: 6; min-height: 0; box-sizing: border-box; padding: 6px 0 8px; }
/* Scrolled: only the small n/10 pill stays, tucked under the header on the right. */
.quest-wrap.compact { display: flex; justify-content: flex-end; align-items: flex-start; background: none; pointer-events: none; }
.quest-wrap.compact > * { pointer-events: auto; }
.feed-cell {
  height: 100%;
  scroll-snap-align: start;
  scroll-snap-stop: always;
  padding-bottom: 10px;
  box-sizing: border-box;
}
.feed-ad {
  height: 100%;
  scroll-snap-align: start;
  scroll-snap-stop: always;
  display: flex;
  align-items: stretch;
  padding-bottom: 10px;
  box-sizing: border-box;
}
.feed-ad > * { width: 100%; }
.overall { display: flex; align-items: center; gap: 8px; padding: 6px 4px 0; font-size: 12px; font-weight: 600; color: var(--ion-color-medium); }
.overall-bar { flex: 0 0 64px; height: 5px; border-radius: 3px; background: rgba(128, 128, 128, 0.25); overflow: hidden; }
.overall-bar i { display: block; height: 100%; background: var(--ion-color-carrot); border-radius: 3px; }
.overall-text { min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.skeleton-card { position: relative; height: 100%; border-radius: 22px; overflow: hidden; }
/* Mid-grey tint so it shows on both light and dark backgrounds. */
.sk-photo { width: 100%; height: 100%; background: rgba(128, 128, 128, 0.22); animation: pulse 1.4s ease-in-out infinite; }
.sk-rail { position: absolute; right: 12px; bottom: 120px; display: flex; flex-direction: column; gap: 16px; }
.sk-rail i { width: 40px; height: 40px; border-radius: 50%; background: rgba(128, 128, 128, 0.3); animation: pulse 1.4s ease-in-out infinite; }
.sk-text { position: absolute; left: 14px; right: 80px; bottom: 28px; display: flex; flex-direction: column; gap: 10px; }
.sk-text i { height: 12px; border-radius: 6px; background: rgba(128, 128, 128, 0.3); animation: pulse 1.4s ease-in-out infinite; }
.sk-text .w60 { width: 60%; } .sk-text .w90 { width: 90%; } .sk-text .w40 { width: 40%; }
@keyframes pulse { 50% { opacity: 0.5; } }
@media (prefers-reduced-motion: reduce) { .sk-photo, .sk-rail i, .sk-text i { animation: none; } }
.state { text-align: center; padding: 48px 16px; color: var(--ion-color-medium); }
</style>
<!-- Not scoped on purpose: under the full-screen Discover (see SearchView) the progress pill floats over the photo, under the controls. -->
<style>
.discover-page .skeleton-card { border-radius: 0; }
.discover-page .quest-wrap { height: 0; padding: 0; overflow: visible; }
.discover-page .quest-wrap > .quest-anchor { position: absolute; top: 58px; right: 12px; }
/* With the 10/10 pill gone, the counter takes its place. */
.discover-page .quest-wrap:not(:has(.quest-pill)) > .overall { top: 58px; }
.discover-page.discover-flush .quest-wrap:not(:has(.quest-pill)) > .overall { top: calc(58px + var(--ion-safe-area-top, 0px)) !important; }
.discover-page.discover-flush .quest-wrap > .quest-anchor { top: calc(58px + var(--ion-safe-area-top, 0px)); }
.discover-page.discover-flush .quest-wrap > .overall { top: calc(98px + var(--ion-safe-area-top, 0px)) !important; }
.discover-page .quest-wrap > .overall { cursor: pointer; pointer-events: auto; position: absolute; top: 98px; right: 12px; padding: 3px 9px; border-radius: 999px; background: rgba(0, 0, 0, 0.5); color: #fff; }
.discover-page .quest-wrap > .overall .overall-bar { display: none; }
</style>
