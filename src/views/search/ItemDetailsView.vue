<template>
  <ion-page>
    <ion-header class="ion-no-border immersive-header" :class="{ 'is-scrolled': isScrolled, 'has-ads': isNative && showAds, 'house-ad-top': adSlotCollapsed }">
      <!-- Native (mobile) AdMob banner -->
      <div v-if="isNative && showAds" id="ad-space-item-details" :style="adSpaceStyle(adSlotCollapsed)"></div>
      <ad-remove-line space-id="ad-space-item-details" />
      <!-- No house-ad fallback banner here — when there's no real ad, the
           sponsored slot instead appears further down the page, right
           before Description, so it doesn't delay the content someone
           opened this page to see (see the HouseAdNativeCard below). -->

      <app-header
        :title="$t('search.details.title')"
        show-back
        backRoute="/search"
        icon="none"
        :centerTitle="true"
        :transparent="!isScrolled"
        :contrast="!isScrolled"
      >
        <template #actions>
          <ion-item v-if="userId" button :detail="false" @click="openSaveModal" lines="none">
            <ion-icon :icon="isItemSaved ? bookmark : bookmarkOutline" slot="start" />
            <ion-label>{{ $t('search.details.save') }}</ion-label>
          </ion-item>

          <ion-item v-if="canEdit" button :detail="false" @click="editItem" lines="none">
            <ion-icon :icon="createOutline" slot="start" />
            <ion-label>{{ $t('search.details.edit') }}</ion-label>
          </ion-item>

          <ion-item button :detail="false" @click="share" lines="none">
            <ion-icon :icon="shareSocialOutline" slot="start" />
            <ion-label>{{ $t('search.details.share') }}</ion-label>
          </ion-item>

          <ion-item button :detail="false" @click="reportItem" lines="none">
            <ion-icon :icon="alertCircleOutline" slot="start" />
            <ion-label>{{ $t('search.details.report') }}</ion-label>
          </ion-item>
        </template>
      </app-header>
    </ion-header>




    <ion-content :scroll-events="true" @ionScroll="handleScroll" fullscreen>

      <div v-if="loading" class="skeleton-container">
        <!-- Hero image placeholder -->
        <ion-skeleton-text animated class="skeleton-hero" />

        <div class="ion-padding">
          <!-- Title & Subtitle/attribution -->
          <ion-skeleton-text animated class="skeleton-title-line" />
          <ion-skeleton-text animated class="skeleton-subtitle-line" />
          <ion-skeleton-text animated class="skeleton-meta-line" />

          <!-- Status badge capsule -->
          <ion-skeleton-text animated class="skeleton-status-badge" />

          <!-- Available At header + Store circles -->
          <div class="skeleton-section-group">
            <ion-skeleton-text animated class="skeleton-section-title" />
            <div class="skeleton-stores-row">
              <ion-skeleton-text animated class="skeleton-store-circle" />
              <ion-skeleton-text animated class="skeleton-store-circle" />
            </div>
          </div>

          <!-- Description block -->
          <div class="skeleton-section-group">
            <ion-skeleton-text animated class="skeleton-section-title" />
            <ion-skeleton-text animated class="skeleton-desc-line" />
          </div>

          <!-- Tags row -->
          <div class="skeleton-section-group">
            <ion-skeleton-text animated class="skeleton-section-title" />
            <div class="skeleton-tags-row">
              <ion-skeleton-text animated class="skeleton-tag-pill" />
              <ion-skeleton-text animated class="skeleton-tag-pill" />
              <ion-skeleton-text animated class="skeleton-tag-pill" />
            </div>
          </div>

          <!-- Ingredients list -->
          <div class="skeleton-section-group">
            <ion-skeleton-text animated class="skeleton-section-title" />
            <div class="skeleton-ingredients-list">
              <ion-skeleton-text animated class="skeleton-ingredient-item" />
              <ion-skeleton-text animated class="skeleton-ingredient-item" />
              <ion-skeleton-text animated class="skeleton-ingredient-item" />
              <ion-skeleton-text animated class="skeleton-ingredient-item" />
            </div>
          </div>
        </div>
      </div>

      <!-- Opened from a card: the card's data paints at once, the rest fills in when the product row arrives -->
      <div v-else-if="shown">
        <!-- Swiper carousel for images -->
        <div class="hero-wrapper">
        <!-- The card's photo (already cached) shows until the full-size one has loaded -->
        <img
            v-if="previewThumb && !heroImageLoaded && shown.photo_front_url"
            :src="previewThumb"
            class="hero-thumb"
            alt=""
            aria-hidden="true"
            @error="previewThumb = null"
        />
        <Swiper
            v-if="shown.photo_front_url || shown.photo_back_url"
            :modules="modules"
            :scrollbar="true"
            :slides-per-view="1"
            :pagination="{ clickable: true }"
            class="product-swiper"
        >
          <SwiperSlide v-if="shown.photo_front_url">
            <img
                :src="shown.photo_front_url"
                :alt="$t('ui.item.frontImage')"
                style="width: 100%; height: 100%; object-fit: cover; cursor: pointer;"
                @click="openImageModal(0)"
                @load="heroImageLoaded = true"
            />
          </SwiperSlide>
          <SwiperSlide v-if="shown.photo_back_url">
            <img
                :src="shown.photo_back_url"
                :alt="$t('ui.item.backImage')"
                style="width: 100%; height: 100%; object-fit: cover; cursor: pointer;"
                @click="openImageModal(1)"
            />
          </SwiperSlide>
        </Swiper>
        </div>

        <!-- Details below the slider -->
        <div 
          :class="[
            'details-container', 
            shown.partner_tier ? 'tier-' + shown.partner_tier.toLowerCase() : ''
          ]"
        >
          <!-- Premium Flare for Gold/Silver -->
          <div v-if="['gold', 'silver'].includes(String(shown.partner_tier || '').toLowerCase())" class="premium-flare"></div>

          <div class="ion-padding" style="position: relative; z-index: 2;">
            <!-- Details: one continuous sheet from title through ingredients,
                 sections separated by spacing alone (no hairlines/boxes),
                 closer to a flowing product-detail page. -->
            <div class="details-flow">
            <div class="hero-card info-card">
              <!-- The verdict is why people open this page, so it leads -->
              <div v-if="shown.status" class="verdict-banner" :class="verdictClass" data-testid="verdict-banner">
                <ion-icon :icon="verdictIcon" aria-hidden="true" />
                <span>{{ $t(`search.status.${shown.status}`) }}</span>
              </div>
              <ion-skeleton-text v-else animated class="skeleton-verdict-banner" />

              <!-- When the verdict last changed, and why we can say so -->
              <!-- Held until the verdict info is in, so the date never switches under the reader -->
              <div v-if="!item || !verdictInfoLoaded" class="verdict-note" aria-busy="true">
                <ion-skeleton-text animated class="skeleton-verdict-line" />
              </div>
              <div v-else-if="verdictChange || lastUpdatedLabel" class="verdict-note" data-testid="verdict-note">
                <p v-if="verdictChange" class="verdict-note-change">
                  <ion-icon :icon="informationCircleOutline" />
                  <span>
                    {{ $t('search.verdictNote.changed', { from: $t(`search.status.${verdictChange.from}`), date: verdictChange.when }) }}
                    <template v-if="verdictChange.ingredientsChanged">
                      {{ $t('search.verdictNote.ingredientsUpdated') }}
                    </template>
                  </span>
                </p>
                <p v-if="lastUpdatedLabel" class="verdict-note-updated">
                  {{ $t('search.verdictNote.lastUpdated', { date: lastUpdatedLabel }) }}
                </p>
              </div>

              <div class="title-row">
                <h2 class="product-title">{{ shown.name }}</h2>
                <love-button v-if="item?.id" :product-id="item.id" source="details" />
                <div v-if="showTierBadge && shown.partner_tier" class="premium-badge-wrapper">
                  <div :class="['premium-badge-pill', shown.partner_tier.toLowerCase()]">
                    <ion-icon :icon="sparkles" />
                    <span>{{ shown.partner_tier.toUpperCase() }}</span>
                  </div>
                </div>
              </div>

              <!-- Barcode row -->
              <p class="barcode-row">
                <!-- Left side: barcode(s) -->
                <span class="barcode-wrapper">
                  <ion-icon :icon="barcodeOutline" />
                  <small>{{ [shown.barcode, ...alternateBarcodes].join(', ') }}</small>
                </span>

                <!-- Right side: category -->
                <small class="category-text">{{ $te('search.categoriesList.' + categoryName) ? $t('search.categoriesList.' + categoryName) : categoryName }}</small>
              </p>

              <p v-if="shown.author?.public_profile" class="attribution-text">
                {{ $t('home.addedBy', { author: shown.author.display_name }) }} - {{ fromNowToTaipei(shown.created_at) }}
              </p>
              <p v-else-if="shown.created_at" class="attribution-text">
                {{ $t('home.added') }} {{ fromNowToTaipei(shown.created_at) }}
              </p>
              <ion-skeleton-text v-else animated class="skeleton-attribution-line" />


              <!-- Provided by (brand/merchant partner; campus partners have their own card below) -->
              <div
                  v-if="showProvidedBy && item?.partner"
                  class="provided-by-row"
                  role="button"
                  tabindex="0"
                  @click="goToPartner(item.partner.id)"
              >
                <img v-if="item.partner.logo_url" :src="item.partner.logo_url" alt="" class="provided-by-logo" />
                <span class="provided-by-text">
                  {{ $t('home.houseAdProvider.providedBy', { name: item.partner.name }) }}
                </span>
              </div>
            </div>

            <!-- Everything below needs the product row -->
            <template v-if="item">
            <!-- Produced By (Campus Partner) -->
            <div
                v-if="item?.partner?.partner_type === 'campus' && item?.partner?.partner_tier === 'gold'"
                class="info-card"
            >
              <h3 class="section-heading">{{ $t('search.details.producedBy') }}</h3>

              <div
                  class="gold-cert-card"
                  role="button"
                  tabindex="0"
                  @click="goToPartner(item.partner.id)"
              >
                <!-- Glow layer -->
                <div class="gold-glow"></div>

                <!-- Content -->
                <div class="gold-cert-content">
                  <div class="gold-cert-left">
                    <img
                        v-if="item.partner.logo_url"
                        :src="item.partner.logo_url"
                        alt="logo"
                        class="gold-cert-logo"
                    />

                    <div class="gold-cert-text">
                      <div class="gold-cert-name">
                        {{ item.partner.name }}
                      </div>
                      <div class="premium-verified-tag">
                        {{ $t('home.partnerTier', { tier: (item.partner.partner_tier || '').toUpperCase() }) }} • {{ $t('partner.verifiedLabelShort') || $t('ui.item.verified') }}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <!-- Certified By (Gold Partner) -->
            <div
                v-if="!loadingCertifications && certifications.length"
                class="info-card"
            >
              <h3 class="section-heading">{{ $t(certifications.every(c => c.partner.partner_type === 'halal_body') ? 'search.details.certifiedBy' : 'explore.details.affiliatedWith') }}</h3>

              <div
                  v-for="c in certifications"
                  :key="c.partner.id"
                  class="gold-cert-card"
                  role="button"
                  tabindex="0"
                  @click="goToPartner(c.partner.id)"
              >
                <!-- Glow layer -->
                <div class="gold-glow"></div>

                <!-- Content -->
                <div class="gold-cert-content">
                  <div class="gold-cert-left">
                    <img
                        v-if="c.partner.logo_url"
                        :src="c.partner.logo_url"
                        alt="logo"
                        class="gold-cert-logo"
                    />

                      <div class="gold-cert-text">
                        <div class="gold-cert-name">
                          {{ c.partner.name }}
                        </div>
                        <div class="premium-verified-tag">
                          {{ $t('home.partnerTier', { tier: (c.partner.partner_tier || '').toUpperCase() }) }} • {{ $t('partner.verifiedLabelShort') || $t('ui.item.verified') }}
                        </div>
                      </div>
                  </div>
                </div>
              </div>
            </div>

              <!-- Stores where this product is available -->
              <div v-if="item.stores?.length" class="info-card">
                <h3 class="section-heading">{{ $t('search.details.availableAt') }}</h3>
                <StoreLogoBar
                    :stores="item.stores"
                    mode="readonly"
                />
              </div>

              <!-- Sponsored card — appears here (scrolled into view) rather
                   than glued to the top, so it doesn't delay the content
                   someone opened this page to see. Same as PlaceDetailsView:
                   partner/trip sponsors only, gold tier only, and skipped
                   entirely when this product is itself a gold partner's.
                   Always shown alongside the real banner (not just as a
                   fallback when it fails to fill) — same always-on treatment
                   as the recurring native cards in Search/Explore/Trip/Store. -->
              <HouseAdNativeCard
                  v-if="showAds && String(item?.partner_tier || '').toLowerCase() !== 'gold'"
                  class="item-sponsored-card"
                  mode="trip"
                  :only-kinds="['partner', 'trip']"
                  :only-tiers="['gold', 'silver']"
                  :slot="0"
              />

              <!-- Description -->
              <div class="info-card">
                <h3 class="section-heading">{{ $t('search.details.description') }}</h3>
                <h5
                    class="description-text ion-no-margin"
                    v-html="highlightedDescription"
                ></h5>
              </div>

              <!-- Tags -->
              <div v-if="item.tags && item.tags.length > 0" class="info-card">
                <h3 class="section-heading">{{ $t('addPlace.tagsAndCategories', 'Tags') }}</h3>
                <div class="tag-chips" style="display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px;">
                  <ion-chip v-for="tag in item.tags" :key="tag" style="margin: 0; font-size: 12px; height: 24px; padding: 0 10px;">
                    <ion-label>{{ tag }}</ion-label>
                  </ion-chip>
                </div>
              </div>

              <!-- Ingredients -->
              <div class="info-card ingredients-card">
                <h3 class="section-heading">{{ $t('search.details.ingredients') }}</h3>

                <ul class="ingredients-list">
                  <li v-for="(ing, idx) in visibleIngredients"
                      :key="idx"
                      v-html="ing.html">
                  </li>
                </ul>

                <!-- Toggle button -->
                <div v-if="highlightedIngredients.length > maxVisible" class="ion-margin-top">
                  <ion-button
                      fill="clear"
                      size="small"
                      color="carrot"
                      @click="showAllIngredients = !showAllIngredients"
                  >
                    {{ !showAllIngredients ? $t('search.details.viewMore') : $t('search.details.viewLess') }}
                  </ion-button>
                </div>

                <!-- Color Legend -->
                <div v-if="usedColors.length" class="ion-margin-top ingredient-legend">
                  <h3 class="section-heading">{{ $t('search.details.colorLegend') }}</h3>
                  <div class="legend-chips">
                    <ion-chip
                        v-for="color in usedColors"
                        :key="color"
                        :class="colorToChipClass(color)"
                    >
                      {{ $t(colorLabels[color]) }}
                    </ion-chip>
                  </div>
                </div>
              </div>
            </template>
            <div v-else class="preview-rest" aria-busy="true">
              <div class="skeleton-section-group">
                <ion-skeleton-text animated class="skeleton-section-title" />
                <ion-skeleton-text animated class="skeleton-desc-line" />
              </div>
              <div class="skeleton-section-group">
                <ion-skeleton-text animated class="skeleton-section-title" />
                <div class="skeleton-ingredients-list">
                  <ion-skeleton-text animated class="skeleton-ingredient-item" />
                  <ion-skeleton-text animated class="skeleton-ingredient-item" />
                  <ion-skeleton-text animated class="skeleton-ingredient-item" />
                  <ion-skeleton-text animated class="skeleton-ingredient-item" />
                </div>
              </div>
            </div>
            </div>

            <!-- Related Products (queried when scrolled near) -->
            <LazySection v-if="item" placeholder-height="1px" @load="onRelatedSectionVisible">
            <div v-if="relatedProducts.length" class="related-section">
              <h3 class="section-heading">{{ $t('search.details.relatedProducts') }}</h3>
              <div class="discover-grid">
                <ion-card
                    v-for="p in relatedProducts"
                    :key="p.barcode"
                    class="discover-item"
                    :class="p.partner_tier ? 'tier-card-' + p.partner_tier.toLowerCase() : ''"
                    button
                    @click="openRelated(p)"
                >
                  <div v-if="p.partner_tier" class="tier-badge" :class="p.partner_tier.toLowerCase()">
                    <ion-icon :icon="sparkles" />
                    {{ p.partner_tier.toUpperCase() }}
                  </div>

                  <div v-if="p.partner_tier === 'Gold' || p.partner_tier === 'Silver'" class="premium-flare"></div>

                  <img
                      :src="p.photo_front_url || '/placeholders/product.svg'"
                      alt="product"
                      class="discover-img"
                  />
                  <ion-label class="discover-label">
                    <div class="discover-meta-row">
                      <ion-chip
                          :class="statusToChipClass(p.status)"
                          style="margin: 0; height: 20px; font-weight: 700; border-radius: 6px;"
                      >
                        {{ $t('search.status.' + p.status) }}
                      </ion-chip>
                    </div>
                    <h3 :class="p.partner_tier ? 'product-name-' + p.partner_tier.toLowerCase() : ''">
                      {{ p.name }}
                    </h3>
                    <div class="discover-footer">
                      <p>{{ fromNowToTaipei(p.created_at) }}</p>
                      <span v-if="p.partner_tier" class="premium-verified-tag">{{ $t('search.officialPartner') }}</span>
                    </div>
                  </ion-label>
                </ion-card>
              </div>
            </div>

            </LazySection>

            <!-- Audit History Log (queried when scrolled near) -->
            <LazySection v-if="item" placeholder-height="1px">
              <AuditHistoryLog ref="auditLogRef" entityType="product" :entityId="item.id" :createdAt="item.created_at" />
            </LazySection>
          </div>
        </div>

      </div>
      <!-- Not found: the contribution modal below is the actual prompt — no need for a blank/errorish page behind it -->
      <p v-else-if="!showContributionPrompt" class="ion-text-center ion-margin-top">❌ {{ $t('search.details.no-item') }}</p>
    </ion-content>

    <!-- 🟢 Fullscreen Image Modal -->
    <ion-modal :is-open="showImageModal" @didDismiss="closeImageModal">
      <ion-content fullscreen>
        <!-- Floating Close Button -->
        <ion-button
            fill="solid"
            color="carrot"
            class="image-modal-close-btn"
            @click="closeImageModal"
        >
          ✕
        </ion-button>

        <!-- Swiper Gallery with Zoom -->
        <Swiper
            :modules="[Pagination, Zoom]"
            :zoom="true"
            :slides-per-view="1"
            :pagination="{ clickable: true }"
            :initial-slide="activeImageIndex"
            class="fullscreen-swiper"
        >
          <SwiperSlide v-if="shown?.photo_front_url">
            <div class="swiper-zoom-container">
              <img :src="shown.photo_front_url" :alt="$t('ui.item.frontImage')" />
            </div>
          </SwiperSlide>
          <SwiperSlide v-if="shown?.photo_back_url">
            <div class="swiper-zoom-container">
              <img :src="shown.photo_back_url" :alt="$t('ui.item.backImage')" />
            </div>
          </SwiperSlide>
        </Swiper>
      </ion-content>
    </ion-modal>

    <save-product-sheet
      v-if="item"
      :open="showSaveModal"
      :product-id="item.id"
      :product-name="item.name"
      :product-photo="item.photo_front_url"
      :barcode="item.barcode"
      source="details"
      @saved="onProductSaved"
      @dismiss="showSaveModal = false"
    />

        <!-- ✏️ Edit Product Modal -->
    <ion-modal :is-open="showEditModal" @didDismiss="closeEditModal">
      <AddProductView
        v-if="item"
        :edit-product="item"
        @updated="handleProductUpdated"
        @close="closeEditModal"
      />
    </ion-modal>

    <!-- Contribution Prompt Modal -->
    <ion-modal :is-open="showContributionPrompt" class="contribution-modal" @didDismiss="dismissContributionPrompt">
      <div class="modal-wrapper ion-padding">
        <div class="modal-header ion-text-center">
           <div class="icon-circle">
             <ion-icon :icon="sparklesOutline" color="carrot" />
           </div>
           <h2 class="modal-title">
             {{ popular?.popular ? $t('popularBarcode.badge') : $t('scanIngredients.scan.contributionPrompt.title') }}
           </h2>
        </div>

        <div class="modal-body">
          <p v-if="popular?.popular" class="main-message">
            <strong>{{ barcode }}</strong>
            <br><br>
            {{ $t('popularBarcode.title') }}. {{ $t('popularBarcode.message') }}
            <template v-if="popular.bonus"> {{ $t('popularBarcode.bonus', { xp: popular.bonus }) }}</template>
          </p>

          <p v-else class="main-message">
            {{ $t('search.details.no-item') }}: <strong>{{ barcode }}</strong>.
            <br><br>
            {{ $t('scanIngredients.scan.contributionPrompt.message', { name: barcode, status: $t('search.status.Unknown') }) }}
          </p>

          <div class="motivation-box">
             <div class="islamic-ornament">📿</div>
             <p class="religious-text">
               {{ $t('scanIngredients.scan.contributionPrompt.motivation') }}
             </p>
          </div>
        </div>

        <div class="modal-footer">
          <ion-button expand="block" color="carrot" class="action-btn" @click="addFromPrompt">
            <ion-icon slot="start" :icon="addOutline" />
            {{ popular?.popular ? $t('popularBarcode.action') : $t('scanIngredients.scan.contributionPrompt.action') }}
          </ion-button>
          <ion-button expand="block" fill="clear" color="medium" @click="dismissContributionPrompt">
            {{ $t('scanIngredients.scan.contributionPrompt.skip') }}
          </ion-button>
        </div>

      </div>
    </ion-modal>

    <!-- Toasts for save actions -->
    <ion-toast
      :is-open="showSuccessToast"
      :message="toastMessage"
      :duration="2000"
      color="success"
      position="bottom"
      @didDismiss="showSuccessToast = false"
    />
    <ion-toast
      :is-open="showWarningToast"
      :message="toastMessage"
      :duration="2000"
      color="warning"
      position="bottom"
      @didDismiss="showWarningToast = false"
    />
    <ion-toast
      :is-open="showErrorToast"
      :message="toastMessage"
      :duration="2000"
      color="danger"
      position="bottom"
      @didDismiss="showErrorToast = false"
    />
  </ion-page>
</template>

<script setup lang="ts">
import { pushOrBack } from '@/utils/pushOrBack'
import AdRemoveLine from '@/components/ads/AdRemoveLine.vue'
import {
  IonPage,
  IonContent, IonSkeletonText, IonChip, IonButton, IonHeader, IonModal,
  IonIcon, IonItem, IonLabel, IonCard, IonToast,
  popoverController, onIonViewDidEnter, onIonViewWillEnter, onIonViewWillLeave
} from '@ionic/vue'
import { onMounted, ref, nextTick, computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { useIonRouter } from '@ionic/vue'
import { Capacitor } from '@capacitor/core'
import HouseAdNativeCard from '@/components/ads/HouseAdNativeCard.vue'
import { supabase } from '@/plugins/supabaseClient'
import { isGuestUser } from '@/services/GuestScanService'
import { checkPopularBarcode, type PopularBarcode } from '@/services/PopularBarcodeService'
import {Swiper, SwiperSlide} from "swiper/vue";
import {Pagination, Zoom} from "swiper/modules";
import 'swiper/css'
import 'swiper/css/pagination'
import 'swiper/css/zoom'
import AppHeader from "@/components/AppHeader.vue";
import AuditHistoryLog from "@/components/AuditHistoryLog.vue";
import LazySection from "@/components/LazySection.vue";
import { handOffProduct, peekProductPreview, runAfterPaint, type ProductPreview } from "@/services/detailHandoff";
import {
  alertCircleOutline,
  barcodeOutline,
  createOutline,
  bookmarkOutline,
  bookmark,
  addOutline,
  sparkles,
  star,
  shieldCheckmarkOutline,
  informationCircleOutline,
  shareSocialOutline,
  sparklesOutline, // Added for contribution prompt
  checkmarkCircleOutline, closeCircleOutline, helpCircleOutline
} from "ionicons/icons";
import AddProductView from "@/views/add-product/AddProductView.vue";
import { userRole } from '@/composables/userProfile'
import { isAdFree } from '@/composables/useSubscriptionStatus'
import { useAdSlotCollapsed, adSpaceStyle } from '@/composables/useAdFallback'
import { ActivityLogService } from "@/services/ActivityLogService";
import { useDiscoveryQuest } from "@/composables/useDiscoveryQuest";
import { useLoves } from "@/composables/useLoves";
import LoveButton from "@/components/discover/LoveButton.vue";
import SaveProductSheet from '@/components/SaveProductSheet.vue'
import { useSavedItems } from '@/composables/useSavedItems'
import { scheduleBannerUpdate } from '@/plugins/admob'

const showContributionPrompt = ref(false) // Added state
const popular = ref<PopularBarcode | null>(null)
const auditLogRef = ref<InstanceType<typeof AuditHistoryLog> | null>(null)

const showEditModal = ref(false)
const route = useRoute()
const ionRouter = useIonRouter()
const router = useRouter()
const barcode = route.params.barcode as string
const { t } = useI18n()

const isScrolled = ref(false)
const handleScroll = (ev: any) => {
  isScrolled.value = ev.detail.scrollTop > 80
}

const { startDwell, cancelDwell } = useDiscoveryQuest()
const loves = useLoves()

/** Learn this product's public love count and whether the viewer has loved it (RLS only returns the viewer's own row). */
async function seedLoveState(productId: string, loveCount: number) {
  loves.seed([{ id: productId, viewerLoved: false, loveCount }])
  const { data: sess } = await supabase.auth.getSession()
  const uid = sess?.session?.user?.id
  if (!uid || sess?.session?.user?.is_anonymous) return
  const { data } = await supabase.from('product_loves').select('product_id').eq('product_id', productId).eq('user_id', uid).maybeSingle()
  if (data) loves.seed([{ id: productId, viewerLoved: true, loveCount }])
}
let viewActive = false
onIonViewDidEnter(() => {
  scheduleBannerUpdate()
  viewActive = true
  if (item.value?.id) startDwell(item.value.id)
})
onIonViewWillLeave(() => { viewActive = false; cancelDwell() })

const loading = ref(true)
const isNative = ref(Capacitor.isNativePlatform())
const adSlotCollapsed = useAdSlotCollapsed('ad-space-item-details', isAdFree)
const modules = [Pagination, Zoom];

const showAllIngredients = ref(false)
const maxVisible = 5

const ingredientDictionary = ref<Record<string, string>>({});

const showSaveModal = ref(false);
const savedItems = useSavedItems();
const isItemSaved = computed(() => !!item.value && savedItems.isSaved(item.value.id));

const showSuccessToast = ref(false);
const showWarningToast = ref(false);
const showErrorToast = ref(false);
const toastMessage = ref('');

import type { Product } from '@/types/Product'
import dayjs from "dayjs";
import utc from "dayjs/plugin/utc";
import timezone from "dayjs/plugin/timezone";
import relativeTime from "dayjs/plugin/relativeTime";
import StoreLogoBar from "@/components/StoreLogoBar.vue";
import {highlightIngredients} from "@/utils/useIngredientHighlighter";
import { statusToChipClass } from '@/utils/ingredientHelpers'

type RelatedProduct = {
  barcode: string
  name: string
  status: string
  photo_front_url?: string | null
  product_category_id: number | null
  created_at: string
  partner_tier?: string | null
}

type ProductCertification = {
  certified_at: string | null
  partner: {
    id: string
    name: string
    logo_url: string | null
    partner_tier: 'gold' | 'silver' | 'bronze' | null
    partner_type?: string | null
    verified: boolean
  }
}

const certifications = ref<ProductCertification[]>([])
const loadingCertifications = ref(false)


const item = ref<Product | null>(null)

// Opened from a card: what the card knew (name, photo, verdict...) until the product row arrives.
const preview = ref<ProductPreview | null>(null)
const previewThumb = ref<string | null>(null)
const heroImageLoaded = ref(false)
type ShownProduct = {
  barcode: string
  name: string
  status?: string
  photo_front_url?: string | null
  photo_back_url?: string | null
  partner_tier?: string | null
  created_at?: string
  author?: Product['author']
}
/** The product row once loaded, else the card's preview. Drives the header part of the page. */
const shown = computed<ShownProduct | null>(() => {
  if (item.value) return item.value
  const p = preview.value
  if (!p) return null
  return {
    barcode: p.barcode,
    name: p.name,
    status: p.status,
    photo_front_url: p.photo_front_url ?? null,
    photo_back_url: null,
    partner_tier: p.partner_tier ?? null,
    created_at: p.created_at,
    author: null,
  }
})
const VERDICT_LOOK: Record<string, { cls: string; icon: string }> = {
  'Halal': { cls: 'halal', icon: checkmarkCircleOutline },
  'Muslim-friendly': { cls: 'muslim-friendly', icon: shieldCheckmarkOutline },
  'Syubhah': { cls: 'syubhah', icon: alertCircleOutline },
  'Haram': { cls: 'haram', icon: closeCircleOutline }
}
const verdictClass = computed(() => VERDICT_LOOK[shown.value?.status ?? '']?.cls ?? 'unknown')
const verdictIcon = computed(() => VERDICT_LOOK[shown.value?.status ?? '']?.icon ?? helpCircleOutline)

// A partner is named once: in the "Certified by" / "Produced by" card when there is one,
// else in the "By ..." row, else as the tier badge beside the name.
const showProvidedBy = computed(() => {
  const partner = item.value?.partner
  if (!partner?.is_active || partner.partner_type === 'campus' || loadingCertifications.value) return false
  return !certifications.value.some(c => c.partner.id === partner.id)
})
const showTierBadge = computed(() => {
  if (!shown.value?.partner_tier || !item.value || loadingCertifications.value) return false
  const producedBy = item.value.partner?.partner_type === 'campus' && item.value.partner?.partner_tier === 'gold'
  return !certifications.value.length && !producedBy && !showProvidedBy.value
})
const categoryName = computed(() => item.value ? item.value.product_categories?.name : preview.value?.category)
// A product counts as discovered once its details stay open for DISCOVERY_DWELL_MS; the product may load after the page is already showing.
watch(() => item.value?.id, (id) => { if (id && viewActive) startDwell(id) })
const showImageModal = ref(false)
const activeImageIndex = ref(0)
const relatedProducts = ref<RelatedProduct[]>([])
const alternateBarcodes = ref<string[]>([])

const colorPriority: Record<string, number> = {
  "--ion-color-danger": 1,   // haram
  "--ion-color-warning": 2,  // syubhah
  "--ion-color-primary": 3,  // Muslim-friendly
  "--ion-color-success": 4,  // halal (usually not used in highlight)
  "none": 5                  // neutral / unknown
};


// If this page should show ads (set meta accordingly), keep this true and include the slot.
// If you used meta:{noAds:true} you can leave the slot out and keep showAds = false.
const showAds = computed(() => !isAdFree.value)

dayjs.extend(utc)
dayjs.extend(timezone)
dayjs.extend(relativeTime)

function fromNowToTaipei(dateString?: string) {
  if (!dateString) return ''
  return dayjs.utc(dateString).tz('Asia/Taipei').fromNow()
}

/**
 * "Last updated" and verdict-change notice. A product's verdict can change when its info is reviewed;
 * without a hint, users who saw a different verdict days earlier get confused (yearly survey, Nov 2026).
 */
interface VerdictInfo {
  last_updated_at: string | null
  status_changed_at: string | null
  previous_status: string | null
  ingredients_changed: boolean | null
}
const verdictInfo = ref<VerdictInfo | null>(null)
const verdictInfoLoaded = ref(false)
const VERDICT_CHANGE_NOTICE_DAYS = 60
const KNOWN_VERDICTS = ['Halal', 'Muslim-friendly', 'Syubhah', 'Haram']

async function loadVerdictInfo(productId?: string) {
  // On a refresh, keep the current note on screen until the new answer is in.
  if (!verdictInfoLoaded.value) verdictInfo.value = null
  if (!productId) { verdictInfoLoaded.value = true; return }
  try {
    const { data, error } = await supabase.rpc('product_verdict_info', { p_product_id: productId })
    verdictInfo.value = !error && data ? data as VerdictInfo : null
  } catch (err) {
    console.warn('Verdict info load failed:', err)
  } finally {
    verdictInfoLoaded.value = true
  }
}

function formatTaipeiDate(dateString?: string | null) {
  if (!dateString) return ''
  return dayjs.utc(dateString).tz('Asia/Taipei').format('D MMM YYYY')
}

const lastUpdatedLabel = computed(() => {
  const when = verdictInfo.value?.last_updated_at || item.value?.created_at
  return when ? formatTaipeiDate(when) : ''
})

// Only for a recent change from one real verdict to a different one (not "Unknown" -> first verdict).
const verdictChange = computed(() => {
  const info = verdictInfo.value
  const current = item.value?.status
  if (!info?.status_changed_at || !info.previous_status || !current) return null
  if (!KNOWN_VERDICTS.includes(info.previous_status) || info.previous_status === current) return null
  const ageDays = dayjs().diff(dayjs.utc(info.status_changed_at), 'day')
  if (ageDays > VERDICT_CHANGE_NOTICE_DAYS) return null
  return {
    from: info.previous_status,
    when: formatTaipeiDate(info.status_changed_at),
    ingredientsChanged: !!info.ingredients_changed,
  }
})

function goToAddProduct() {
  router.push({
    path: '/add',
    query: { barcode: barcode }
  })
}

// Closing the modal also fires didDismiss, which must not send a user who chose "add" to the product list.
let addingFromPrompt = false
function addFromPrompt() {
  addingFromPrompt = true
  showContributionPrompt.value = false
  goToAddProduct()
}

function dismissContributionPrompt() {
  showContributionPrompt.value = false
  if (addingFromPrompt) {
    addingFromPrompt = false
    return
  }
  // Skipping here means there's no item to show behind the modal — send the
  // user back to the product list instead of stranding them on a blank page.
  ionRouter.navigate('/search', 'back', 'replace')
}

function getColorFromHtml(html: string): string {
  const match = html.match(/var\((--ion-color-[^)]+)\)/)
  return match ? match[1] : "none"
}

async function fetchProductCertifications(productId: string) {
  loadingCertifications.value = true

  const { data, error } = await supabase
      .from('product_certifications')
      .select(`
      certified_at,
      partners:partner_id (
        id,
        name,
        logo_url,
        partner_tier,
        partner_type,
        verified
      )
    `)
      .eq('product_id', productId)
      .eq('status', 'active')

  if (!error && data) {
    certifications.value = (data as any[])
        .map(c => {
          const body = Array.isArray(c.partners) ? c.partners[0] : c.partners
          return {
            certified_at: c.certified_at,
            partner: body
          }
        })
        .filter(c => c.partner && (c.partner.partner_tier || '').toLowerCase() === 'gold') as ProductCertification[]
  }

  loadingCertifications.value = false
}

async function loadFoldersAndSavedState() {
  if (!userId.value || !item.value) return;
  await savedItems.load(userId.value, item.value.id);
}

async function openSaveModal() {
  await popoverController.dismiss();
  showSaveModal.value = true;
}

// The shared sheet saved (or tried to): show this page's own toast.
function onProductSaved(result: 'saved' | 'already_saved' | 'error') {
  if (result === 'saved') {
    toastMessage.value = t('search.details.itemSavedSuccess');
    showSuccessToast.value = true;
  } else if (result === 'already_saved') {
    toastMessage.value = t('search.details.itemAlreadySaved');
    showWarningToast.value = true;
  } else {
    toastMessage.value = t('search.details.saveFailed');
    showErrorToast.value = true;
  }
}

async function fetchRelatedProducts() {
  if (!item.value?.product_category_id) return

  const firstWord = item.value.name.split(" ")[0].toLowerCase()

  const { data, error } = await supabase
      .from("products")
      .select("barcode, name, status, photo_front_url, product_category_id, created_at, partner:partners(partner_tier)")
      .eq("approved", true)
      .eq("is_archived", false)
      .eq("product_category_id", item.value.product_category_id)
      .neq("barcode", item.value.barcode)
      .order("created_at", { ascending: false })
      .limit(100)

  if (!error && data) {
    // 🟢 Flatten partner_tier for sorting
    const flattenedData = data.map((p: any) => ({
      ...p,
      partner_tier: Array.isArray(p.partner) ? p.partner[0]?.partner_tier : p.partner?.partner_tier
    }))

    // Define priorities
    const tierPriority: Record<string, number> = {
      'gold': 1,
      'silver': 2,
      'bronze': 3
      // undefined/null -> 4
    }

    const statusPriority: Record<string, number> = {
      'Halal': 1,
      'Muslim-friendly': 2,
      'Syubhah': 3,
      'Haram': 4,
      'Unknown': 5
    }

    // Merge and sort
    const combined = [...flattenedData]
    
    combined.sort((a, b) => {
      // 1. Priority by Partner Tier (Case-insensitive)
      const tierA = (a.partner_tier || '').toLowerCase();
      const tierB = (b.partner_tier || '').toLowerCase();
      const tA = tierPriority[tierA] || 4
      const tB = tierPriority[tierB] || 4
      if (tA !== tB) return tA - tB

      // 2. Priority by status (Normalize for comparison)
      const sA = a.status || 'Unknown'
      const sB = b.status || 'Unknown'
      const pA = statusPriority[sA] || 99
      const pB = statusPriority[sB] || 99
      if (pA !== pB) return pA - pB

      // 3. Priority by similarity (brand match)
      const aSimilar = a.name.toLowerCase().includes(firstWord)
      const bSimilar = b.name.toLowerCase().includes(firstWord)
      if (aSimilar && !bSimilar) return -1
      if (!aSimilar && bSimilar) return 1

      // 4. Newest first
      return dayjs(b.created_at).valueOf() - dayjs(a.created_at).valueOf()
    })

    // Deduplicate and cap visibility
    const cap = combined.slice(0, 15)
    relatedProducts.value = Array.from(
        new Map(cap.map(p => [p.barcode, p])).values()
    )
  }
}



function openImageModal(index: number) {
  if (item.value) {
    ActivityLogService.log("product_image_open", {
      barcode: item.value.barcode,
      product_name: item.value.name,
      image: index === 0 ? "front" : "back"
    });
  }

  activeImageIndex.value = index;
  showImageModal.value = true;
}

function closeImageModal() {
  showImageModal.value = false
}

const userId = ref<string | null>(null)

const canEdit = computed(() => {
  if (!item.value) return false
  const role = userRole.value || ''
  if (['admin', 'contributor'].includes(role)) return true
  return !!(userId.value && item.value.added_by === userId.value)
})

async function editItem() {
  if (item.value) {
    ActivityLogService.log("product_edit_click", {
      barcode: item.value.barcode,
      product_name: item.value.name
    });
    
    await popoverController.dismiss();
    showEditModal.value = true;
  }
}

async function reportItem() {
  if (item.value) {
    if (!userId.value) {
      // If not logged in, we need to dismiss the popover first then redirect
      await popoverController.dismiss();
      router.push({
        path: '/login',
        query: { redirect: route.fullPath }
      });
      return;
    }

    ActivityLogService.log("product_report_click", {
      barcode: item.value.barcode,
      product_name: item.value.name
    });

    try {
      // Safely attempt to dismiss any overlay before navigating
      await popoverController.dismiss();
    } catch (e) {
      // No popover found, which is fine
    }

    router.push(`/report/${item.value!.barcode}`);
  }
}


function closeEditModal() {
  showEditModal.value = false
}

function goToPartner(id: string) {
  ActivityLogService.log("partner_click", {
    partner_id: id,
    source: "product_detail"
  })

  pushOrBack(router, `/partner/${id}`)
}

async function handleProductUpdated() {
  showEditModal.value = false
  const { data, error } = await supabase
      .from('products')
      .select(`
    *,
    product_categories ( id, name ),
    product_stores (
      store_id,
      stores ( id, name, logo_url )
    )
  `)
      .eq('barcode', barcode)
      .maybeSingle()

  if (!error && data) {
    item.value = {
      ...data,
      author: null,
      stores: data.product_stores?.map((ps: any) => ps.stores) || []
    }

    if (data.added_by) {
      const { data: authorData } = await supabase
        .from('user_profiles')
        .select('display_name, public_profile')
        .eq('id', data.added_by)
        .maybeSingle()
      if (authorData && item.value) {
        item.value.author = authorData
      }
    }
    auditLogRef.value?.fetchLogs()
  }
}

const visibleIngredients = computed(() => {
  if (!highlightedIngredients.value) return []
  return showAllIngredients.value
      ? highlightedIngredients.value
      : highlightedIngredients.value.slice(0, maxVisible)
})

type HighlightedIngredient = {
  html: string
  highlighted: boolean
}

const highlightedIngredients = computed(() => {
  if (!item.value || !item.value.ingredients) return []

  // 🚫 If product is Halal → no highlighting
  if (item.value.status === "Halal") {
    return item.value.ingredients
        .split(",")
        .map((p: string) => ({ html: p.trim(), highlighted: false }))
        .filter(p => p.html.length > 0)
  }

  // ✅ use the new helper
  return highlightIngredients(
      item.value.ingredients,
      ingredientDictionary.value,
      item.value.status
  ).sort((a: HighlightedIngredient, b: HighlightedIngredient) => {
    const colorA = getColorFromHtml(a.html)
    const colorB = getColorFromHtml(b.html)

    return colorPriority[colorA] - colorPriority[colorB]
  })
})


const usedColors = computed(() => {
  if (!highlightedIngredients.value) return []
  // 🚫 Skip if Halal
  if (item.value?.status === 'Halal') return []

  const colorSet = new Set<string>()
  highlightedIngredients.value.forEach(ing => {
    if (ing.highlighted) {
      const match = ing.html.match(/var\((--ion-color-[^)]+)\)/)
      if (match) colorSet.add(match[1])
    }
  })
  return Array.from(colorSet)
})

const highlightedDescription = computed(() => {
  if (!item.value?.description) return ""

  // Words to highlight (lowercase check)
  const keywords: Record<string, string> = {
    "halal": "--ion-color-success",
    "muslim-friendly": "--ion-color-primary",
    "vegan": "--ion-color-primary",
    "syubhah": "--ion-color-warning",
  }

  let text = item.value.description

  // Replace each keyword with a span
  for (const [word, color] of Object.entries(keywords)) {
    const regex = new RegExp(`(${word})`, "gi")
    text = text.replace(
        regex,
        `<span style="font-weight:600; color: var(${color});">$1</span>`
    )
  }

  return text
})


// Map CSS colors to translation keys
const colorLabels: Record<string, string> = {
  '--ion-color-success': 'search.details.legend.halal',
  '--ion-color-primary': 'search.details.legend.muslimFriendly',
  '--ion-color-warning': 'search.details.legend.syubhah',
  '--ion-color-danger': 'search.details.legend.haram'
}

function colorToChipClass(color: string): string {
  switch (color) {
    case '--ion-color-success':
      return 'chip-success'
    case '--ion-color-primary':
      return 'chip-primary'
    case '--ion-color-warning':
      return 'chip-warning'
    case '--ion-color-danger':
      return 'chip-danger'
    default:
      return 'chip-medium'
  }
}

let relatedWanted = false   // the Related Products section has been scrolled near

function onRelatedSectionVisible() {
  if (relatedWanted) return
  relatedWanted = true
  if (item.value) fetchRelatedProducts()
}

async function loadProductData() {
  // Re-entering (back from a report or an edit) keeps the page on screen while it refreshes.
  // A new open starts from the card's preview, or the skeleton.
  if (!item.value) {
    const p = peekProductPreview(barcode)
    preview.value = p
    previewThumb.value = p?.thumb && p.thumb !== p.photo_front_url ? p.thumb : null
    heroImageLoaded.value = false
    loading.value = !p
  }

  try {
    // Kick these off now but don't let them gate the found/not-found signal —
    // they're not needed to answer "does this item exist".
    const userPromise: Promise<void> = (async () => {
      const { data: { user } } = await supabase.auth.getUser()
      if (user) userId.value = user.id
    })().catch(err => console.error('Auth lookup failed:', err))

    ;(async () => {
      const { data, error } = await supabase
          .from('ingredient_highlights')
          .select('keyword, color')

      if (error) {
        console.error('Highlights load error:', error)
      } else if (data) {
        ingredientDictionary.value = Object.fromEntries(
            data.map(h => [h.keyword, h.color])
        )
      }
    })().catch(err => console.error('Highlights load failed:', err))

    // The one query that decides "found" vs "not found" — resolves on its
    // own so that signal reaches the user as fast as possible.
    const productResult = await supabase
        .from('products')
        .select(`
          *,
          product_categories ( id, name ),
          product_stores (
            store_id,
            stores ( id, name, logo_url )
          ),
          partner:partners(id, name, partner_tier, partner_type, logo_url, verified, is_active)
        `)
        .eq('barcode', barcode)
        .maybeSingle()
    let prodData = productResult.data
    const prodError = productResult.error

    // This barcode might have been merged into another product — before
    // treating it as genuinely unknown, check whether it now resolves to a
    // survivor product via product_barcodes.
    let resolvedAliasBarcode: string | null = null
    if (!prodData && !prodError) {
      const { data: aliasData } = await supabase
          .from('product_barcodes')
          .select(`
            products (
              *,
              product_categories ( id, name ),
              product_stores (
                store_id,
                stores ( id, name, logo_url )
              ),
              partner:partners(id, name, partner_tier, partner_type, logo_url, verified, is_active)
            )
          `)
          .eq('barcode', barcode)
          .maybeSingle()

      const aliasedProduct: any = Array.isArray(aliasData?.products) ? aliasData?.products[0] : aliasData?.products
      if (aliasedProduct) {
        prodData = aliasedProduct
        resolvedAliasBarcode = aliasedProduct.barcode
      }
    }

    // ✅ product
    if (prodError) {
      console.error('Product load error:', prodError)
      preview.value = null // as before: the "no item" message, not a half-filled page
    } else if (prodData) {
      const partnerBody = Array.isArray(prodData.partner) ? prodData.partner[0] : prodData.partner
      const product: Product = {
        ...prodData,
        author: null,
        partner: partnerBody,
        partner_tier: partnerBody?.partner_tier,
        stores: prodData.product_stores?.map((ps: any) => ({
          id: ps.stores.id as string,
          name: ps.stores.name,
          logo_url: ps.stores.logo_url ?? undefined,
        })) || []
      }

      // ✅ assign once
      item.value = product
      void loadVerdictInfo(product.id)
      void seedLoveState(product.id, Number(prodData.love_count ?? 0))

      // If we got here via a merged-away barcode, fix the URL to the
      // canonical one (bookmarks/shares/QR codes should settle on it too).
      if (resolvedAliasBarcode && resolvedAliasBarcode !== barcode) {
        handOffProduct(product) // the canonical page paints at once
        router.replace(`/item/${resolvedAliasBarcode}`)
      }

      // Reveal the page now — core product data is ready. Everything below
      // (author, certifications, related products, folders, view logging)
      // is secondary and loads in behind it instead of blocking the skeleton.
      loading.value = false
      await nextTick()
      scheduleBannerUpdate()

      const secondary: Promise<void>[] = []

      // Author profiles
      if (prodData.added_by) {
        secondary.push((async () => {
          const { data: authorData } = await supabase
            .from('user_profiles')
            .select('display_name, public_profile')
            .eq('id', prodData.added_by)
            .maybeSingle()
          if (authorData && item.value) {
            item.value.author = authorData
          }
        })())
      }

      // Certifications
      if (product.id) {
        secondary.push((async () => {
          await fetchProductCertifications(product.id)
        })())
      }

      // View counts & Logging: once the page has painted
      secondary.push((async () => {
        await new Promise<void>(resolve => runAfterPaint(resolve))
        await userPromise
        let hasViewed = false
        const viewedKey = `viewed_prod_${product.barcode}`
        if (localStorage.getItem(viewedKey)) {
          hasViewed = true
        } else {
          if (userId.value) {
            const { data: existingLogs, error: logError } = await supabase
              .from('activity_log')
              .select('id')
              .eq('user_id', userId.value)
              .eq('activity_type', 'product_details_open')
              .eq('entity_id', product.barcode)
              .limit(1)

            if (!logError && existingLogs && existingLogs.length > 0) {
              hasViewed = true
              localStorage.setItem(viewedKey, 'true')
            }
          }
        }

        if (!hasViewed) {
          await ActivityLogService.log("product_details_open", {
            barcode: product.barcode,
            product_name: product.name,
            status: product.status,
            category: product.product_categories?.name || null,
          })
          localStorage.setItem(viewedKey, 'true')
        }
      })())

      // Related Products: when their section is scrolled near; a refresh after that re-runs them.
      if (relatedWanted) secondary.push(fetchRelatedProducts())

      // Other barcodes merged into this same product, if any
      secondary.push((async () => {
        const { data } = await supabase
          .from('product_barcodes')
          .select('barcode')
          .eq('product_id', product.id)
          .neq('barcode', product.barcode)
        alternateBarcodes.value = (data ?? []).map(r => r.barcode)
      })())

      // Folders & Saved state
      secondary.push((async () => {
        await userPromise
        await loadFoldersAndSavedState()
      })())

      Promise.all(secondary).catch(err => console.error('Secondary product data load failed:', err))
    } else if (!prodData && !prodError) {
      // Product not found in database -> Show contribution prompt
      preview.value = null
      ActivityLogService.log('product_not_found', { barcode })
      addingFromPrompt = false
      showContributionPrompt.value = true
      void checkPopularBarcode(barcode).then((answer) => { popular.value = answer })
      loading.value = false
      await nextTick()
      scheduleBannerUpdate()

      // 📝 Silently log the unknown scan. The weekly `scan-digest` function
      // aggregates & ranks these — no per-scan Discord spam.
      // log_unknown_scan refuses a guest (anonymous scan session), so skip it for them.
      const { data: { session: scanSession } } = await supabase.auth.getSession()
      if (!isGuestUser(scanSession?.user)) {
        const { error: logScanError } = await supabase.rpc('log_unknown_scan', { p_barcode: barcode })
        if (logScanError) console.error('log_unknown_scan failed:', logScanError)
      }
    }

  } catch (err) {
    console.error('loadProductData failed:', err)
  } finally {
    // Safety net in case an error above skipped the branch-local loading.value = false
    loading.value = false
  }
}

let hasEntered = false
onIonViewWillEnter(async () => {
  // The change history fetches itself when it first appears; only a re-entry refreshes it.
  const reentry = hasEntered
  hasEntered = true
  await loadProductData()
  if (reentry) auditLogRef.value?.fetchLogs()

  // Deep-linked here from a rejection notification to fix and resubmit.
  if (route.query.edit === 'true') {
    // The product can be on screen before the account has loaded, and canEdit needs both.
    if (!userId.value) {
      const { data: { user } } = await supabase.auth.getUser()
      userId.value = user?.id ?? null
    }
    if (canEdit.value) {
      showEditModal.value = true
      router.replace({ path: route.path, query: {} })
    }
  }
})


function openRelated(p: RelatedProduct) {
  if (item.value) {
    ActivityLogService.log("related_product_click", {
      from_barcode: item.value.barcode,
      from_name: item.value.name,
      clicked_barcode: p.barcode,
      clicked_name: p.name,
    });
  }

  handOffProduct(p) // the card shows the full photo, already cached
  router.replace(`/item/${p.barcode}`);
}

const share = async () => {
  if (!item.value) return

  await ActivityLogService.log("product_share", {
    barcode: item.value.barcode,
    product_name: item.value.name
  });

  const { Share } = await import('@capacitor/share')
  await Share.share({
    title: item.value.name,
    text: `${item.value.name} (${t('search.status.' + item.value.status)})\n🔗 https://app.halalformosa.com/item/${item.value.barcode}\n\nShared via Halal Formosa 🕌`,
    dialogTitle: t('search.details.share'),
  })
}


</script>

<style scoped>
/* ===============================
   Premium card-grouped sections
   =============================== */
.info-card {
  background: var(--card-bg);
  border: 1px solid var(--card-border);
  border-radius: var(--radius-lg);
  box-shadow: var(--card-shadow);
  padding: 14px 16px 16px;
}

/* Flowing details sheet: one card surface from title through ingredients.
   Sections are told apart by spacing alone (no hairlines/nested boxes),
   matching a reference design that uses generous whitespace instead of
   dividers. */
/* No card surface of its own — the outer .details-container sheet
   (rounded top, curving over the hero image) already separates this
   from the page; a second nested card here was redundant. */
.details-flow {
  background: transparent;
  padding: 0 0 20px;
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.details-flow .info-card {
  background: transparent;
  border: none;
  box-shadow: none;
  border-radius: 0;
  padding: 0;
}

.ingredients-card .ingredient-legend {
  margin-top: 16px;
}

.verdict-banner {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 56px;
  padding: 8px 16px;
  border-radius: 12px;
  font-size: 1.375rem;
  font-weight: 700;
  color: #fff;
}
.verdict-banner ion-icon { font-size: 28px; flex-shrink: 0; }
.verdict-banner.halal { background: var(--hf-success-fill); }
.verdict-banner.muslim-friendly { background: var(--hf-primary-fill); }
.verdict-banner.syubhah { background: var(--ion-color-warning); color: var(--ion-color-warning-contrast); }
.verdict-banner.haram { background: var(--hf-danger-fill); }
.verdict-banner.unknown { background: var(--ion-color-medium); color: var(--ion-color-medium-contrast); }
.skeleton-verdict-banner { height: 56px; margin: 0; border-radius: 12px; }

/* PREMIUM FLARE */
.premium-flare {
  position: absolute;
  top: 0;
  left: -150%;
  width: 50%;
  height: 100%;
  background: linear-gradient(
    to right,
    rgba(255, 255, 255, 0) 0%,
    rgba(255, 255, 255, 0.4) 50%,
    rgba(255, 255, 255, 0) 100%
  );
  transform: skewX(-25deg);
  z-index: 1;
  pointer-events: none;
  animation: details-shimmer 4s infinite linear;
}

@keyframes details-shimmer {
  0% { left: -150%; }
  30% { left: 150%; }
  100% { left: 150%; }
}

/* TITLES AND TEXT */
.title-row {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
  margin-bottom: 8px;
}

.product-title {
  margin: 0;
  font-weight: 700;
  font-size: 1.375rem;
  /* Full name: that global rule also clamps it to two lines */
  display: block;
  overflow: visible;
  -webkit-line-clamp: unset;
  line-clamp: unset;
  letter-spacing: -0.01em;
  line-height: 1.3;
  /* A global, unscoped .product-title rule in SearchView.vue also targets this class
     and falls back to white text when --ion-text-color isn't set (i.e. outside dark
     palette) — declare color explicitly here so this scoped rule's higher specificity
     wins instead of leaking that fallback in. */
  color: var(--ion-text-color, var(--ion-color-step-900));
}

.barcode-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin: 4px 0;
  color: var(--ion-color-medium);
}

.barcode-wrapper {
  display: flex;
  align-items: center;
  gap: 6px;
}

.category-text {
  font-weight: 500;
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

.attribution-text {
  font-size: 0.8125rem;
  color: var(--hf-muted-text);
  margin: 4px 0 0;
}

/* Card photo shown under the carousel until the full-size photo has loaded */
.hero-wrapper {
  position: relative;
}
.hero-thumb {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 350px;
  object-fit: cover;
  border-radius: 0 0 24px 24px;
  z-index: 0;
}
/* Placeholders while only the card's data is known */
.skeleton-verdict-line {
  width: 55%;
  height: 17px;
  margin: 0;
  border-radius: 4px;
}
.skeleton-attribution-line {
  width: 40%;
  height: 14px;
  margin: 2px 0 12px 0;
  border-radius: 4px;
}.preview-rest {
  padding-top: 16px;
}

.verdict-note {
  margin: 8px 0 16px;
  font-size: 0.8125rem;
  line-height: 1.45;
  text-align: center;
  color: var(--hf-muted-text);
}
.verdict-note p {
  margin: 0;
}
.verdict-note-change {
  display: flex;
  gap: 6px;
  align-items: flex-start;
  margin-bottom: 4px !important;
  padding: 8px !important;
  text-align: left;
  border-radius: 10px;
  background: rgba(230, 126, 34, 0.1);
  color: var(--ion-text-color);
}
.verdict-note-change ion-icon {
  flex: 0 0 auto;
  margin-top: 1px;
  font-size: 15px;
  color: #c96718;
}


/* PREMIUM BADGES */
.premium-badge-wrapper {
  flex-shrink: 0;
}

.premium-badge-pill {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px 10px;
  border-radius: 99px;
  font-weight: 800;
  font-size: 11px;
  box-shadow: 0 4px 12px rgba(0,0,0,0.1);
}

.premium-badge-pill.gold {
  background: #facc15;
  color: #854d0e;
}

.premium-badge-pill.silver {
  background: #94a3b8;
  color: #1e293b;
}

.provided-by-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 12px;
  min-height: 44px;
  font-size: 0.8125rem;
  color: var(--ion-color-medium);
  cursor: pointer;
}

.provided-by-row strong {
  color: var(--ion-text-color);
}

.provided-by-logo {
  width: 24px;
  height: 24px;
  border-radius: 6px;
  object-fit: contain;
  background: #fff;
}

/* TEXT CONTENT */
.barcode-row small { font-size: 0.8125rem; }

.details-flow .section-heading { font-size: 1.0625rem; font-weight: 700; }

.details-flow :deep(.store-name),
.details-flow :deep(.premium-verified-tag),
.details-flow .tag-chips ion-chip { font-size: 0.8125rem; }

.tier-gold .gold-cert-card .premium-verified-tag { color: var(--hf-gold-text); }

/* Highlighted ingredient words come with inline light colours; use the readable text shades. */
.details-flow :deep(span[style*="--ion-color-success"]) { color: var(--hf-success-text) !important; }
.details-flow :deep(span[style*="--ion-color-primary"]) { color: var(--hf-primary-text) !important; }
.details-flow :deep(span[style*="--ion-color-warning"]) { color: var(--hf-warning-text) !important; }
.details-flow :deep(span[style*="--ion-color-danger"]) { color: var(--hf-danger-text) !important; }

.description-text {
  font-size: 1rem;
  line-height: 1.5;
  font-weight: 400;
  margin-top: 4px;
}

.tier-gold .description-text {
  color: var(--ion-color-dark);
}

.ingredients-list {
  margin: 4px 0 0;
  padding-left: 1.2rem;
  line-height: 1.6;
}

.legend-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 2px;
}

/* Legend is a small key, not content — keep the chips compact */
.legend-chips ion-chip {
  margin: 0;
  height: 20px;
  min-height: 0;
  padding: 0 8px;
  font-size: 0.68rem;
  font-weight: 600;
  line-height: 20px;
  border-radius: 6px;
}

/* RELATED SECTION */
/* Breathing room around the sponsored card, between "Available at" and Description */
.item-sponsored-card.item-sponsored-card {
  margin-top: 24px;
  margin-bottom: 28px;
}

.product-swiper {
  margin: 0 !important;
  padding: 0 !important;
  width: 100%;
  height: 300px; /* adjust as needed */
  border-radius: 0; /* full edge-to-edge */
}

.ingredient-legend {
  line-height: 1.6;
}

.ingredient-legend .legend-text {
  margin-left: 8px;
  color: var(--ion-color-medium);
}

.fullscreen-swiper,
.fullscreen-swiper .swiper-slide,
.fullscreen-swiper .swiper-zoom-container {
  width: 100%;
  height: 100%;
}

.fullscreen-swiper .swiper-slide {
  display: flex;
  justify-content: center;
  align-items: center;
  background: black;
}

.fullscreen-swiper .swiper-zoom-container {
  display: flex;
  justify-content: center;
  align-items: center;
}

.fullscreen-swiper img {
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
}

ion-skeleton-text {
  --background: linear-gradient(90deg, #e0e0e0 25%, #f2f2f2 50%, #e0e0e0 75%);
  background-size: 200% 100%;
  animation: shimmer 1.2s infinite;
}

@keyframes shimmer {
  0% { background-position: -200% 0; }
  100% { background-position: 200% 0; }
}

.image-modal-close-btn {
  position: absolute;
  /* account for safe area + header */
  top: calc(env(safe-area-inset-top, 0px) + var(--ion-safe-area-top, 0px) + 56px);
  right: 16px;
  z-index: 9999;
}
/* === Related Items Tier Styling === */
.discover-item {
  border: 1px solid rgba(var(--ion-color-dark-rgb), 0.1);
  transition: all 0.3s ease;
  position: relative;
  --background: var(--ion-card-background, #ffffff);
}

/* GOLD THEME */
.discover-item.tier-gold {
  --border-color: #facc15;
  border: 1.5px solid #facc15;
  --background: linear-gradient(135deg, #fffbeb 0%, #fef3c7 100%);
  box-shadow: 0 10px 30px rgba(250, 204, 21, 0.25);
}

/* SILVER THEME */
.discover-item.tier-silver {
  --border-color: #94a3b8;
  border: 1.5px solid #94a3b8;
  --background: linear-gradient(135deg, #f8fafc 0%, #f1f5f9 100%);
  box-shadow: 0 8px 25px rgba(148, 163, 184, 0.15);
}

/* BRONZE THEME */
.discover-item.tier-bronze {
  --border-color: #d97706;
  border: 1.5px solid #d97706;
  --background: linear-gradient(135deg, #fffafb 0%, #fff7ed 100%);
}
@keyframes premium-shine {
  0% { transform: translateX(0); }
  25% { transform: translateX(250%); }
  100% { transform: translateX(250%); }
}

.product-swiper {
  margin: 0 !important;
  padding: 0 !important;
  width: 100%;
  height: 350px;
  border-radius: 0 0 24px 24px;
  overflow: hidden;
  --ion-safe-area-top: 0px; /* Force image to ignore safe area */
}

.product-swiper img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.discover-label h3 {
  font-size: 0.95rem;
  font-weight: 700;
  white-space: normal;
  display: -webkit-box;
  line-clamp: 2;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  margin: 4px 0;
  color: var(--ion-color-dark); /* default: theme-based */
}

/* === GOLD CERTIFICATION BADGE === */
.gold-cert-card {
  position: relative;
  background: linear-gradient(135deg, #fef9c3 0%, #fef3c7 100%);
  border: 1px solid #facc15;
  border-radius: 16px;
  padding: 12px;
  margin-top: 12px;
  box-shadow: 0 4px 12px rgba(250, 204, 21, 0.15);
  overflow: hidden;
  transition: transform 0.2s ease, box-shadow 0.2s ease;
  cursor: pointer;
}

.gold-cert-card:active {
  transform: scale(0.98);
}

.gold-cert-content {
  display: flex;
  justify-content: space-between;
  align-items: center;
  position: relative;
  z-index: 2;
}

.gold-cert-left {
  display: flex;
  align-items: center;
  gap: 12px;
}

.gold-cert-logo {
  width: 48px;
  height: 48px;
  object-fit: contain;
  background: white;
  padding: 4px;
  border-radius: 10px;
  box-shadow: 0 2px 6px rgba(0,0,0,0.05);
}

.gold-cert-name {
  font-weight: 700;
  font-size: 1rem;
  color: #854d0e;
}

.premium-verified-tag {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 0.75rem;
  font-weight: 600;
  color: #a16207;
  margin-top: 2px;
}

/* Dark mode overrides */
.ion-palette-dark .gold-cert-card {
  background: linear-gradient(135deg, rgba(251, 191, 36, 0.1) 0%, rgba(245, 158, 11, 0.05) 100%);
  border-color: rgba(250, 204, 21, 0.4);
  box-shadow: 0 4px 15px rgba(0, 0, 0, 0.3), 0 0 10px rgba(250, 204, 21, 0.1);
}

.ion-palette-dark .gold-cert-name {
  color: #fbbf24;
}

.ion-palette-dark .premium-verified-tag {
  color: #fcd34d;
  opacity: 0.9;
}

.ion-palette-dark .gold-cert-logo {
  background: white; /* Keep logo readable */
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.4);
}

/* Tier-specific product name colors in related list */
.product-name-gold   { color: #ca8a04 !important; }
.product-name-silver { color: #475569 !important; }
.product-name-bronze { color: #b45309 !important; }

/* 🎁 Contribution Modal Styles */
.contribution-modal {
  --height: auto;
  --border-radius: 28px 28px 0 0;
  align-items: flex-end;
}

.contribution-modal .modal-wrapper {
  background: var(--ion-background-color);
  padding: 32px 24px;
  border-radius: 28px 28px 0 0;
}

.contribution-modal .modal-header {
  margin-bottom: 24px;
}

.contribution-modal .icon-circle {
  width: 64px;
  height: 64px;
  background: rgba(var(--ion-color-carrot-rgb), 0.1);
  border-radius: 50%;
  display: flex;
  justify-content: center;
  align-items: center;
  margin: 0 auto 16px;
  font-size: 32px;
  box-shadow: 0 4px 12px rgba(var(--ion-color-carrot-rgb), 0.1);
}

.contribution-modal .modal-title {
  font-weight: 800;
  font-size: 24px;
  margin: 0;
  color: var(--ion-color-step-900);
}

.contribution-modal .main-message {
  font-size: 16px;
  line-height: 1.5;
  color: var(--ion-color-step-700);
  text-align: center;
  margin-bottom: 24px;
}

.contribution-modal .motivation-box {
  background: var(--card-inner-bg);
  border-radius: var(--radius-lg);
  padding: 20px;
  text-align: center;
  margin-bottom: 32px;
  border: 1px dashed rgba(var(--ion-color-carrot-rgb), 0.3);
  box-shadow: var(--card-shadow);
}

.contribution-modal .islamic-ornament {
  font-size: 24px;
  margin-bottom: 8px;
}

.contribution-modal .religious-text {
  font-size: 14px;
  font-style: italic;
  line-height: 1.6;
  color: var(--ion-color-step-600);
  margin: 0;
}

.contribution-modal .modal-footer {
  display: flex;
  flex-direction: column;
  gap: 8px;
}



.contribution-modal .action-btn {
  height: 54px;
  font-weight: 700;
  font-size: 16px;
  --border-radius: 14px;
}
.skeleton-container {
  display: flex;
  flex-direction: column;
}
.skeleton-hero {
  width: 100%;
  height: 300px;
  margin-top: 0;
  margin-bottom: 8px;
}
.skeleton-title-line {
  width: 85%;
  height: 24px;
  border-radius: 4px;
  margin-bottom: 8px;
}
.skeleton-subtitle-line {
  width: 50%;
  height: 14px;
  border-radius: 4px;
  margin-bottom: 8px;
}
.skeleton-meta-line {
  width: 35%;
  height: 12px;
  border-radius: 4px;
  margin-bottom: 16px;
}
.skeleton-status-badge {
  width: 90px;
  height: 32px;
  border-radius: 16px;
  margin-bottom: 24px;
}
.skeleton-section-group {
  margin-bottom: 20px;
}
.skeleton-section-title {
  width: 30%;
  height: 12px;
  border-radius: 2px;
  margin-bottom: 12px;
}
.skeleton-stores-row {
  display: flex;
  gap: 12px;
}
.skeleton-store-circle {
  width: 50px;
  height: 50px;
  border-radius: 50%;
}
.skeleton-desc-line {
  width: 75%;
  height: 16px;
  border-radius: 4px;
}
.skeleton-tags-row {
  display: flex;
  gap: 8px;
}
.skeleton-tag-pill {
  width: 70px;
  height: 28px;
  border-radius: 14px;
}
.skeleton-ingredients-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.skeleton-ingredient-item {
  width: 60%;
  height: 14px;
  border-radius: 4px;
}
</style>
