<template>
  <div ref="feedEl" class="discover-feed" @scroll.passive="onFeedScroll">
    <div ref="topSentinel" class="top-sentinel"></div>
    <div class="quest-wrap" :class="{ compact }">
      <discovery-quest-chip :compact="compact" @open-sheet="questOpen = true" />
    </div>

    <template v-if="loading && posts.length === 0">
      <div class="skeleton-card" aria-hidden="true">
        <div class="sk-photo"></div>
      </div>
    </template>

    <div v-else-if="error && posts.length === 0" class="state">
      <p>{{ t('discover.feed.error') }}</p>
      <ion-button fill="outline" class="retry" @click="loadFirst">{{ t('discover.feed.retry') }}</ion-button>
    </div>

    <div v-else-if="posts.length === 0 && loadingMore" class="state"><p>{{ t('discover.feed.searching') }}</p></div>

    <div v-else-if="posts.length === 0" class="state"><p>{{ t(filtered ? 'discover.feed.noMatch' : 'discover.feed.empty') }}</p></div>

    <template v-else>
      <template v-for="(post, i) in posts" :key="post.id">
        <div class="feed-cell" :ref="(el) => trackImpression(el as Element | null, post.id)">
          <discover-post-card
            :post="post"
            :show-hint="i === 0"
            :store-logo="storeLogoFor(post.storeNames?.[0])"
            @open="openPost(post, i)"
            @why="whyPost(post, i)"
            @save="savePost"
            @share="sharePost"
          />
        </div>
        <div v-if="!isDonor && (i + 1) % AD_EVERY === 0" class="feed-ad">
          <house-ad-native-card mode="list" :slot="Math.floor(i / AD_EVERY)" />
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
import { IonButton, IonInfiniteScroll, IonInfiniteScrollContent, toastController } from '@ionic/vue'
import { Share } from '@capacitor/share'
import { useI18n } from 'vue-i18n'
import { supabase } from '@/plugins/supabaseClient'
import { ActivityLogService } from '@/services/ActivityLogService'
import { DISCOVER_PAGE_SIZE, fetchDiscoverFeed, taipeiSeed } from '@/services/DiscoverService'
import { useLoves } from '@/composables/useLoves'
import { useSavedItems } from '@/composables/useSavedItems'
import { useDiscoveryQuest } from '@/composables/useDiscoveryQuest'
import { useFeedImpressions } from '@/composables/useFeedImpressions'
import DiscoverPostCard from '@/components/discover/DiscoverPostCard.vue'
import DiscoveryQuestChip from '@/components/discover/DiscoveryQuestChip.vue'
import DiscoveryQuestSheet from '@/components/discover/DiscoveryQuestSheet.vue'
import DiscoverWhySheet from '@/components/discover/DiscoverWhySheet.vue'
import SaveProductSheet from '@/components/SaveProductSheet.vue'
import HouseAdNativeCard from '@/components/ads/HouseAdNativeCard.vue'
import { applyDiscoverFilters, hasDiscoverFilters, NO_DISCOVER_FILTERS, type DiscoverFilters } from '@/utils/discoverFilters'
import type { DiscoverPost } from '@/types/Discover'

const AD_EVERY = 6

const props = defineProps<{ isDonor: boolean; stores?: { id: string; name: string; logo_url?: string }[]; filters?: DiscoverFilters }>()

function storeLogoFor(storeName?: string): string | null {
  if (!storeName || !props.stores?.length) return null
  const needle = storeName.trim().toLowerCase()
  const match = props.stores.find((s) => s.name?.trim().toLowerCase() === needle)
  return match?.logo_url || null
}

const { t } = useI18n()
const router = useRouter()
const loves = useLoves()
const savedItems = useSavedItems()
const quest = useDiscoveryQuest()
const impressions = useFeedImpressions('discover_feed')

// Everything fetched so far; `posts` is what the active filters and sort let through.
const loaded = ref<DiscoverPost[]>([])
const filtered = computed(() => hasDiscoverFilters(props.filters ?? NO_DISCOVER_FILTERS))
const posts = computed(() => applyDiscoverFilters(loaded.value, props.filters ?? NO_DISCOVER_FILTERS))
const loading = ref(false)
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
const dwellIds = new WeakMap<Element, string>()
const observed = new Map<string, Element>()

async function loadFirst() {
  loading.value = true; error.value = false; done.value = false; page = 0; seed = taipeiSeed()
  try {
    const rows = await fetchDiscoverFeed(0, seed)
    loaded.value = rows
    loves.seed(rows)
    savedItems.seedSaved(rows.filter((r) => r.viewerSaved).map((r) => r.id))
    done.value = rows.length < DISCOVER_PAGE_SIZE
  } catch {
    error.value = true
  } finally {
    loading.value = false
  }
  await fillFiltered()
}

async function loadMore() {
  if (loadingMore.value || done.value) return
  loadingMore.value = true
  try {
    const rows = await fetchDiscoverFeed(page + 1, seed)
    page += 1
    const known = new Set(loaded.value.map((p) => p.id))
    const fresh = rows.filter((r) => !known.has(r.id))
    loaded.value = [...loaded.value, ...fresh]
    loves.seed(fresh)
    savedItems.seedSaved(fresh.filter((r) => r.viewerSaved).map((r) => r.id))
    if (rows.length < DISCOVER_PAGE_SIZE) done.value = true
  } catch {
    /* leave the list as it is; the next scroll tries again */
  } finally {
    loadingMore.value = false
  }
}

// A narrow filter can leave a loaded page with few matches: keep fetching until there is a screenful, or no more.
const FILL_MAX_PAGES = 15
async function fillFiltered() {
  if (!filtered.value) return
  for (let i = 0; i < FILL_MAX_PAGES && !done.value && !error.value && posts.value.length < DISCOVER_PAGE_SIZE; i++) {
    await loadMore()
  }
}
watch(() => props.filters, () => { void fillFiltered() }, { deep: true })

async function onInfinite(ev: CustomEvent) {
  const target = ev.target as HTMLIonInfiniteScrollElement
  try {
    await loadMore()
    await fillFiltered()
  } finally {
    target.complete()
  }
}

function onFeedScroll() {
  const el = feedEl.value
  if (!el || loadingMore.value || done.value) return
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
          quest.startDwell?.(id)
        }
      } else if (activeDwellId === id) {
        activeDwellId = null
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
function whyPost(post: DiscoverPost, position: number) {
  ActivityLogService.log('discover_why_open', { product_id: post.id, position })
  whyOf.value = post
}
function openFromWhy(post: DiscoverPost) {
  whyOf.value = null
  openPost(post, posts.value.findIndex((p) => p.id === post.id))
}

async function savePost(post: DiscoverPost) {
  const { data } = await supabase.auth.getSession()
  const user = data?.session?.user
  if (!user || user.is_anonymous === true) { router.push('/login?redirect=/search'); return }
  saving.value = post
}
async function onSaved(result: 'saved' | 'already_saved' | 'error') {
  saving.value = null
  if (result === 'saved') {
    const toast = await toastController.create({ message: t('discover.save.saved'), duration: 1800, position: 'bottom' })
    await toast.present()
  }
}

async function sharePost(post: DiscoverPost) {
  try {
    await Share.share({ title: post.name, text: `${post.name} (${t('search.status.' + post.status)})\nbit.ly/DownloadHalalFormosa` })
  } catch { /* the user closed the share sheet */ }
}

onMounted(async () => {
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
  quest.cancelDwell?.()
})

defineExpose({ reload: loadFirst })
</script>

<style scoped>
.discover-feed {
  position: relative;
  height: calc(100dvh - 216px - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px));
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
  align-items: center;
  padding-bottom: 10px;
  box-sizing: border-box;
}
.feed-ad > * { width: 100%; }
.skeleton-card { height: 100%; border-radius: 22px; overflow: hidden; }
.sk-photo { width: 100%; height: 100%; background: rgba(0, 0, 0, 0.08); animation: pulse 1.4s ease-in-out infinite; }
@keyframes pulse { 50% { opacity: 0.5; } }
@media (prefers-reduced-motion: reduce) { .sk-photo { animation: none; } }
.state { text-align: center; padding: 48px 16px; color: var(--ion-color-medium); }
</style>
