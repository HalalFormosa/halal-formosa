<template>
  <ion-page>
    <ion-header class="ion-no-border immersive-header" :class="{ 'is-scrolled': isScrolled, 'has-ads': isNative && showAds, 'house-ad-top': adSlotCollapsed }">
      <!-- Native (mobile) AdMob banner -->
      <div v-if="isNative && showAds" id="ad-space-store-detail" :style="adSpaceStyle(adSlotCollapsed)"></div>
      <ad-remove-line space-id="ad-space-store-detail" />
      <app-header 
          :title="product?.name || $t('store.title')" 
          :showBack="true" 
          icon="none"
          :transparent="!isScrolled"
          :contrast="!isScrolled"
      >
        <template #actions>
          <ion-item v-if="product" button :detail="false" lines="none" @click="shareProductLink">
            <ion-icon :icon="shareOutline" slot="start" />
            <ion-label>{{ $t('search.details.share') }}</ion-label>
          </ion-item>
          <ion-item button :detail="false" lines="none" @click="handleChat">
            <ion-icon :icon="chatbubbleOutline" slot="start" />
            <ion-label>{{ $t('common.chat') || $t('ui.storeProduct.chat') }}</ion-label>
            <ion-badge v-if="totalUnreadCount > 0" color="danger" slot="end">{{ totalUnreadCount }}</ion-badge>
          </ion-item>
          <ion-item button :detail="false" lines="none" @click="openCart">
            <ion-icon :icon="cartOutline" slot="start" />
            <ion-label>{{ $t('store.cart') || $t('ui.storeProduct.cart') }}</ion-label>
            <ion-badge v-if="cartCount > 0" color="danger" slot="end">{{ cartCount }}</ion-badge>
          </ion-item>
        </template>
      </app-header>
    </ion-header>

    <ion-content :scroll-events="true" @ionScroll="handleScroll" fullscreen>
      <div class="product-detail-wrapper" style="position: relative; min-height: 100%; background: var(--ion-background-color);">
        <div class="product-container">

        <!-- Skeleton while loading -->
        <div v-if="loading" class="detail-skeleton">
          <ion-skeleton-text animated class="image-skeleton" />
          <div style="padding: 16px;">
            <ion-skeleton-text animated style="width: 40%; height: 14px;" />
            <ion-skeleton-text animated style="width: 80%; height: 22px; margin-top: 8px;" />
            <ion-skeleton-text animated style="width: 30%; height: 28px; margin-top: 12px;" />
            <ion-skeleton-text animated style="width: 100%; height: 60px; margin-top: 16px;" />
          </div>
        </div>

        <!-- Product Content -->
        <div v-if="!loading && product" class="detail-page-container">
          <!-- Image gallery -->
          <div class="gallery-container">
            <StoreLogoBadge v-if="product.images?.length" class="gallery-logo" :src="product.merchant_stores?.logo_url" :name="product.merchant_stores?.name" />
            <div class="gallery-scroll" ref="galleryRef" @scroll="handleGalleryScroll">
              <div v-for="(img, i) in product.images" :key="i" class="gallery-item" :id="'gallery-img-' + i">
                <img :src="img" :alt="`${product.name} ${Number(i) + 1}`" class="gallery-image" @click="openImageModal(Number(i))" />
              </div>
              <div v-if="!product.images?.length" class="gallery-item gallery-placeholder">
                <ion-icon :icon="imageOutline" />
              </div>
            </div>

            <!-- Navigation Arrows (Desktop Only) -->
            <div v-if="product.images?.length > 1" class="gallery-nav desktop-only">
              <ion-button fill="solid" class="nav-btn prev" @click="scrollToImage(activeImageIndex - 1)" :disabled="activeImageIndex === 0">
                <ion-icon :icon="chevronBackOutline" />
              </ion-button>
              <ion-button fill="solid" class="nav-btn next" @click="scrollToImage(activeImageIndex + 1)" :disabled="activeImageIndex === product.images.length - 1">
                <ion-icon :icon="chevronForwardOutline" />
              </ion-button>
            </div>

            <!-- Thumbnails (Desktop Only) -->
            <div v-if="product.images?.length > 1" class="gallery-thumbnails desktop-only">
              <div v-for="(img, i) in product.images" :key="i" 
                class="thumb-item" 
                :class="{ active: activeImageIndex === i }"
                @click="scrollToImage(Number(i))"
              >
                <img :src="img" />
              </div>
            </div>
            
            <!-- Mobile Pagination Dots -->
            <div v-if="product.images?.length > 1" class="gallery-pagination-wrapper mobile-only">
              <div class="gallery-pagination">
                <div v-for="(_, i) in product.images" :key="i" 
                  class="pagination-dot" 
                  :class="{ active: activeImageIndex === i }"
                ></div>
              </div>
            </div>
          </div>

          <div class="details-container">
            <div class="detail-body">
            <!-- Category badge -->
            <ion-chip v-if="categoryName" size="small" class="category-badge">
              {{ categoryName }}
            </ion-chip>

            <h1 class="detail-name">{{ localized(product.name_zh, product.name) }}</h1>
            <p v-if="product.name_zh && product.name" class="detail-name-sub">{{ product.name }}</p>

            <div class="price-section">
              <div class="price-stack">
                <OriginalPrice :product="product" />
                <span class="detail-price">{{ $t('store.twd') }}{{ formatPrice(product.price) }}</span>
              </div>
              <div class="meta-badges">
                <span v-if="product.sale_count > 0" class="meta-badge">
                  {{ $t('store.sold', { count: product.sale_count }) }}
                </span>
                <span class="meta-badge">
                  {{ $t('store.views', { count: product.view_count || 0 }) }}
                </span>
              </div>
            </div>

            <!-- Sizes -->
            <div v-if="sizes.length" class="size-section">
              <h3 id="size-label">{{ $t('store.size') }}</h3>
              <div class="size-options" role="group" aria-labelledby="size-label">
                <button
                  v-for="s in sizes"
                  :key="s.size"
                  type="button"
                  class="size-option"
                  :class="{ selected: selectedSize === s.size }"
                  :aria-pressed="selectedSize === s.size"
                  :disabled="s.stock <= 0"
                  @click="selectSize(s.size)"
                >{{ s.size }}</button>
              </div>
            </div>

            <!-- Stock -->
            <div class="stock-row" :class="{ 'out-of-stock': available <= 0 }">
              <ion-icon :icon="available > 0 ? checkmarkCircleOutline : closeCircleOutline" />
              <span>{{ available > 0
                ? $t('store.inStock', { count: available })
                : $t('store.outOfStock')
              }}</span>
            </div>

            <HalalProofLabel :product="product" detailed />

            <!-- Description -->
            <div v-if="product.description || product.description_zh" class="description-section">
              <h3>{{ $t('store.description') }}</h3>
              <p>{{ localized(product.description_zh, product.description) }}</p>
            </div>

            <!-- Store Info -->
            <div v-if="product.merchant_stores" class="store-info-section">
              <div class="store-header">
                <ion-avatar class="store-avatar">
                  <img :src="product.merchant_stores.logo_url || '/favicon-32x32.png'" />
                </ion-avatar>
                <div class="store-text">
                  <h3 class="store-name">{{ product.merchant_stores.name }}</h3>
                  <p class="store-tagline">{{ $t('store.verifiedSeller') || $t('ui.storeProduct.verifiedStore') }}</p>
                </div>
                <ion-button fill="outline" size="small" class="visit-store-btn" @click="navigateToMerchant(product.store_id)">
                  {{ $t('store.visitShop') || $t('ui.storeProduct.visitShop') }}
                </ion-button>
              </div>
              <div v-if="product.merchant_stores?.cities" class="store-location-info">
                <ion-icon :icon="storefrontOutline" class="location-icon" />
                <span class="location-label">{{ $t('store.settings.shipsFrom') }}:</span>
                <span class="location-value">{{ localized(product.merchant_stores.cities.name_zh, product.merchant_stores.cities.name) }}</span>
              </div>
            </div>

            <!-- Sponsored card — appears here (scrolled into view) rather
                 than glued to the top, so it doesn't delay the product
                 details someone opened this page to see. Always shown
                 alongside the real banner (not just as a fallback when it
                 fails to fill), same as Item Details/Place Details. -->
            <HouseAdNativeCard
                v-if="showAds"
                mode="trip"
                compact
                :only-kinds="['partner', 'trip']"
                :only-tiers="['gold', 'silver']"
                :slot="0"
            />

            <!-- Quantity -->
            <div v-if="product.stock_quantity > 0" class="quantity-section">
              <h3>{{ $t('store.quantity') }}</h3>
              <div class="quantity-controls">
                <ion-button fill="outline" size="small" @click="qty = Math.max(1, qty - 1)" :disabled="qty <= 1">
                  <ion-icon :icon="removeOutline" />
                </ion-button>
                <span class="qty-display">{{ qty }}</span>
                <ion-button fill="outline" size="small" @click="qty++" :disabled="qty >= available">
                  <ion-icon :icon="addOutline" />
                </ion-button>
              </div>
            </div>

            <!-- Reviews Section -->
            <div class="reviews-section">
              <div class="reviews-header">
                <h3>{{ $t('store.reviews') }}</h3>
                <ion-button v-if="!isOwner && (myReview || canReview)" fill="clear" size="small" color="carrot" data-testid="write-review" @click="reviewOpen = true">
                  {{ myReview ? $t('store.editReview') : $t('store.writeReview') }}
                </ion-button>
                <ion-button v-else-if="!currentUserId" fill="clear" size="small" color="medium" disabled>
                  {{ $t('store.loginToReview') }}
                </ion-button>
              </div>

              <p v-if="currentUserId && !isOwner && reviewChecked && !myReview && !canReview" class="review-rule" data-testid="review-rule">{{ $t('marketplace.review.afterReceived') }}</p>

              <!-- Rating Summary -->
              <div v-if="product.avg_rating > 0" class="rating-summary">
                <div class="rating-big">
                  <span class="big-number">{{ product.avg_rating }}</span>
                  <div class="big-stars" v-html="renderStars(product.avg_rating)"></div>
                  <span class="total-reviews">{{ $t('store.ratingCount', { count: product.review_count }) }}</span>
                </div>
              </div>

              <!-- Review List -->
              <div v-if="reviews.length > 0" class="review-list">
                <div v-for="review in reviews" :key="review.id" class="review-card">
                  <div class="review-header">
                    <ion-avatar class="reviewer-avatar">
                      <img :src="review.user_profiles?.avatar_url || '/favicon-32x32.png'" />
                    </ion-avatar>
                    <div class="reviewer-info">
                      <span class="reviewer-name">{{ review.user_profiles?.display_name || $t('ui.storeProduct.user') }}</span>
                      <span v-if="review.updated_at" class="review-date">{{ $t('common.edited') }} {{ formatDateTime(review.updated_at) }}</span>
                      <span v-else class="review-date">{{ formatDateTime(review.created_at) }}</span>
                    </div>
                    <span v-if="review.bought" class="bought-mark" data-testid="bought-mark">
                      <ion-icon :icon="bagCheckOutline" aria-hidden="true" />
                      {{ $t('marketplace.review.bought') }}
                    </span>
                  </div>
                  <div class="review-stars" v-html="renderStars(review.rating)"></div>
                  <p v-if="review.comment" class="review-comment">{{ review.comment }}</p>
                </div>
              </div>
              <div v-else class="no-reviews">
                <p>{{ canReview ? $t('store.noReviews') : $t('store.noReviewsYet') }}</p>
              </div>
            </div>

            <related-products :key="product.id" :product-id="product.id" :store-id="product.store_id" :category-id="product.category_id ?? null" />
            </div><!-- .detail-body -->
          </div><!-- .details-container -->
        </div><!-- .detail-page-container -->

        <!-- Not found -->
        <div v-if="!loading && !product" class="empty-state">
          <ion-icon :icon="bagHandleOutline" class="empty-icon" />
          <p>{{ $t('store.noProducts') }}</p>
        </div>
      </div>
    </div>
  </ion-content>

    <!-- Action bar -->
    <ion-footer v-if="product" style="background: var(--ion-background-color); box-shadow: 0 -4px 16px rgba(0, 0, 0, 0.06);">
      <!-- Test Phase Disclaimer Banner -->
      <div v-if="isUnderConstruction" class="test-phase-banner" style="margin: 10px 16px 2px; font-size: 0.8rem; padding: 10px 12px; gap: 8px; border-radius: 8px; line-height: 1.35;">
        <ion-icon :icon="warningOutline" class="test-phase-icon" style="font-size: 18px;" />
        <span>{{ $t('store.testPhaseDisclaimer') }}</span>
      </div>

      <ion-toolbar class="action-toolbar">
        <!-- Owner Actions -->
        <div v-if="isOwner" class="action-buttons">
          <ion-button fill="solid" color="primary" class="action-btn" @click="navigateToEdit">
            <ion-icon :icon="createOutline" slot="start" />
            {{ $t('common.edit') }}
          </ion-button>
        </div>
        
        <!-- Customer Actions -->
        <div v-else class="action-buttons">
          <ion-button fill="clear" color="medium" class="chat-btn" @click="handleChat">
            <ion-icon :icon="chatbubbleOutline" />
          </ion-button>
          <ion-button v-if="product.stock_quantity > 0" fill="outline" color="carrot" class="action-btn" @click="handleAddToCart">
            <ion-icon :icon="cartOutline" slot="start" />
            {{ $t('store.addToCart') }}
          </ion-button>
          <ion-button v-if="product.stock_quantity > 0" fill="solid" color="carrot" class="action-btn" @click="handleBuyNow">
            {{ $t('store.buyNow') }}
          </ion-button>
        </div>
      </ion-toolbar>
    </ion-footer>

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
              <ion-button @click="updateQtyInCart(item.productId, item.quantity - 1, item.size)" fill="clear" size="small">
                <ion-icon :icon="removeCircleOutline" />
              </ion-button>
              <span class="qty-label">{{ item.quantity }}</span>
              <ion-button @click="updateQtyInCart(item.productId, item.quantity + 1, item.size)" fill="clear" size="small">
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

    <StoreReviewSheet :product="reviewOpen ? product : null" :existing="myReview" :user-id="currentUserId" @close="reviewOpen = false" @saved="onReviewSaved" />

    <!-- Fullscreen Image Modal -->
    <ion-modal :is-open="showImageModal" @didDismiss="closeImageModal" class="image-zoom-modal">
      <ion-content fullscreen class="ion-no-padding">
        <ion-button fill="solid" color="carrot" class="image-modal-close-btn" @click="closeImageModal">
          <ion-icon :icon="closeOutline" />
        </ion-button>

        <Swiper
          v-if="product?.images?.length"
          :modules="[Pagination, Zoom]"
          :zoom="true"
          :slides-per-view="1"
          :pagination="{ clickable: true }"
          :initial-slide="activeImageIndex"
          class="fullscreen-swiper"
        >
          <SwiperSlide v-for="(img, i) in product.images" :key="i">
            <div class="swiper-zoom-container">
              <!-- One zoom target, so the logo stays on the photo when zoomed. -->
              <div class="swiper-zoom-target zoom-photo">
                <img :src="img" :alt="$t('ui.storeProduct.productImage', { Number: Number(i) + 1 })" />
                <StoreLogoBadge :src="product.merchant_stores?.logo_url" :name="product.merchant_stores?.name" />
              </div>
            </div>
          </SwiperSlide>
        </Swiper>
      </ion-content>
    </ion-modal>
  </ion-page>
</template>

<script setup lang="ts">
import StoreLogoBadge from '@/components/store/StoreLogoBadge.vue'
import OriginalPrice from '@/components/store/OriginalPrice.vue'
import AdRemoveLine from '@/components/ads/AdRemoveLine.vue'
import { ref, computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  IonPage, IonHeader, IonContent, IonFooter, IonToolbar, IonButton, IonIcon,
  IonChip, IonSkeletonText, toastController, IonAvatar, IonModal, IonTitle,
  IonList, IonItem, IonLabel, IonButtons, IonThumbnail, IonBadge, onIonViewDidEnter, onIonViewWillEnter
} from '@ionic/vue'
import { Capacitor } from '@capacitor/core'
import HouseAdNativeCard from '@/components/ads/HouseAdNativeCard.vue'
import { isAdFree } from '@/composables/useSubscriptionStatus'
import { useAdSlotCollapsed, adSpaceStyle } from '@/composables/useAdFallback'
import { scheduleBannerUpdate } from '@/plugins/admob'
import { destroyLevelPlayBanner } from '@/lib/levelplay'
import {
  imageOutline, cartOutline, bagHandleOutline, bagCheckOutline, removeOutline, addOutline,
  checkmarkCircleOutline, closeCircleOutline, chatbubbleOutline, constructOutline,
  storefrontOutline, createOutline, closeOutline, removeCircleOutline, addCircleOutline,
  chevronBackOutline, chevronForwardOutline, warningOutline, shareOutline
} from 'ionicons/icons'
import { shareStoreProduct } from '@/utils/shareStoreLink'
import AppHeader from '@/components/AppHeader.vue'
import { pushOrBack } from '@/utils/pushOrBack'
import RelatedProducts from '@/components/store/RelatedProducts.vue'
import HalalProofLabel from '@/components/store/HalalProofLabel.vue'
import StoreReviewSheet from '@/components/store/StoreReviewSheet.vue'
import { getMyReviews, hasReceivedProduct, type MyReview } from '@/services/MarketplaceService'
import { supabase } from '@/plugins/supabaseClient'
import { useStoreCart, cartLineKey } from '@/composables/useStoreCart'
import { productSizes } from '@/utils/sizes'
import { useStoreChat } from '@/composables/useStoreChat'
import { ActivityLogService } from '@/services/ActivityLogService'
import { useI18n } from 'vue-i18n'
import { Swiper, SwiperSlide } from 'swiper/vue'
import { Pagination, Zoom } from 'swiper/modules'
import 'swiper/css'
import 'swiper/css/pagination'
import 'swiper/css/zoom'

const { t, locale } = useI18n()
const route = useRoute()
const router = useRouter()
const { addItem, items: cartItems, cartCount, cartTotal } = useStoreCart()
const { getOrCreateConversation, totalUnreadCount, initGlobalUnreadSubscription } = useStoreChat()

const isNative = ref(Capacitor.isNativePlatform())
const adSlotCollapsed = useAdSlotCollapsed('ad-space-store-detail', isAdFree)

const showAds = computed(() => !isAdFree.value)

onIonViewDidEnter(() => {
  scheduleBannerUpdate()
})

const isUnderConstruction = computed(() => import.meta.env.VITE_STORE_UNDER_CONSTRUCTION === 'true')
const product = ref<any>(null)
const categoryName = ref('')
const loading = ref(true)
const qty = ref(1)
const selectedSize = ref('')
const sizes = computed(() => productSizes(product.value))
/** Stock of the picked size, or of the whole product before one is picked. */
const available = computed<number>(() =>
  sizes.value.find(s => s.size === selectedSize.value)?.stock ?? product.value?.stock_quantity ?? 0)

function selectSize(size: string) {
  selectedSize.value = size
  qty.value = Math.min(qty.value, Math.max(1, available.value))
}
const cartOpen = ref(false)
const currentUserId = ref<string | null>(null)
const isScrolled = ref(false)
const reviews = ref<any[]>([])
const reviewOpen = ref(false)
const myReview = ref<MyReview | null>(null)
const canReview = ref(false)
const reviewChecked = ref(false)

// Gallery logic
const galleryRef = ref<HTMLElement | null>(null)
const activeImageIndex = ref(0)

const showImageModal = ref(false)

function handleGalleryScroll(ev: any) {
  const scrollLeft = ev.target.scrollLeft
  const width = ev.target.offsetWidth
  activeImageIndex.value = Math.round(scrollLeft / width)
}

function scrollToImage(index: number) {
  if (!galleryRef.value || index < 0 || index >= (product.value.images?.length || 0)) return
  
  const width = galleryRef.value.offsetWidth
  galleryRef.value.scrollTo({
    left: index * width,
    behavior: 'smooth'
  })
  activeImageIndex.value = index
}

function openImageModal(index: number) {
  activeImageIndex.value = index
  showImageModal.value = true
  // The native banner floats above the WebView, so it would cover the
  // fullscreen viewer's close button (and the top of the zoomed image). Hide it
  // while the viewer is open; restore it on close.
  destroyLevelPlayBanner().catch(() => {})
}

function closeImageModal() {
  showImageModal.value = false
  scheduleBannerUpdate()
}

const handleScroll = (ev: any) => {
  isScrolled.value = ev.detail.scrollTop > 80
}

const isOwner = computed(() => {
  if (!product.value || !currentUserId.value) return false
  return product.value.user_id === currentUserId.value
})

async function shareProductLink() {
  const p = product.value
  if (!p) return
  const storeName = p.merchant_stores?.name
  ActivityLogService.log('store_product_share', { product_id: p.id, name: p.name })
  await shareStoreProduct({
    id: p.id,
    title: localized(p.name_zh, p.name) || p.name,
    detail: `NT$${formatPrice(p.price)}${storeName ? ` · ${storeName}` : ''}`,
    photoUrl: p.images?.[0] ?? null,
    dialogTitle: t('search.details.share'),
  })
}

function formatPrice(price: number) {
  return Number(price).toLocaleString()
}

function localized(zh: string | null | undefined, en: string | null | undefined): string {
  if (locale.value === 'zh') return zh || en || ''
  return en || zh || ''
}

async function fetchProduct() {
  loading.value = true
  const id = route.params.id as string

    const { data, error } = await supabase
    .from('store_products')
    .select('*, store_product_categories(name, name_zh), merchant_stores(name, logo_url, cities(name, name_zh))')
    .eq('id', id)
    .maybeSingle()

  if (!error && data) {
    product.value = data
    const inStock = productSizes(data).filter(s => s.stock > 0)
    selectedSize.value = inStock.length === 1 ? inStock[0].size : ''
    categoryName.value = localized(data.store_product_categories?.name_zh, data.store_product_categories?.name) || ''

    // Increment view count
    supabase.rpc('increment_store_product_view', { p_product_id: id })
    
    // Log detail view
    ActivityLogService.log('store_product_detail_open', { product_id: id, name: data.name })
    
    // Fetch reviews
    fetchReviews(id)
  }
  loading.value = false
}

async function fetchReviews(productId: string) {
  const { data } = await supabase
    .from('store_product_reviews')
    .select('*, user_profiles(display_name, avatar_url)')
    .eq('product_id', productId)
    .order('created_at', { ascending: false })
    .limit(20)
  reviews.value = data || []
}

/** The user's own review, or else whether they may write one (only after receiving an order with this product). */
async function loadMyReview() {
  const uid = currentUserId.value
  const id = product.value?.id
  if (!uid || !id || isOwner.value) return
  try {
    myReview.value = (await getMyReviews(uid, [id]))[0] ?? null
    canReview.value = !myReview.value && await hasReceivedProduct(uid, id)
    reviewChecked.value = true
  } catch (err) {
    console.warn('Own review check failed', err)
  }
}

/** The database keeps the average and count, so read them back instead of working them out here. */
async function onReviewSaved(productId: string) {
  const { data } = await supabase.from('store_products').select('avg_rating, review_count').eq('id', productId).maybeSingle()
  if (data && product.value?.id === productId) Object.assign(product.value, data)
  await Promise.all([fetchReviews(productId), loadMyReview()])
}

function renderStars(rating: number): string {
  const full = Math.floor(rating)
  const half = rating - full >= 0.3 && rating - full < 0.8 ? 1 : 0
  const empty = 5 - full - half
  let html = ''
  for (let i = 0; i < full; i++) html += '★'
  if (half) html += '★'
  for (let i = 0; i < empty; i++) html += '☆'
  return html
}

function formatDate(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString(locale.value === 'zh' ? 'zh-TW' : 'en-US', {
    year: 'numeric', month: 'short', day: 'numeric'
  })
}

function formatDateTime(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString(locale.value === 'zh' ? 'zh-TW' : 'en-US', {
    year: 'numeric', month: 'short', day: 'numeric',
    hour: '2-digit', minute: '2-digit'
  })
}

async function fetchUser() {
  const { data } = await supabase.auth.getUser()
  currentUserId.value = data?.user?.id || null
}

/** True when the product is added. A product with sizes needs one picked first. */
async function handleAddToCart(): Promise<boolean> {
  if (!product.value) return false
  if (sizes.value.length && !selectedSize.value) {
    const warning = await toastController.create({ message: t('store.chooseSize'), duration: 2000, position: 'bottom', color: 'warning', cssClass: 'cart-toast-offset' })
    warning.present()
    return false
  }
  addItem({
    id: product.value.id,
    name: localized(product.value.name_zh, product.value.name),
    price: product.value.price,
    image: product.value.images?.[0],
    size: selectedSize.value || undefined
  }, qty.value)

  const toast = await toastController.create({
    message: `✅ ${t('store.addToCart')}`,
    duration: 1500,
    position: 'bottom',
    color: 'success',
    cssClass: 'cart-toast-offset'
  })
  toast.present()
  ActivityLogService.log('store_add_to_cart', { product_id: product.value.id, qty: qty.value })
  return true
}

async function handleBuyNow() {
  ActivityLogService.log('store_buy_now', { product_id: product.value.id, qty: qty.value })
  if (await handleAddToCart()) router.push('/store/checkout')
}

function navigateToEdit() {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  router.push('/merchant/store/products')
}

function navigateToMerchant(id: string) {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  ActivityLogService.log('store_visit_merchant', { store_id: id })
  pushOrBack(router, `/store/merchant/${id}`)
}

async function handleChat() {
  if (!product.value) return
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  ActivityLogService.log('store_chat_open', { product_id: product.value.id, merchant_id: product.value.user_id })
  const convId = await getOrCreateConversation(product.value.user_id, product.value.id)
  if (convId) {
    pushOrBack(router, `/store/chat/${convId}`)
  }
}

onMounted(async () => {
  initGlobalUnreadSubscription()
  await Promise.all([fetchProduct(), fetchUser()])
  await loadMyReview()
})

// Ionic keeps this page: the order may have been received since the last visit.
onIonViewWillEnter(() => {
  if (reviewChecked.value) loadMyReview()
})

function openCart() {
  cartOpen.value = true
}

function goCheckout() {
  cartOpen.value = false
  router.push('/store/checkout')
}

function updateQtyInCart(productId: string, newQty: number, size?: string) {
  const { updateQty } = useStoreCart()
  updateQty(productId, newQty, size)
}
</script>

<style scoped>
.size-section h3 { margin: 4px 0 8px; font-size: 1rem; font-weight: 700; }
.size-options { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 12px; }
.size-option { min-width: 52px; min-height: 44px; padding: 0 14px; border: 1px solid rgba(128, 128, 128, 0.4); border-radius: 12px; background: transparent; color: var(--ion-text-color); font: inherit; font-weight: 700; cursor: pointer; }
.size-option.selected { border-color: var(--ion-color-carrot); background: var(--ion-color-carrot); color: #fff; }
.size-option:disabled { opacity: 0.35; text-decoration: line-through; cursor: default; }


.cart-button {
  position: relative;
}


.header-badge {
  position: absolute;
  top: 8px;
  right: 2px;
  font-size: 9px;
  min-width: 16px;
  height: 16px;
  border-radius: 50%;
  padding: 0;
  font-weight: 800;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 1.5px solid white;
  box-shadow: 0 2px 4px rgba(255, 0, 0, 0.3);
  z-index: 10;
}

.product-detail-wrapper {
  background: var(--ion-background-color);
  -webkit-tap-highlight-color: transparent;
}

.detail-skeleton {
  padding: 0;
  background: var(--ion-background-color);
}

.image-skeleton {
  width: 100%;
  height: 420px;
  border-radius: 0;
}

.detail-page-container {
  padding-bottom: 24px;
}

/* Gallery */
.gallery-scroll {
  display: flex;
  overflow-x: auto;
  scroll-snap-type: x mandatory;
  -webkit-overflow-scrolling: touch;
}

.gallery-scroll::-webkit-scrollbar {
  display: none;
}

.gallery-item {
  /* A fixed basis: otherwise a large photo makes its slide as wide as the file. */
  flex: 0 0 100%;
  min-width: 0;
  scroll-snap-align: start;
}

.gallery-image {
  width: 100%;
  height: 420px;
  object-fit: cover;
  display: block;
}

.gallery-placeholder {
  width: 100%;
  height: 420px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--ion-color-step-50, #f4f5f8);
  font-size: 64px;
  color: var(--ion-color-medium);
}

/* Detail body */
.detail-body {
  padding: 20px 20px 8px;
}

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

.category-badge {
  --background: var(--ion-color-step-100, #f4f5f8);
  --color: var(--ion-color-carrot);
  font-size: 0.7rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  height: 24px;
  margin: 0 0 10px;
}

.detail-name {
  font-size: 1.45rem;
  font-weight: 800;
  letter-spacing: -0.02em;
  line-height: 1.3;
  color: var(--ion-text-color);
  margin: 0 0 4px;
}

.detail-name-sub {
  font-size: 0.9rem;
  color: var(--ion-color-medium);
  margin: 0 0 12px;
}

.price-section {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 14px 0 0;
  padding: 16px;
  background: var(--card-bg);
  border: 1px solid var(--card-border);
  border-radius: var(--radius-lg);
  box-shadow: var(--card-shadow);
}

.detail-price {
  font-size: 1.75rem;
  font-weight: 800;
  letter-spacing: -0.02em;
  color: var(--ion-color-carrot);
}

.meta-badges {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 6px;
}

.meta-badge {
  font-size: 0.72rem;
  font-weight: 600;
  color: var(--ion-color-step-600, #666666);
  background: var(--ion-color-step-100, #f4f5f8);
  padding: 4px 9px;
  border-radius: var(--radius-sm);
}

.stock-row {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 0.85rem;
  color: var(--ion-color-success);
  margin: 10px 0 20px;
  font-weight: 600;
}

.stock-row.out-of-stock {
  color: var(--ion-color-danger);
}

.description-section {
  margin: 16px 0;
  padding: 16px;
  background: var(--card-bg);
  border: 1px solid var(--card-border);
  border-radius: var(--radius-lg);
  box-shadow: var(--card-shadow);
}

.description-section h3 {
  font-size: 0.95rem;
  font-weight: 700;
  margin: 0 0 8px;
  color: var(--ion-text-color);
}

.description-section p {
  font-size: 0.88rem;
  color: var(--ion-color-medium);
  line-height: 1.6;
  margin: 0;
  white-space: pre-wrap;
}

.quantity-section {
  margin: 20px 0;
}

.quantity-section h3 {
  font-size: 0.95rem;
  font-weight: 600;
  margin: 0 0 10px;
  color: var(--ion-text-color);
}

.quantity-controls {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px;
  background: var(--card-inner-bg);
  border: 1px solid var(--card-border);
  border-radius: var(--radius-xl);
  box-shadow: var(--card-shadow);
}

.quantity-controls ion-button {
  --border-radius: var(--radius-md);
  --padding-start: 8px;
  --padding-end: 8px;
  margin: 0;
  width: 36px;
  height: 36px;
}

.qty-display {
  font-size: 1.05rem;
  font-weight: 800;
  min-width: 36px;
  text-align: center;
}

/* Footer action */
.action-toolbar {
  --background: var(--ion-background-color);
  --border-width: 0;
  box-shadow: 0 -2px 12px rgba(0, 0, 0, 0.06);
}

.action-buttons {
  display: flex;
  gap: 10px;
  padding: 8px 16px;
}

.action-btn {
  flex: 1;
  --border-radius: var(--radius-lg);
  font-weight: 700;
  letter-spacing: -0.01em;
  height: 50px;
  font-size: 0.94rem;
}

.action-btn[fill="solid"] {
  --box-shadow: 0 6px 18px rgba(var(--ion-color-carrot-rgb), 0.3);
}

.chat-btn {
  --padding-start: 12px;
  --padding-end: 12px;
  font-size: 22px;
  flex-shrink: 0;
}

/* Empty */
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

.store-info-section {
  margin: 24px 0;
  padding: 16px;
  background: var(--card-bg);
  border-radius: var(--radius-lg);
  border: 1px solid var(--card-border);
  box-shadow: var(--card-shadow);
}

.store-header {
  display: flex;
  align-items: center;
  gap: 12px;
}

.store-avatar {
  width: 44px;
  height: 44px;
}

.store-text {
  flex: 1;
}

.store-name {
  font-size: 1rem;
  font-weight: 600;
  margin: 0;
  color: var(--ion-text-color);
}

.store-location-info {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid var(--ion-color-step-100, #eee);
  color: var(--ion-color-medium);
}

.location-icon {
  font-size: 16px;
  color: var(--ion-color-carrot);
}

.location-label {
  font-size: 0.85rem;
  font-weight: 500;
}

.location-value {
  font-size: 0.85rem;
  font-weight: 700;
  color: var(--ion-text-color);
}

.store-tagline {
  font-size: 0.75rem;
  color: var(--ion-color-medium);
  margin: 2px 0 0;
}

.visit-store-btn {
  --border-radius: var(--radius-md);
  font-size: 0.75rem;
  height: 32px;
}

.store-avatar {
  border: 1px solid var(--card-border);
  box-shadow: var(--card-shadow);
}


/* Dark mode */
.ion-palette-dark .gallery-placeholder {
  background: var(--ion-color-step-100, #2a2a2a);
}

.ion-palette-dark .category-badge {
  --background: var(--ion-color-step-150, #2a2a2a);
  --color: var(--ion-color-step-700, #cccccc);
}

.ion-palette-dark .meta-badge {
  background: var(--ion-color-step-150, #2a2a2a);
  color: var(--ion-color-step-700, #cccccc);
}

/* .store-info-section now uses --card-bg/--card-border, which already flip in dark mode */

/* Responsive Layout */
.product-container {
  max-width: 1000px;
  margin: 0 auto;
  width: 100%;
}

@media (min-width: 768px) {
  .detail-page-container {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 32px;
    padding: 32px 24px;
    align-items: start;
  }
  
  .gallery-container {
    position: sticky;
    top: 100px;
  }
  
  .gallery-scroll {
    flex-direction: row;
    gap: 0;
    overflow-x: auto;
    border-radius: var(--radius-xl);
    box-shadow: var(--card-shadow);
  }
  
  .gallery-item {
    min-width: 100%;
    border-radius: 0;
    box-shadow: none;
  }
  
  .gallery-image {
    height: auto;
    aspect-ratio: 1;
    cursor: zoom-in;
  }

  /* Navigation for desktop carousel */
  .gallery-nav {
    display: block;
    position: absolute;
    top: 50%;
    left: 0;
    right: 0;
    transform: translateY(-50%);
    pointer-events: none;
    z-index: 10;
    padding: 0 10px;
  }

  .nav-btn {
    position: absolute;
    pointer-events: auto;
    --border-radius: 50%;
    --padding-start: 0;
    --padding-end: 0;
    width: 44px;
    height: 44px;
    --background: rgba(0, 0, 0, 0.4);
    --background-hover: rgba(0, 0, 0, 0.6);
    --color: #ffffff;
    --box-shadow: 0 4px 12px rgba(0, 0, 0, 0.2);
    margin: 0;
    backdrop-filter: blur(8px);
    -webkit-backdrop-filter: blur(8px);
    border: 1px solid rgba(255, 255, 255, 0.2);
    transition: all 0.2s ease;
  }

  .nav-btn:hover {
    --background: rgba(0, 0, 0, 0.7);
    transform: scale(1.05);
  }

  .nav-btn.prev { left: 20px; }
  .nav-btn.next { right: 20px; }

  .gallery-thumbnails {
    display: flex;
    gap: 12px;
    margin-top: 16px;
    overflow-x: auto;
    padding-bottom: 8px;
  }

  .thumb-item {
    width: 70px;
    height: 70px;
    border-radius: var(--radius-md);
    overflow: hidden;
    cursor: pointer;
    border: 2px solid transparent;
    transition: all 0.2s;
    opacity: 0.6;
    flex-shrink: 0;
  }

  .thumb-item.active {
    border-color: var(--ion-color-carrot);
    opacity: 1;
    transform: translateY(-2px);
  }

  .thumb-item img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  
  .detail-body {
    padding: 0;
  }
  
  .detail-name {
    font-size: 2rem;
  }
  
  .detail-price {
    font-size: 2.2rem;
  }
  
  /* Make the action toolbar more like a side section or fixed bar */
  .action-toolbar {
    max-width: 1000px;
    margin: 0 auto;
    border-radius: 16px 16px 0 0;
  }
}

/* Reviews Section */
.reviews-section {
  margin: 28px 0 16px;
  border-top: 1px solid var(--ion-color-step-100, #eee);
  padding-top: 20px;
}

.reviews-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 16px;
}

.reviews-header h3 {
  font-size: 1.1rem;
  font-weight: 700;
  margin: 0;
  color: var(--ion-text-color);
}

.rating-summary {
  margin-bottom: 20px;
}

.rating-big {
  display: flex;
  align-items: center;
  gap: 10px;
}

.big-number {
  font-size: 2.2rem;
  font-weight: 800;
  color: var(--ion-text-color);
}

.big-stars {
  color: #f5a623;
  font-size: 1.1rem;
  letter-spacing: 2px;
}

.total-reviews {
  font-size: 0.82rem;
  color: var(--ion-color-medium);
}

.review-list {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.review-card {
  padding: 14px;
  background: var(--card-bg);
  border-radius: var(--radius-md);
  border: 1px solid var(--card-border);
  box-shadow: var(--card-shadow);
}

.review-header {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 8px;
}

.reviewer-avatar {
  width: 32px;
  height: 32px;
}

.reviewer-info {
  display: flex;
  flex-direction: column;
}

.reviewer-name {
  font-size: 0.85rem;
  font-weight: 600;
  color: var(--ion-text-color);
}

.review-date {
  font-size: 0.7rem;
  color: var(--ion-color-medium);
}

.review-stars {
  color: #f5a623;
  font-size: 0.85rem;
  letter-spacing: 1px;
  margin-bottom: 6px;
}

.review-comment {
  font-size: 0.88rem;
  color: var(--ion-color-step-600, #555);
  line-height: 1.5;
  margin: 0;
}

.no-reviews {
  text-align: center;
  padding: 24px;
  color: var(--ion-color-medium);
  font-size: 0.88rem;
}

.review-rule {
  margin: -6px 0 16px;
  font-size: 0.82rem;
  line-height: 1.45;
  color: var(--ion-color-medium);
}

/* Neutral on purpose: green is kept for the Halal verdict. */
.bought-mark {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
  margin-inline-start: auto;
  padding: 4px 9px;
  border-radius: 999px;
  background: rgba(128, 128, 128, 0.16);
  color: var(--ion-text-color);
  font-size: 0.7rem;
  font-weight: 600;
}

/* Dark mode overrides for reviews */
.ion-palette-dark .review-comment {
  color: var(--ion-color-step-700, #ccc);
}

/* Visibility Utilities */
.desktop-only {
  display: none;
}

.mobile-only {
  display: block;
}

@media (min-width: 768px) {
  .desktop-only {
    display: block;
  }
  .mobile-only {
    display: none;
  }
  
  .gallery-nav {
    display: block !important;
  }
  
  .gallery-thumbnails {
    display: flex !important;
  }
}

.gallery-container {
  position: relative;
  width: 100%;
  min-height: 300px;
  overflow: hidden;
}

.gallery-pagination-wrapper {
  position: absolute;
  bottom: 20px;
  width: 100%;
  display: flex;
  justify-content: center;
  pointer-events: none;
}

.gallery-pagination {
  background: rgba(0,0,0,0.25);
  padding: 6px 10px;
  border-radius: 20px;
  display: flex;
  align-items: center;
  gap: 6px;
  backdrop-filter: blur(4px);
  -webkit-backdrop-filter: blur(4px);
  border: 1px solid rgba(255,255,255,0.1);
}

.pagination-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: rgba(255,255,255,0.5);
  transition: all 0.3s;
}

.pagination-dot.active {
  background: #ffffff;
  width: 14px;
  border-radius: 4px;
}

/* Image Zoom Modal */
.image-zoom-modal {
  --background: #000;
  /* Full screen on wide windows too, or the small dialog cuts the photo off. */
  --width: 100%;
  --height: 100%;
  --border-radius: 0;
}

.image-modal-close-btn {
  position: fixed;
  top: calc(var(--ion-safe-area-top) + 20px);
  right: 20px;
  z-index: 1000;
  --border-radius: 50%;
  --padding-start: 0;
  --padding-end: 0;
  width: 40px;
  height: 40px;
  --box-shadow: 0 4px 12px rgba(0,0,0,0.3);
}

.fullscreen-swiper {
  width: 100%;
  height: 100%;
  background: #000;
}

.swiper-zoom-container {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100%;
}

.zoom-photo {
  position: relative;
  max-width: 100%;
}

.zoom-photo > img {
  display: block;
  max-width: 100%;
  max-height: 100vh;
  max-height: 100dvh;
}

/* The back button floats over the top of the photo on phones, so the logo sits under it. */
.gallery-logo {
  top: calc(var(--ion-safe-area-top, 0px) + 64px);
  left: 16px;
}

@media (min-width: 768px) {
  .gallery-logo {
    top: 12px;
    left: 12px;
  }
}

:deep(.swiper-pagination-bullet) {
  background: #fff;
  opacity: 0.5;
}

:deep(.swiper-pagination-bullet-active) {
  background: var(--ion-color-carrot);
  opacity: 1;
}
</style>
