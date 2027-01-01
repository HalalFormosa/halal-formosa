<template>
  <ion-page>
    <ion-header :class="{ 'house-ad-top': houseAdAtTop }">
      <!-- Native (mobile) AdMob banner -->
      <div v-if="isNative && !isAdFree" id="ad-space-store" :style="adSpaceStyle(houseAdAtTop)"></div>
      <ad-remove-line space-id="ad-space-store" />
      <!-- House-ad fallback banner (web, or the real banner failed to fill /
           LevelPlay is disabled), like Explore — minus the 'product' kind,
           since this IS the product store. The feed also gets recurring
           native cards (see HouseAdNativeCard below). -->
      <HouseAdCard v-if="!isAdFree && (!isNative || failedAdSpaceId === 'ad-space-store')" variant="banner" exclude-kind="product" />

    </ion-header>

    <ion-content ref="contentRef" :scroll-y="storeMode !== 'reels'">
      <!-- ion-refresher must be a direct child of ion-content — nested
           inside the wrapper divs below, it never rendered its pulling
           icon/text even though the refresh itself still fired. -->
      <ion-refresher slot="fixed" :disabled="storeMode === 'reels' && !reelsAtTop" @ionRefresh="doRefresh($event)">
        <ion-refresher-content
            :pulling-icon="chevronDownCircleOutline"
            :pullingText="$t('search.pullToRefresh')"
            refreshingSpinner="circles"
        />
      </ion-refresher>

      <!-- Search bar + chats/cart float over the content instead of sitting
           in their own ion-toolbar — matches Product/Trip's pattern. -->
      <div :class="['header-main-actions', { 'in-reels': storeMode === 'reels', 'no-ads': isAdFree }]" slot="fixed">
        <!-- Same row as Search: search button, Reels | Marketplace switch, then chats and cart. Tapping search opens the bar over the switch. -->
        <ion-button v-if="!storeSearchOpen" fill="clear" class="classic-action-btn" data-tour="store-search" :aria-label="$t('store.searchPlaceholder')" @click="openStoreSearch">
          <ion-icon :icon="searchOutline" />
        </ion-button>
        <ion-searchbar
            v-else
            v-model="searchQuery"
            :placeholder="$t('store.searchPlaceholder')"
            :debounce="400"
            show-clear-button="focus"
            class="compact-searchbar inline-searchbar"
            data-tour="store-search"
            @ionBlur="!searchQuery && (storeSearchOpen = false)"
        />

        <div v-if="!storeSearchOpen" class="store-mode-switch" role="tablist" :aria-label="$t('marketplace.reels.switchLabel')">
          <button role="tab" type="button" :aria-selected="storeMode === 'reels'" :class="{ active: storeMode === 'reels' }" @click="setStoreMode('reels')">
            {{ $t('marketplace.reels.tab') }}
          </button>
          <button role="tab" type="button" :aria-selected="storeMode === 'marketplace'" :class="{ active: storeMode === 'marketplace' }" @click="setStoreMode('marketplace')">
            {{ $t('marketplace.reels.marketplaceTab') }}
          </button>
        </div>

        <!-- Chats live in the profile page. Reels has no cart button either, so there the profile dot covers the cart too. -->
        <div v-if="storeMode === 'marketplace'" class="right-actions-group" data-tour="store-actions">
          <ion-button @click="openCart" class="classic-action-btn cart-button">
            <ion-icon :icon="cartOutline" />
            <ion-badge v-if="cartCount > 0" color="danger" class="header-badge">{{ cartCount }}</ion-badge>
          </ion-button>
        </div>

        <rail-profile-button v-if="!storeSearchOpen" :dot="totalUnreadCount > 0 || (storeMode === 'reels' && cartCount > 0)" />
      </div>

      <div :class="['store-view-wrapper', { 'in-reels': storeMode === 'reels', 'no-ads': isAdFree }]" style="position: relative; min-height: 100%;">
        <div class="store-container">
          <!-- Test Phase Disclaimer Banner -->
          <div v-if="isUnderConstruction" class="test-phase-banner" style="margin-bottom: 0;" data-tour="store-testing">
            <ion-icon :icon="warningOutline" class="test-phase-icon" />
            <span>{{ $t('store.testPhaseDisclaimer') }}</span>
          </div>

          <MarketplaceReels v-if="storeMode === 'reels'" ref="reelsRef" @browse="setStoreMode('marketplace')" @at-top="reelsAtTop = $event" />

          <template v-if="storeMode === 'marketplace'">
          <!-- Promo Banners -->
          <div v-if="promoBanners.length > 0" class="promo-section">
            <div ref="promoScroll" class="promo-scroll">
              <div v-for="banner in promoBanners" :key="banner.id" class="promo-card" @click="handleBannerClick(banner)">
                <img :src="banner.image_url" :alt="banner.title" class="promo-image" />
                <div class="promo-overlay">
                  <h3>{{ localized(banner.title_zh, banner.title) }}</h3>
                  <p v-if="banner.subtitle">{{ banner.subtitle }}</p>
                </div>
              </div>
            </div>
          </div>

          <!-- Category pills (Background Image Style). Hidden while the whole shop is empty: every one would lead nowhere. -->
          <div v-if="!shopIsEmpty" class="category-scroll">
            <button
              v-for="cat in allCategories"
              :key="cat.id ?? 'all'"
              :class="['premium-cat-pill', { 'pill-active': selectedCategory === cat.id }]"
              @click="selectedCategory = selectedCategory === cat.id ? null : cat.id"
            >
              <span class="pill-emoji" aria-hidden="true">{{ categoryEmoji(cat) }}</span>
              <span class="pill-text">{{ localized(cat.name_zh, cat.name) }}</span>
            </button>
          </div>

          <!-- Sort & Filter Row -->
          <div class="filter-row" v-if="!shopIsEmpty && (products.length > 0 || !loading)">
            <!-- Sort Left -->
            <ion-button id="store-sort-trigger" fill="clear" size="small" class="modern-sort-button">
              {{ currentSortLabel }}
              <ion-icon :icon="chevronDownOutline" slot="end" size="small" />
            </ion-button>

            <ion-popover trigger="store-sort-trigger" size="auto" dismiss-on-select class="width-190">
              <ion-content>
                <ion-list lines="none">
                  <ion-item v-for="s in sortOptions" :key="s.value" button :detail="false" @click="sortBy = s.value"
                    :class="{ 'active-sort': sortBy === s.value }">
                    <ion-label>{{ s.label }}</ion-label>
                    <ion-icon v-if="sortBy === s.value" :icon="checkmarkOutline" slot="end" color="carrot" />
                  </ion-item>
                </ion-list>
              </ion-content>
            </ion-popover>

            <!-- Filter Right -->
            <ion-button fill="clear" size="small" class="modern-filter-button" @click="openFilter">
              <ion-icon :icon="filterOutline" slot="start" />
              {{ $t('common.filter') || $t('ui.store.filter') }}
              <ion-badge v-if="minPrice || maxPrice || stockOnly" color="carrot" class="filter-count-badge">·</ion-badge>
            </ion-button>
          </div>

          <!-- Product Grid -->
          <div class="store-grid" v-if="!loading && products.length > 0">
            <template v-for="(product, productIndex) in products" :key="product.id">
            <div
              class="store-product-card"
              @click="navigateToProduct(product.id)"
            >
              <div class="product-image-wrapper">
                <img
                  v-if="product.images && product.images.length > 0"
                  :src="product.images[0]"
                  :alt="product.name"
                  class="product-image"
                  loading="lazy"
                />
                <div v-else class="product-image-placeholder">
                  <ion-icon :icon="imageOutline" />
                </div>
                <StoreLogoBadge :src="product.merchant_stores?.logo_url" :name="product.merchant_stores?.name" />
                <ion-chip v-if="product.is_featured" color="carrot" class="featured-chip">⭐</ion-chip>
                <ion-chip v-if="product.stock_quantity <= 0" color="danger" class="stock-chip">
                  {{ $t('store.outOfStock') }}
                </ion-chip>
              </div>

              <div class="product-info">
                <p class="product-category">{{ getCategoryName(product.category_id) }}</p>
                <h4 class="product-name">{{ localized(product.name_zh, product.name) }}</h4>
                <HalalProofLabel :product="product" />
                <div v-if="product.avg_rating > 0" class="product-rating-row">
                  <span class="star-icons" v-html="renderStars(product.avg_rating)"></span>
                  <span class="rating-count">{{ product.avg_rating }}</span>
                  <span class="review-count" v-if="product.review_count > 0">({{ product.review_count }})</span>
                </div>
                <div v-if="product.merchant_stores" class="product-store-info" @click.stop="navigateToMerchant(product.store_id)">
                  <ion-icon :icon="storefrontOutline" class="store-icon" size="small" />
                  <span class="store-name-text">{{ product.merchant_stores.name }}</span>
                </div>
                <div class="product-price-row">
                  <div class="price-stack">
                    <OriginalPrice :product="product" />
                    <span class="product-price">{{ $t('store.twd') }}{{ formatPrice(product.price) }}</span>
                  </div>
                  <span class="product-sold" v-if="product.sale_count > 0">
                    {{ $t('store.sold', { count: product.sale_count }) }}
                  </span>
                </div>
              </div>
            </div>

            <!-- Recurring native sponsored card, woven into the store feed
                 every HOUSE_AD_NATIVE_INTERVAL products. -->
            <HouseAdNativeCard
                v-if="!isAdFree && (productIndex + 1) % HOUSE_AD_NATIVE_INTERVAL === 0"
                mode="store"
                pro-turns
                :slot="Math.floor(productIndex / HOUSE_AD_NATIVE_INTERVAL)"
            />
            </template>
          </div>

          <!-- Skeleton loader -->
          <div class="store-grid" v-if="loading">
            <div v-for="n in 6" :key="n" class="store-product-card skeleton-card">
              <ion-skeleton-text animated class="product-image-skeleton" />
              <div class="product-info">
                <ion-skeleton-text animated style="width: 40%; height: 12px;" />
                <ion-skeleton-text animated style="width: 80%; height: 16px; margin-top: 6px;" />
                <ion-skeleton-text animated style="width: 50%; height: 14px; margin-top: 6px;" />
              </div>
            </div>
          </div>

          <!-- Nothing listed at all: shops, pre-orders and "Sell with us" -->
          <StoreEmptyShop v-if="shopIsEmpty" />

          <!-- A search or filter without results, or a failed load -->
          <div v-else-if="!loading && products.length === 0" class="empty-state" data-testid="store-no-results">
            <ion-icon :icon="loadFailed ? cloudOfflineOutline : searchOutline" class="empty-icon" />
            <template v-if="loadFailed">
              <p>{{ $t('marketplace.noResults.loadFailed') }}</p>
              <ion-button fill="outline" color="carrot" class="empty-action" @click="fetchProducts(true)">{{ $t('marketplace.noResults.tryAgain') }}</ion-button>
            </template>
            <template v-else>
              <p>{{ $t('marketplace.noResults.title') }}</p>
              <ion-button fill="outline" color="carrot" class="empty-action" data-testid="store-clear-filters" @click="clearSearchAndFilters">{{ $t('marketplace.noResults.clear') }}</ion-button>
            </template>
          </div>

          <!-- Infinite scroll -->
          <ion-infinite-scroll @ionInfinite="loadMore($event)" :disabled="noMore">
            <ion-infinite-scroll-content :loading-text="$t('store.loadingMore')" />
          </ion-infinite-scroll>
          </template>
        </div>
      </div>

      <!-- Admin FAB: must be a direct child of ion-content for slot="fixed"
           to actually pin it to the viewport — nested inside the scrolling
           wrapper divs above, the slot assignment silently no-ops (native
           shadow DOM only slots direct light-DOM children) and it scrolls
           with the grid instead of staying put like Search/Explore's FABs. -->
      <ion-fab v-if="isAdmin || sellerStores.length" vertical="bottom" horizontal="end" slot="fixed" class="admin-add-fab">
        <ion-fab-button color="carrot" :aria-label="$t('addProduct.title')" @click="navigateToAddProduct">
          <ion-icon :icon="addOutline" />
        </ion-fab-button>
      </ion-fab>

      <!-- Results-count pill: lives inside ion-content (slot="fixed") so it
           floats over the product grid instead of reserving its own footer
           row, matching SearchView's frosted-glass results pill. -->
      <div v-if="totalCount > 0 && storeMode === 'marketplace'" class="footer-count" slot="fixed">
        <small>
          {{ $t('store.showingResults', { count: products.length, total: totalCount }) }}
        </small>
      </div>

      <!-- First-open tutorial for this tab (new installs, and after Replay tutorial) -->
      <TabTour tab="store" :steps="storeTourSteps" :ready="storeTourReady" />
    </ion-content>

    <!-- Cart Modal -->
    <ion-modal :is-open="cartOpen" @didDismiss="cartOpen = false" :initial-breakpoint="0.5" :breakpoints="[0, 0.5, 0.85]">
      <ion-header>
        <ion-toolbar>
          <ion-title>{{ $t('store.cart') }} ({{ cartCount }})</ion-title>
          <ion-buttons slot="end">
            <ion-button @click="cartOpen = false">
              <ion-icon :icon="closeOutline" />
            </ion-button>
          </ion-buttons>
        </ion-toolbar>
      </ion-header>
      <ion-content class="cart-content">
        <div v-if="cartItems.length === 0" class="empty-state">
          <ion-icon :icon="cartOutline" class="empty-icon" />
          <p>{{ $t('store.cartEmpty') }}</p>
        </div>
        <ion-list v-else>
          <ion-item v-for="item in cartItems" :key="cartLineKey(item)" class="cart-item">
            <ion-thumbnail slot="start">
              <img :src="item.image || '/favicon-32x32.png'" :alt="item.name" />
            </ion-thumbnail>
            <ion-label>
              <h3>{{ item.name }}<template v-if="item.size"> ({{ item.size }})</template></h3>
              <p>{{ $t('store.twd') }}{{ formatPrice(item.price) }} × {{ item.quantity }}</p>
            </ion-label>
            <ion-buttons slot="end">
              <ion-button @click="updateQty(item.productId, item.quantity - 1, item.size)" fill="clear" size="small">
                <ion-icon :icon="removeCircleOutline" />
              </ion-button>
              <span class="qty-label">{{ item.quantity }}</span>
              <ion-button @click="updateQty(item.productId, item.quantity + 1, item.size)" fill="clear" size="small">
                <ion-icon :icon="addCircleOutline" />
              </ion-button>
            </ion-buttons>
          </ion-item>
        </ion-list>

        <div v-if="cartItems.length > 0" class="cart-footer-section">
          <div class="cart-total-row">
            <span>{{ $t('store.cartTotal') }}</span>
            <span class="cart-total-price">{{ $t('store.twd') }}{{ formatPrice(cartTotal) }}</span>
          </div>
          <ion-button expand="block" color="carrot" class="checkout-button" @click="goCheckout">
            {{ $t('store.checkout') }}
          </ion-button>
        </div>
      </ion-content>
    </ion-modal>

    <!-- Advanced Filter Modal -->
    <ion-modal :is-open="filterOpen" @didDismiss="filterOpen = false" :initial-breakpoint="0.45" :breakpoints="[0, 0.45, 0.7]">
      <ion-header class="ion-no-border">
        <ion-toolbar>
          <ion-title>{{ $t('common.filter') || $t('ui.store.filter') }}</ion-title>
          <ion-buttons slot="end">
            <ion-button @click="resetFilters" color="carrot" class="modal-reset-btn">
              {{ $t('common.reset') || $t('ui.store.reset') }}
            </ion-button>
            <ion-button @click="filterOpen = false">
              <ion-icon :icon="closeOutline" />
            </ion-button>
          </ion-buttons>
        </ion-toolbar>
      </ion-header>
      <ion-content class="ion-padding filter-modal-content">
        <div class="filter-section">
          <h3 class="filter-section-title">{{ $t('store.priceRange') || $t('ui.store.priceRangeTwd') }}</h3>
          <div class="price-input-group">
            <div class="price-input-container">
              <span class="price-symbol">$</span>
              <ion-input 
                type="number" 
                v-model="tempMinPrice" 
                :placeholder="$t('ui.store.min')" 
                class="premium-price-input" 
              />
            </div>
            <div class="price-dash"></div>
            <div class="price-input-container">
              <span class="price-symbol">$</span>
              <ion-input 
                type="number" 
                v-model="tempMaxPrice" 
                :placeholder="$t('ui.store.max')" 
                class="premium-price-input" 
              />
            </div>
          </div>
        </div>

        <div class="filter-section">
          <ion-item lines="none" class="stock-toggle-card">
            <ion-label>
              <h3>{{ $t('store.inStockOnly') || $t('ui.store.inStockOnly') }}</h3>
              <p>{{ $t('store.hideOutOfStock') || $t('ui.store.showOnlyProductsCurrentlyAvailable') }}</p>
            </ion-label>
            <ion-toggle v-model="tempStockOnly" color="carrot" slot="end" />
          </ion-item>
        </div>

        <div class="modal-action-row">
          <ion-button expand="block" color="carrot" class="premium-apply-btn" @click="applyFilters">
            {{ $t('common.apply') || $t('ui.store.applyFilters') }}
          </ion-button>
        </div>
      </ion-content>
    </ion-modal>


  </ion-page>
</template>

<script setup lang="ts">
import AdRemoveLine from '@/components/ads/AdRemoveLine.vue'
import { ref, computed, onMounted, watch, onBeforeUnmount, nextTick } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import {
  IonPage, IonHeader, IonContent, IonToolbar, IonButtons, IonButton, IonIcon,
  IonSearchbar, IonChip, IonSkeletonText, IonInfiniteScroll, IonInfiniteScrollContent,
  IonFab, IonFabButton, IonRefresher, IonRefresherContent, IonTitle,
  IonPopover, IonList, IonItem, IonLabel, IonModal, IonThumbnail, IonBadge,
  IonInput, IonToggle, onIonViewWillEnter, onIonViewDidEnter
} from '@ionic/vue'
import { Capacitor } from '@capacitor/core'
import HouseAdCard from '@/components/ads/HouseAdCard.vue'
import TabTour, { type TabTourStepDef } from '@/components/tour/TabTour.vue'
import { useTabTourReady } from '@/composables/useTabTourReady'
import HouseAdNativeCard from '@/components/ads/HouseAdNativeCard.vue'
import { failedAdSpaceId, useHouseAdAtTop, adSpaceStyle } from '@/composables/useAdFallback'
import { isAdFree } from '@/composables/useSubscriptionStatus'
import { scheduleBannerUpdate } from '@/plugins/admob'
import {
  cloudOfflineOutline, searchOutline, cartOutline, constructOutline,
  chevronDownOutline, checkmarkOutline, filterOutline, imageOutline,
  closeOutline, storefrontOutline, addOutline, removeCircleOutline, addCircleOutline,
  warningOutline, chevronDownCircleOutline
} from 'ionicons/icons'
import RailProfileButton from '@/components/discover/RailProfileButton.vue'
import MarketplaceReels from '@/components/store/MarketplaceReels.vue'
import HalalProofLabel from '@/components/store/HalalProofLabel.vue'
import StoreLogoBadge from '@/components/store/StoreLogoBadge.vue'
import OriginalPrice from '@/components/store/OriginalPrice.vue'
import StoreEmptyShop from '@/components/store/StoreEmptyShop.vue'
import { supabase } from '@/plugins/supabaseClient'
import { notifyFetchError } from '@/utils/offlineFeedback'
import { isAdmin } from '@/composables/userProfile'
import { useSellerStores } from '@/composables/useSellerStores'
import { useStoreCart, cartLineKey } from '@/composables/useStoreCart'
import { useStoreChat } from '@/composables/useStoreChat'
import { ActivityLogService } from '@/services/ActivityLogService'
import { delayForHuman } from '@/utils/interactionShield'
import { useRecaptcha } from '@/composables/useRecaptcha'

const { t, locale } = useI18n()
const router = useRouter()
const route = useRoute()
const { items: cartItems, cartCount, cartTotal, updateQty } = useStoreCart()
const { totalUnreadCount, initGlobalUnreadSubscription } = useStoreChat()
const { execute: executeRecaptcha, isCaptchaEnabled } = useRecaptcha()

// State
const isNative = ref(Capacitor.isNativePlatform())
const houseAdAtTop = useHouseAdAtTop('ad-space-store', isAdFree)

onIonViewDidEnter(() => {
  scheduleBannerUpdate()
  reelsRef.value?.fitHeight()
})

const isUnderConstruction = computed(() => import.meta.env.VITE_STORE_UNDER_CONSTRUCTION === 'true')

const { stores: sellerStores, loadStores: loadSellerStores } = useSellerStores()

// Reels | Marketplace switch. Marketplace stays the default until Reels has posts; the choice is remembered.
const STORE_MODE_KEY = 'hf_store_mode'
const storeMode = ref<'reels' | 'marketplace'>(localStorage.getItem(STORE_MODE_KEY) === 'reels' ? 'reels' : 'marketplace')
const reelsRef = ref<InstanceType<typeof MarketplaceReels> | null>(null)
const contentRef = ref<any>(null)
// Reels scrolls inside itself, so pull-to-refresh is only allowed while it shows the first post.
const reelsAtTop = ref(true)
// Search sits behind a button, like Search's Discover | Browse row; searching always shows the Marketplace.
const storeSearchOpen = ref(false)
const openStoreSearch = async () => {
  storeSearchOpen.value = true
  setStoreMode('marketplace')
  await nextTick()
  ;(document.querySelector('.header-main-actions ion-searchbar') as any)?.setFocus?.()
}
function setStoreMode(mode: 'reels' | 'marketplace') {
  if (storeMode.value === mode) return
  storeMode.value = mode
  reelsAtTop.value = true
  if (mode === 'reels') contentRef.value?.$el?.scrollToTop?.(0)
  localStorage.setItem(STORE_MODE_KEY, mode)
  ActivityLogService.log('store_mode_switch', { mode })
}
const promoScroll = ref<HTMLElement | null>(null)
let autoScrollInterval: any = null
const loading = ref(true)
const products = ref<any[]>([])
// How often a native sponsored card appears in the store product feed
// (every Nth product), replacing the old fixed top-banner house-ad
// fallback on this view.
const HOUSE_AD_NATIVE_INTERVAL = 6
const categories = ref<any[]>([])
const promoBanners = ref<any[]>([])
const searchQuery = ref('')
const selectedCategory = ref<number | null>(null)
const sortBy = ref('popular')
const cartOpen = ref(false)

// First-open tutorial. The first step points at the testing banner; when the banner is switched
// off (store live) its target never appears and the step is skipped quietly.
const storeTourSteps: TabTourStepDef[] = [
  { selector: '[data-tour="store-testing"]', title: 'tabTour.store.testingTitle', body: 'tabTour.store.testingBody' },
  { selector: '[data-tour="store-search"]', title: 'tabTour.store.searchTitle', body: 'tabTour.store.searchBody' },
  { selector: '[data-tour="store-actions"]', title: 'tabTour.store.actionsTitle', body: 'tabTour.store.actionsBody' },
]
const storeTourReady = useTabTourReady(cartOpen)
const totalCount = ref(0)
const noMore = ref(false)
const PAGE_SIZE = 20

// Empty results mean different things: nothing is listed at all, nothing matches, or the load failed.
// The filters are remembered from the request, not read live, so the text never runs ahead of the results.
const resultsFiltered = ref(false)
const loadFailed = ref(false)
const shopIsEmpty = computed(() => !loading.value && products.value.length === 0 && !resultsFiltered.value && !loadFailed.value)

// Advanced Filters
const minPrice = ref<number | null>(null)
const maxPrice = ref<number | null>(null)
const stockOnly = ref(false)
const filterOpen = ref(false)
const tempMinPrice = ref<number | null>(null)
const tempMaxPrice = ref<number | null>(null)
const tempStockOnly = ref(false)

const sortOptions = computed(() => [
  { value: 'popular', label: t('store.sortRelevance') },
  { value: 'recent', label: t('store.sortRecent') },
  { value: 'top_sale', label: t('store.sortTopSale') },
  { value: 'top_rated', label: t('store.sortTopRated') },
  { value: 'price_desc', label: t('store.sortPriceDesc') },
  { value: 'price_asc', label: t('store.sortPriceAsc') }
])

const currentSortLabel = computed(() => {
  const opt = sortOptions.value.find(s => s.value === sortBy.value)
  return opt?.label || t('store.sortRelevance')
})

const allCategories = computed(() => {
  return [
    { 
      id: null, 
      name: t('store.allCategories'), 
      name_zh: null, 
      image_url: 'https://images.unsplash.com/photo-1604719312566-8912e9227c6a?auto=format&fit=crop&w=150&q=80' 
    }, 
    ...categories.value
  ]
})

function getCategoryName(catId: number | null) {
  const cat = categories.value.find((c: any) => c.id === catId)
  return cat ? localized(cat.name_zh, cat.name) : ''
}

function localized(zh: string | null | undefined, en: string | null | undefined): string {
  if (locale.value === 'zh') return zh || en || ''
  return en || zh || ''
}

function formatPrice(price: number) {
  return Number(price).toLocaleString()
}

function renderStars(rating: number): string {
  const full = Math.floor(rating)
  const half = rating - full >= 0.3 && rating - full < 0.8 ? 1 : 0
  const empty = 5 - full - half
  let html = ''
  for (let i = 0; i < full; i++) html += '★'
  if (half) html += '★'  // show as full for simplicity
  for (let i = 0; i < empty; i++) html += '☆'
  return html
}

function openCart() {
  cartOpen.value = true
  ActivityLogService.log('store_cart_open')
}

/** Chips look like Explore's quick filters: an emoji and the name. */
const CATEGORY_EMOJI: [RegExp, string][] = [
  [/spice|sauce/i, '🌶️'], [/bever|drink/i, '🥤'], [/snack/i, '🍿'], [/apparel|cloth|fashion/i, '👕'],
  [/health|beauty/i, '🧴'], [/gift|hamper/i, '🎁'], [/food/i, '🍱'],
]
function categoryEmoji(cat: { id: number | null; name?: string | null }) {
  if (cat.id === null) return '🛍️'
  return CATEGORY_EMOJI.find(([re]) => re.test(cat.name || ''))?.[1] ?? '🏷️'
}

// The profile page opens the cart through /store?cart=1.
watch(() => [route.path, route.query.cart], ([path, cart]) => {
  if (path !== '/store' || !cart) return
  openCart()
  router.replace('/store')
}, { immediate: true })

function goCheckout() {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  cartOpen.value = false
  ActivityLogService.log('store_checkout_click')
  router.push('/store/checkout')
}

function handleBannerClick(banner: any) {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  ActivityLogService.log('store_banner_click', { banner_id: banner.id, title: banner.title })
  if (banner.link_type === 'product' && banner.link_value) {
    router.push(`/store/product/${banner.link_value}`)
  } else if (banner.link_type === 'category' && banner.link_value) {
    selectedCategory.value = Number(banner.link_value)
  }
}

function navigateToProduct(id: string) {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  ActivityLogService.log('store_product_click', { product_id: id })
  router.push(`/store/product/${id}`)
}

function navigateToMerchant(id: string) {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  router.push(`/store/merchant/${id}`)
}

function navigateToAddProduct() {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  router.push('/merchant/store/product/add')
}

function openFilter() {
  tempMinPrice.value = minPrice.value
  tempMaxPrice.value = maxPrice.value
  tempStockOnly.value = stockOnly.value
  filterOpen.value = true
}

function applyFilters() {
  minPrice.value = tempMinPrice.value
  maxPrice.value = tempMaxPrice.value
  stockOnly.value = tempStockOnly.value
  filterOpen.value = false
}

/** From the "no matches" screen: back to every product. */
function clearSearchAndFilters() {
  searchQuery.value = ''
  storeSearchOpen.value = false
  selectedCategory.value = null
  minPrice.value = null
  maxPrice.value = null
  stockOnly.value = false
}

function resetFilters() {
  tempMinPrice.value = null
  tempMaxPrice.value = null
  tempStockOnly.value = false
}

async function fetchCategories() {
  const { data } = await supabase
    .from('store_product_categories')
    .select('*')
    .eq('is_active', true)
    .order('sort_order')
  // Deduplicate by name (in case seed ran multiple times)
  const seen = new Set<string>()
  categories.value = (data || []).filter((c: any) => {
    if (seen.has(c.name)) return false
    seen.add(c.name)
    return true
  })
}

async function fetchBanners() {
  const now = new Date().toISOString()
  const { data } = await supabase
    .from('store_promo_banners')
    .select('*')
    .eq('is_active', true)
    .or(`starts_at.is.null,starts_at.lte.${now}`)
    .or(`ends_at.is.null,ends_at.gte.${now}`)
    .order('sort_order')
  promoBanners.value = data || []
}

function buildQuery(from: number, to: number) {
  let query = supabase
    .from('store_products')
    .select('*, merchant_stores(name, logo_url)', { count: 'exact' })
    .eq('is_active', true)

  if (selectedCategory.value) {
    query = query.eq('category_id', selectedCategory.value)
  }

  if (searchQuery.value.trim()) {
    const q = `%${searchQuery.value.trim()}%`
    query = query.or(`name.ilike.${q},name_zh.ilike.${q},tags.cs.{${searchQuery.value.trim()}}`)
  }

  if (minPrice.value !== null) {
    query = query.gte('price', minPrice.value)
  }
  if (maxPrice.value !== null) {
    query = query.lte('price', maxPrice.value)
  }
  if (stockOnly.value) {
    query = query.gt('stock_quantity', 0)
  }

  // Sort
  switch (sortBy.value) {
    case 'recent':
      query = query.order('created_at', { ascending: false })
      break
    case 'price_asc':
      query = query.order('price', { ascending: true })
      break
    case 'price_desc':
      query = query.order('price', { ascending: false })
      break
    case 'top_sale':
      query = query.order('sale_count', { ascending: false }).order('view_count', { ascending: false })
      break
    case 'top_rated':
      query = query.order('avg_rating', { ascending: false }).order('review_count', { ascending: false })
      break
    case 'trending':
      // Fallback to view_count desc for now; proper trending via RPC later
      query = query.order('view_count', { ascending: false })
      break
    case 'popular':
    default:
      query = query.order('sale_count', { ascending: false })
      break
  }

  query = query.range(from, to)
  return query
}

let latestFetch = 0
async function fetchProducts(reset = true, silent = false) {
  const mine = ++latestFetch
  if (!silent) loading.value = true
  if (reset && !silent) {
    products.value = []
    noMore.value = false
  }

  const from = reset ? 0 : products.value.length
  const to = from + PAGE_SIZE - 1
  const filtered = !!(selectedCategory.value || searchQuery.value.trim() || minPrice.value !== null || maxPrice.value !== null || stockOnly.value)

  const { data, count, error } = await buildQuery(from, to)
  // A newer search or filter has started: its answer is the one to show.
  if (mine !== latestFetch) return

  if (!error && data) {
    resultsFiltered.value = filtered
    loadFailed.value = false
    if (reset) {
      products.value = data
    } else {
      products.value.push(...data)
    }
    totalCount.value = count || 0
    if (products.value.length >= totalCount.value) {
      noMore.value = true
    }
  } else if (error) {
    notifyFetchError(error)
    loadFailed.value = products.value.length === 0
    // Stop infinite scroll from hammering a dead connection — doRefresh resets
    // noMore back to false once the user pulls to refresh.
    if (!reset) noMore.value = true
  }
  // Also after a silent refresh: it may have replaced a load that was showing the skeleton.
  loading.value = false
}

async function loadMore(event: any) {
  try {
    await fetchProducts(false)
  } finally {
    event.target.complete()
  }
}

async function doRefresh(event: any) {
  if (storeMode.value === 'reels') {
    await reelsRef.value?.refresh()
    event.target.complete()
    return
  }
  stopAutoScroll()
  await Promise.all([fetchProducts(true, false), fetchCategories(), fetchBanners()])
  startAutoScroll()
  event.target.complete()
}

function startAutoScroll() {
  if (autoScrollInterval) stopAutoScroll()
  if (promoBanners.value.length <= 1) return

  autoScrollInterval = setInterval(() => {
    if (!promoScroll.value) return
    const el = promoScroll.value
    const maxScroll = el.scrollWidth - el.clientWidth
    
    // If we're at or very near the end, loop back to start
    if (el.scrollLeft >= maxScroll - 5) {
      el.scrollTo({ left: 0, behavior: 'smooth' })
    } else {
      // Find the card width + gap. Each card is min 280px + 12px gap. 
      // Using clientWidth of first child for accuracy.
      const firstChild = el.children[0] as HTMLElement
      const step = firstChild ? (firstChild.offsetWidth + 12) : 300
      el.scrollTo({ left: el.scrollLeft + step, behavior: 'smooth' })
    }
  }, 5000)
}

function stopAutoScroll() {
  if (autoScrollInterval) {
    clearInterval(autoScrollInterval)
    autoScrollInterval = null
  }
}

// Watch filters
watch(searchQuery, async (newVal) => {
  const trimmed = newVal.trim()
  if (trimmed.length > 1) {
    // Execute reCAPTCHA invisibly. A failed token is never proof of a bot,
    // so fall through and let the server decide.
    let captchaToken = 'disabled';
    if (isCaptchaEnabled) {
      try {
        captchaToken = await executeRecaptcha('store');
      } catch (e) {
        console.warn('reCAPTCHA token unavailable in store:', e);
        captchaToken = 'none';
      }
    }
    (window as any)._recaptchaToken = captchaToken;

    // Organic randomized human delay
    await delayForHuman();

    ActivityLogService.log('store_search', { query: newVal })
  }
  fetchProducts(true, false)
})

watch(selectedCategory, (newVal) => {
  if (newVal) {
    ActivityLogService.log('store_filter_category', { category_id: newVal })
  }
  fetchProducts(true, false)
})

watch([sortBy, minPrice, maxPrice, stockOnly], () => {
  fetchProducts(true, false)
})

onMounted(async () => {
  ActivityLogService.log('store_page_open')
  initGlobalUnreadSubscription()
  loadSellerStores().catch(() => {})
  await Promise.all([fetchCategories(), fetchBanners(), fetchProducts(true, false)])
  startAutoScroll()
})

onIonViewWillEnter(() => {
  // Silently refresh products to pick up changes like review counts
  fetchProducts(true, true)
  // A seller approved while the app was open gets the add button without a restart.
  loadSellerStores().catch(() => {})
})

onBeforeUnmount(() => {
  stopAutoScroll()
})
</script>

<style scoped>
.admin-add-fab {
  bottom: var(--floating-tab-bar-clearance);
}

/* Clears the floating search bar (slot="fixed" in the template) instead
   of content starting right underneath it. */
.store-view-wrapper {
  padding-top: 78px;
}

/* Floats over the store content (slot="fixed" in the template) instead of
   sitting in its own ion-toolbar — matches Product/Trip's search bar. */
.header-main-actions {
  position: absolute;
  top: 10px;
  left: 16px;
  right: 16px;
  z-index: 5;
  display: flex;
  align-items: center;
  gap: 8px;
}

.inline-searchbar {
  flex: 1;
  min-width: 0;
}

.classic-action-btn {
  /* !important + min/max on all four needed: iOS mode's own ion-button
     internal padding/min-height (different from md/Android) otherwise
     wins over a plain height/width here, making the button render a
     different size on iPhone than on Android. */
  height: 44px !important;
  width: 44px !important;
  min-width: 44px !important;
  max-width: 44px !important;
  min-height: 44px !important;
  max-height: 44px !important;
  margin: 0;
  --color: var(--ion-color-dark);
  /* !important needed: ion-button's fill="clear" sets --background:
     transparent via its own .button-clear class at higher specificity
     than a plain class selector here. Frosted-glass tint (not the
     opaque --card-bg) to match the see-through searchbar next to it. */
  --background: rgba(255, 255, 255, 0.65) !important;
  --border-radius: var(--radius-md);
  border: 1px solid var(--card-border);
  border-radius: var(--radius-md);
  box-shadow: var(--card-shadow);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  position: relative;
  font-weight: 700;
  text-transform: none;
}

.ion-palette-dark .classic-action-btn {
  --background: rgba(20, 20, 22, 0.65) !important;
}

.classic-action-btn ion-icon {
  font-size: 24px;
  color: var(--ion-color-dark);
}

.right-actions-group {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}


.cat-chip-skeleton {
  padding: 8px 0;
}

.cat-chip-skeleton {
  padding: 8px 0;
}

.modern-sort-button {
  --border-radius: var(--radius-xl);
  --padding-start: 12px;
  --padding-end: 12px;
  font-size: 0.8rem;
  font-weight: 600;
  text-transform: none;
  --color: var(--ion-text-color);
}

.cart-button {
  position: relative;
}

.header-badge {
  position: absolute;
  top: -2px;
  right: -2px;
  font-size: 10px;
  min-width: 18px;
  height: 18px;
  border-radius: 10px;
  padding: 0 4px;
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 2px solid var(--ion-background-color);
  box-shadow: 0 2px 4px rgba(255, 0, 0, 0.2);
  z-index: 10;
}



/* Promo Banners */
.promo-section {
  padding: 12px 0 4px;
}

.promo-scroll {
  display: flex;
  gap: 12px;
  overflow-x: auto;
  padding: 0 16px;
  scroll-snap-type: x mandatory;
  scroll-padding: 0 16px;
  -webkit-overflow-scrolling: touch;
}

.promo-scroll::-webkit-scrollbar {
  display: none;
}

.promo-card {
  position: relative;
  min-width: 280px;
  max-width: 320px;
  border-radius: var(--radius-lg);
  overflow: hidden;
  scroll-snap-align: start;
  flex-shrink: 0;
  cursor: pointer;
  box-shadow: var(--card-shadow);
  border: 1px solid var(--card-border);
  transition: transform 0.2s ease, box-shadow 0.2s ease;
}

.promo-card:active {
  transform: scale(0.98);
  box-shadow: var(--card-shadow-hover);
}

.promo-image {
  width: 100%;
  height: 150px;
  object-fit: cover;
  display: block;
}

.promo-overlay {
  position: absolute;
  bottom: 0;
  left: 0;
  right: 0;
  padding: 16px;
  background: linear-gradient(transparent, rgba(0, 0, 0, 0.75));
  color: #fff;
}

.promo-overlay h3 {
  margin: 0;
  font-size: 1.05rem;
  font-weight: 800;
  letter-spacing: -0.01em;
  line-height: 1.25;
}

.promo-overlay p {
  margin: 4px 0 0;
  font-size: 0.8rem;
  opacity: 0.92;
  font-weight: 500;
}

/* Category pills — cohesive capsule pill-nav, same surface language as the
   floating tab bar and header chip buttons */
.category-scroll {
  display: flex;
  gap: 10px;
  overflow-x: auto;
  padding: 12px 16px;
  -webkit-overflow-scrolling: touch;
  background: var(--card-inner-bg);
  margin: 0 16px;
  border-radius: var(--radius-xl);
  border: 1px solid var(--card-border);
  box-shadow: var(--card-shadow);
}

.category-scroll::-webkit-scrollbar {
  display: none;
}

.premium-cat-pill {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0 16px;
  height: 42px;
  min-width: 80px;
  border-radius: var(--radius-lg);
  border: 1.5px solid transparent;
  background-size: cover;
  background-position: center;
  position: relative;
  overflow: hidden;
  color: #ffffff;
  flex-shrink: 0;
  cursor: pointer;
  transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
  -webkit-tap-highlight-color: transparent;
}

.premium-cat-pill::before {
  content: '';
  position: absolute;
  top: 0; left: 0; right: 0; bottom: 0;
  background: rgba(0, 0, 0, 0.45);
  transition: background 0.3s ease;
  z-index: 1;
}

.premium-cat-pill:active {
  transform: scale(0.95);
}

.pill-text {
  position: relative;
  z-index: 2;
  font-size: 0.83rem;
  font-weight: 700;
  white-space: nowrap;
  letter-spacing: 0.01em;
  text-shadow: 0 1px 3px rgba(0, 0, 0, 0.5);
}

.pill-active {
  border-color: var(--ion-color-carrot) !important;
  box-shadow: 0 0 0 3px rgba(var(--ion-color-carrot-rgb), 0.18);
  transform: translateY(-1px);
}

.pill-active::before {
  background: rgba(var(--ion-color-carrot-rgb), 0.32);
}

.ion-palette-dark .category-scroll {
  background: var(--card-inner-bg);
}

/* Filter Row */
.filter-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 4px 16px 8px;
}

.modern-filter-button {
  --border-radius: var(--radius-xl);
  font-size: 0.8rem;
  font-weight: 500;
  text-transform: none;
  --color: var(--ion-text-color);
  position: relative;
}

.filter-count-badge {
  position: absolute;
  top: -2px;
  right: -2px;
  min-width: 6px;
  height: 6px;
  border-radius: 50%;
  padding: 0;
  margin: 0;
}

.filter-modal-content {
  --background: var(--ion-background-color);
}

.modal-reset-btn {
  font-weight: 700;
  font-size: 0.8rem;
  letter-spacing: 0.05em;
}

.filter-section {
  margin-bottom: 24px;
}

.filter-section-title {
  font-size: 0.95rem;
  font-weight: 700;
  color: var(--ion-text-color);
  margin-bottom: 12px;
}

.price-input-group {
  display: flex;
  align-items: center;
  gap: 16px;
  width: 100%;
}

.price-input-container {
  flex: 1;
  display: flex;
  align-items: center;
  background: var(--ion-color-step-100, #f8f9fa);
  border-radius: 12px;
  padding: 0 12px;
  height: 50px;
  border: 1px solid var(--ion-color-step-200, transparent);
  transition: all 0.2s ease;
}

.price-input-container:focus-within {
  border-color: var(--ion-color-carrot);
}

.price-symbol {
  color: var(--ion-color-medium);
  font-weight: 600;
  margin-right: 4px;
}

.premium-price-input {
  --padding-start: 4px;
  --placeholder-color: var(--ion-color-step-400, #999);
  --placeholder-opacity: 0.6;
  font-weight: 600;
  --color: var(--ion-text-color);
  color: var(--ion-text-color);
}

.price-dash {
  width: 12px;
  height: 2px;
  background: var(--ion-color-step-300, #ccc);
  flex-shrink: 0;
}

.stock-toggle-card {
  --background: var(--ion-color-step-100, #f8f9fa);
  --padding-start: 16px;
  --padding-end: 16px;
  --inner-padding-end: 0;
  border-radius: 16px;
  margin: 0;
  min-height: 80px;
}

.stock-toggle-card h3 {
  font-size: 1rem;
  font-weight: 600;
  margin: 0;
}

.stock-toggle-card p {
  font-size: 0.82rem;
  color: var(--ion-color-medium);
  margin: 4px 0 0;
}

.modal-action-row {
  margin-top: 32px;
}

.premium-apply-btn {
  --border-radius: 14px;
  --box-shadow: 0 4px 12px rgba(255, 126, 0, 0.25);
  font-weight: 700;
  height: 52px;
  font-size: 1rem;
}

.ion-palette-dark .price-input-container,
.ion-palette-dark .stock-toggle-card {
  background: var(--ion-color-step-150, #262626) !important;
  --background: var(--ion-color-step-150, #262626) !important;
}

/* Product Grid */
.store-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 12px;
  padding: 12px;
}

@media (min-width: 480px) {
  .store-grid {
    grid-template-columns: repeat(auto-fill, minmax(160px, 1fr));
    gap: 16px;
    padding: 16px;
  }
}

@media (min-width: 768px) {
  .store-grid {
    grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
    gap: 24px;
    padding: 16px 24px 40px;
  }
}

.store-product-card {
  background: var(--card-bg);
  border-radius: var(--radius-lg);
  overflow: hidden;
  cursor: pointer;
  transition: transform 0.2s ease, box-shadow 0.2s ease;
  box-shadow: var(--card-shadow);
  border: 1px solid var(--card-border);
  height: 100%;
  display: flex;
  flex-direction: column;
}

.store-product-card:active {
  transform: scale(0.97);
  box-shadow: var(--card-shadow-hover);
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

.product-image-placeholder {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 48px;
  color: var(--ion-color-medium);
}

.featured-chip {
  position: absolute;
  top: 8px;
  right: 8px;
  font-size: 0.7rem;
  --padding-start: 6px;
  --padding-end: 6px;
  height: 24px;
}

.stock-chip {
  position: absolute;
  bottom: 8px;
  right: 8px;
  font-size: 0.65rem;
  --padding-start: 6px;
  --padding-end: 6px;
  height: 22px;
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
  margin-bottom: 0;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  font-weight: 700;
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

.product-rating-row {
  display: flex;
  align-items: center;
  gap: 4px;
  margin: 2px 0;
}

.star-icons {
  color: #f5a623;
  font-size: 0.72rem;
  letter-spacing: 0.5px;
  line-height: 1;
}

.rating-count {
  font-size: 0.7rem;
  font-weight: 700;
  color: var(--ion-text-color);
}

.review-count {
  font-size: 0.65rem;
  color: var(--ion-color-medium);
}

.product-price-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 4px;
  margin-top: 4px;
}

.product-price {
  font-size: 1.05rem;
  font-weight: 800;
  letter-spacing: -0.01em;
  color: var(--ion-color-carrot);
}

.product-sold {
  font-size: 0.7rem;
  color: var(--ion-color-medium);
}

/* Skeleton */
.skeleton-card {
  pointer-events: none;
}

.product-image-skeleton {
  width: 100%;
  aspect-ratio: 1;
  border-radius: 0;
}

/* Empty state */
.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 60px 20px;
  color: var(--ion-color-medium);
}

.empty-icon {
  font-size: 64px;
  margin-bottom: 16px;
  opacity: 0.5;
}

.empty-state p {
  margin: 0;
  text-align: center;
}

.empty-action {
  margin-top: 16px;
  text-transform: none;
  letter-spacing: 0;
}

/* Floats over the product grid (see slot="fixed" note in the template)
   instead of reserving its own row below ion-content, so the frosted
   pill actually has scrolling content behind it to blur. */
.footer-count {
  position: absolute;
  left: 0;
  right: 0;
  bottom: calc(var(--floating-tab-bar-offset) + 8px);
  display: flex;
  justify-content: center;
  pointer-events: none;
  z-index: 5;
}

.footer-count small {
  display: inline-block;
  padding: 6px 16px;
  border-radius: var(--radius-pill);
  background: rgba(255, 255, 255, 0.65);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  border: 1px solid var(--card-border);
  box-shadow: var(--card-shadow);
  font-size: 12px;
  font-weight: 600;
  color: var(--ion-color-medium);
}

.ion-palette-dark .footer-count small {
  background: rgba(20, 20, 22, 0.65);
}

/* Active sort */
.active-sort {
  --color: var(--ion-color-carrot);
  font-weight: 600;
}

/* Cart Modal */
.cart-content {
  --background: var(--ion-background-color);
}

.cart-item {
  --padding-start: 8px;
}

.cart-item ion-thumbnail {
  --size: 56px;
  --border-radius: 12px;
}

.qty-label {
  font-weight: 600;
  min-width: 24px;
  text-align: center;
  font-size: 0.95rem;
}

.cart-footer-section {
  padding: 16px;
}

.cart-total-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 8px 0 16px;
  font-size: 1rem;
  font-weight: 600;
}

.cart-total-price {
  color: var(--ion-color-carrot);
  font-size: 1.2rem;
  font-weight: 700;
}

.checkout-button {
  --border-radius: 14px;
  font-weight: 600;
  font-size: 1rem;
  height: 50px;
}

/* Dark mode */
.ion-palette-dark .store-product-card {
  background: var(--card-bg);
  box-shadow: var(--card-shadow);
  border-color: var(--card-border);
}

.ion-palette-dark .promo-card {
  box-shadow: var(--card-shadow);
  border-color: var(--card-border);
}

.ion-palette-dark .product-image-wrapper {
  background: var(--ion-color-step-150, #2a2a2a);
}

/* Responsive Container */
.store-container {
  max-width: 1200px;
  margin: 0 auto;
  width: 100%;
}

/* Responsive Searchbar */
@media (min-width: 768px) {
  .header-main-actions {
    left: 24px;
    right: 24px;
  }

  .compact-searchbar {
    max-width: 600px;
    margin: 0 auto;
  }
  
  .promo-section {
    padding: 24px 0 12px;
  }
  
  .promo-card {
    min-width: 350px;
    max-width: 450px;
  }
  
  .promo-image {
    height: 200px;
  }
  
  .category-scroll {
    padding: 16px 24px;
    justify-content: center;
  }
  
  .filter-row {
    padding: 8px 24px 16px;
  }
}
.has-ads {
  background: var(--ion-background-color);
}
</style>

<style scoped>
/* Reels | Marketplace switch: same pill as Search's Discover | Browse. */
.store-mode-switch { flex: 1; min-width: 0; display: flex; height: 44px; padding: 4px; margin: 0; box-sizing: border-box; border-radius: 22px; background: var(--ion-card-background, #fff); border: 1px solid rgba(0, 0, 0, 0.07); }
.store-mode-switch button { flex: 1; min-width: 0; border: 0; border-radius: 18px; background: transparent; color: var(--ion-color-medium); font: inherit; font-size: 14px; font-weight: 600; cursor: pointer; }
.store-mode-switch button.active { background: var(--ion-color-carrot); color: #000; font-weight: 700; }
.ion-palette-dark .store-mode-switch { border-color: rgba(255, 255, 255, 0.08); }

/* Both store views share one tight row: a round button, the Reels | Marketplace pill, then round buttons. */
.header-main-actions { left: 12px; right: 12px; gap: 6px; align-items: center; }
.header-main-actions .right-actions-group { gap: 6px; }
.header-main-actions .classic-action-btn { width: 40px !important; min-width: 40px !important; height: 40px !important; min-height: 40px !important; --border-radius: 50% !important; border-radius: 50%; --padding-start: 0 !important; --padding-end: 0 !important; }
.header-main-actions .classic-action-btn ion-icon { font-size: 22px; }
/* Each tab takes its label's width, so the longer "Marketplace" never wraps. */
.header-main-actions .store-mode-switch button { flex: 1 1 auto; padding: 0 6px; font-size: 13px; white-space: nowrap; }
.header-main-actions .rail-profile { flex-shrink: 0; width: 40px; height: 40px; margin: 0; border-width: 1.5px; border-color: var(--ion-color-carrot); }
/* With no banner above, keep the row clear of the status bar. */
.header-main-actions.no-ads { top: calc(10px + env(safe-area-inset-top, 0px)); }
.store-view-wrapper.no-ads { padding-top: calc(78px + env(safe-area-inset-top, 0px)); }

/* Shaped like the Explore map header: round buttons, a floating pill and flat category chips. */
.header-main-actions .classic-action-btn { width: 46px !important; min-width: 46px !important; height: 46px !important; min-height: 46px !important; --box-shadow: 0 2px 10px rgba(0, 0, 0, 0.18); }
.header-main-actions .classic-action-btn ion-icon { color: var(--ion-color-dark); }
.header-main-actions .store-mode-switch { height: 46px; padding: 0; border: 0; border-radius: 999px; background: var(--ion-card-background, #fff); box-shadow: 0 2px 10px rgba(0, 0, 0, 0.18); }
/* Same see-through background and blur as the round buttons beside it. */
.header-main-actions .store-mode-switch { background: rgba(255, 255, 255, 0.65); border: 1px solid var(--card-border); backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px); }
.ion-palette-dark .header-main-actions .store-mode-switch { background: rgba(20, 20, 22, 0.65); }
.header-main-actions .store-mode-switch button { border-radius: 999px; font-size: 0.85rem; font-weight: 700; }
/* A photo filling the whole circle looks bigger than the icon buttons, so it sits inside the same see-through circle. */
.header-main-actions .rail-profile { width: 46px; height: 46px; box-sizing: border-box; padding: 5px; border: 1px solid var(--card-border); background: rgba(255, 255, 255, 0.65); backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px); box-shadow: 0 2px 10px rgba(0, 0, 0, 0.18); }
.ion-palette-dark .header-main-actions .rail-profile { background: rgba(20, 20, 22, 0.65); }
.header-main-actions .rail-profile :deep(.rail-profile-ph) { font-size: 34px; color: var(--ion-color-dark); }
.store-container .category-scroll { gap: 8px; margin: 0; padding: 4px 16px 8px; background: transparent; border: 0; border-radius: 0; box-shadow: none; }
.store-container .premium-cat-pill { flex-shrink: 0; gap: 6px; height: 34px; min-width: 0; padding: 0 14px; border: 1px solid var(--card-border); border-radius: 999px; background: var(--card-bg); box-shadow: var(--card-shadow); color: var(--ion-color-medium); }
.store-container .premium-cat-pill::before, .store-container .premium-cat-pill::after { display: none; }
.store-container .premium-cat-pill .pill-text { color: inherit; font-size: 13px; font-weight: 600; text-shadow: none; }
.store-container .premium-cat-pill .pill-emoji { position: relative; font-size: 13px; }
.store-container .premium-cat-pill.pill-active { background: var(--ion-color-carrot); border-color: transparent; color: #000; box-shadow: 0 3px 8px rgba(var(--ion-color-carrot-rgb), 0.25); transform: none; }
</style>
