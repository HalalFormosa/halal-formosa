<template>
  <ion-page>
    <ion-header class="ion-no-border immersive-header" :class="{ 'is-scrolled': isScrolled, 'has-ads': isNative && showAds, 'house-ad-top': adSlotCollapsed }">
       <!-- Native (mobile) AdMob banner -->
       <div v-if="isNative && showAds" id="ad-space-place-detail" :style="adSpaceStyle(adSlotCollapsed)"></div>
       <ad-remove-line space-id="ad-space-place-detail" />
       <!-- No house-ad fallback banner here — when there's no real ad, the
            sponsored slot instead appears further down the page, right
            before Rate & Review, so it doesn't delay the content someone
            opened this page to see (see the floating HouseAdCard below). -->
       <app-header
           :title="$t('explore.details.title')"
           show-back
           :useRouterBack="true"
           :backRoute="'/explore'"
           icon="none"
           :centerTitle="true"
           :transparent="!isScrolled"
           :contrast="!isScrolled"
       >
         <template #actions>
           <ion-item v-if="canEdit" button :detail="false" @click="editItem" lines="none">
             <ion-icon :icon="createOutline" slot="start"/>
             <ion-label>{{ $t('search.details.edit') }}</ion-label>
           </ion-item>

           <ion-item v-if="isOwner" button :detail="false" @click="manageBusiness" lines="none">
             <ion-icon :icon="briefcaseOutline" slot="start"/>
             <ion-label>{{ $t('business.manage') }}</ion-label>
           </ion-item>

           <ion-item v-else-if="isLoggedIn && !place?.is_claimed && claimStatus !== 'pending'" button :detail="false" @click="claimBusiness" lines="none">
             <ion-icon :icon="ribbonOutline" slot="start"/>
             <ion-label>{{ $t('business.claim.action') }}</ion-label>
           </ion-item>

           <ion-item button :detail="false" @click="reportItem" lines="none">
             <ion-icon :icon="alertCircleOutline" slot="start"/>
             <ion-label>{{ $t('search.details.report') }}</ion-label>
           </ion-item>

           <ion-item button :detail="false" @click="share" lines="none">
             <ion-icon :icon="shareSocialOutline" slot="start"/>
             <ion-label>{{ $t('search.details.share') }}</ion-label>
           </ion-item>

           <ion-item v-if="isLoggedIn" button :detail="false" @click="openSaveModal" lines="none">
             <ion-icon :icon="isLocationSaved(place?.id || 0) ? bookmark : bookmarkOutline" slot="start" :color="isLocationSaved(place?.id || 0) ? 'carrot' : ''" />
             <ion-label>{{ isLocationSaved(place?.id || 0) ? $t('savedLocations.saved') || $t('ui.place.saved') : $t('savedLocations.save') || $t('ui.place.saveLocation') }}</ion-label>
           </ion-item>
         </template>
       </app-header>
     </ion-header>

    <ion-content :scroll-events="true" @ionScroll="handleScroll" fullscreen>
      <div v-if="!loading && place">
        <!-- 🖼️ Image carousel (Swiper) -->
        <div class="hero-wrapper">
          <!-- The card's photo (already cached) shows until the full-size one has loaded -->
          <img
              v-if="previewThumb && !heroImageLoaded"
              :src="previewThumb"
              class="hero-thumb"
              alt=""
              aria-hidden="true"
              @error="previewThumb = null"
          />
          <Swiper
              :modules="modules"
              :zoom="true"
              :slides-per-view="1"
              :pagination="{ clickable: true }"
              class="place-swiper"
          >
            <SwiperSlide v-if="place?.image">
              <img
                  :src="place.image"
                  :alt="$t('ui.place.placeImage')"
                  style="width: 100%; height: 100%; object-fit: cover; cursor: pointer;"
                  @click="openImageModal(0)"
                  @load="heroImageLoaded = true"
              />
            </SwiperSlide>
            <SwiperSlide v-for="(photo, index) in locationPhotos" :key="photo.id">
              <img
                  :src="photo.url"
                  :alt="$t('ui.place.placeImage')"
                  style="width: 100%; height: 100%; object-fit: cover; cursor: pointer;"
                  @click="openImageModal(place?.image ? index + 1 : index)"
              />
            </SwiperSlide>
            <SwiperSlide v-if="!place?.image && locationPhotos.length === 0 && photosLoaded">
              <img
                  src="/placeholders/place.svg"
                  :alt="$t('ui.place.placeImage')"
                  style="width: 100%; height: 100%; object-fit: cover;"
              />
            </SwiperSlide>
          </Swiper>
          <div class="hero-gradient-overlay"></div>
        </div>

        <!-- 📍 Location Info Section -->
        <div 
          :class="[
            'details-container', 
            place?.partner_tier ? 'tier-' + place.partner_tier.toLowerCase() : ''
          ]"
        >
          <!-- Premium Flare for Gold/Silver -->
          <div v-if="['gold', 'silver'].includes(String(place?.partner_tier || '').toLowerCase())" class="premium-flare"></div>

          <div class="ion-padding place-sections">
            <div class="title-row">
              <h2 class="product-title">{{ place?.name }}</h2>
              <div v-if="place?.partner_tier" class="premium-badge-wrapper">
                <div :class="['premium-badge-pill', place.partner_tier.toLowerCase()]">
                  <ion-icon :icon="sparkles" />
                  <span>{{ place.partner_tier.toUpperCase() }}</span>
                </div>
              </div>
            </div>

            <!-- Type, open now, partner badge: one line that wraps -->
            <div class="status-action-row">
              <ion-chip v-if="place?.type" color="carrot" class="capitalize">{{ placeTypeLabel(place.type) }}</ion-chip>
              <ion-skeleton-text v-else animated class="skeleton-type-chip" />
              <span v-if="detailsReady && place.opening_hours" class="open-status-badge" :class="{ open: isOpenNow, closed: !isOpenNow }">
                {{ isOpenNow ? $t('explore.details.openNow') : $t('explore.details.closedNow') }}
              </span>
              <div v-if="place?.partner_tier" class="official-verified-tag">
                <ion-icon :icon="shieldCheckmarkOutline" />
                <span>{{ $t('explore.details.officialPartner') }}</span>
              </div>
            </div>

            <!-- ⭐ Ratings Header Row -->
            <div v-if="!ratingKnown" class="rating-header-row">
              <ion-skeleton-text animated class="skeleton-rating-line" />
            </div>
            <div v-else-if="place?.review_count && place.review_count > 0" class="rating-header-row" @click="scrollToReviews">
              <span class="rating-stars" v-html="renderStars(place.avg_rating || 0)"></span>
              <span class="rating-value">{{ (place.avg_rating || 0).toFixed(1) }}</span>
              <span class="rating-count">{{ $t('store.ratingCount', { count: place.review_count }) }}</span>
            </div>
            <div v-else-if="isReviewableType" class="rating-header-row no-ratings" :class="{ 'disabled-click': isOwner }" @click="!isOwner && openFacilityReview()">
              <span class="rating-stars">☆☆☆☆☆</span>
              <span class="rating-count">{{ $t('facilityReview.noReviewsYet') || $t('ui.place.noReviewsYet') }}</span>
            </div>

            <!-- Order below: how to reach it, is it suitable, what is on, what it offers, when and where, what people say.
                 Everything from here needs the full row; until it arrives (opened from a card) show placeholders -->
            <template v-if="detailsReady">
            <!-- Who runs the listing. Says nothing about halal, so no green and no "verified" here -->
            <p v-if="place?.is_claimed && ownerName !== undefined" class="owned-by-line">
              <ion-icon :icon="checkmarkCircle" />
              {{ ownerName ? $t('business.ownedBy', { name: ownerName }) : $t('business.claimedBadge') }}
            </p>

            <!-- Pending claim banner — only shown to the user who submitted the claim -->
            <div v-if="claimStatus === 'pending'" class="claim-review-banner">
              <ion-icon :icon="informationCircle" />
              <div class="claim-review-text">
                <strong>{{ $t('business.claim.reviewBannerTitle') }}</strong>
                <p>{{ $t('business.claim.reviewBannerText') }}</p>
              </div>
            </div>

            <!-- Primary actions: reach / get to the place -->
            <div v-if="place.lat || place.phone || place.instagram || place.facebook || place.tiktok || place.website || place.line_id" class="quick-contact">
              <a v-if="place.phone && qc('call')" class="qc-btn" :href="`tel:${place.phone}`" :aria-label="$t('common.call')" @click="logCall">
                <ion-icon :icon="callOutline" /><span>{{ $t('common.call') }}</span>
              </a>
              <a v-if="qc('directions')" class="qc-btn" :href="mapsUrl" target="_blank" rel="noopener" :aria-label="$t('business.analytics.directions')" @click="logOpenMaps">
                <ion-icon :icon="navigateOutline" /><span>{{ $t('business.analytics.directions') }}</span>
              </a>
              <a v-if="place.instagram && qc('instagram')" class="qc-btn" :href="`https://instagram.com/${place.instagram.replace('@','')}`" target="_blank" rel="noopener" aria-label="Instagram" @click="logInstagram">
                <ion-icon :icon="logoInstagram" /><span>{{ $t('common.instagram') }}</span>
              </a>
              <a v-if="place.facebook && qc('facebook')" class="qc-btn" :href="place.facebook" target="_blank" rel="noopener" aria-label="Facebook" @click="logFacebook">
                <ion-icon :icon="logoFacebook" /><span>{{ $t('business.info.facebook') }}</span>
              </a>
              <a v-if="place.tiktok && qc('tiktok')" class="qc-btn" :href="`https://tiktok.com/@${place.tiktok.replace('@','')}`" target="_blank" rel="noopener" aria-label="TikTok" @click="logTiktok">
                <ion-icon :icon="logoTiktok" /><span>{{ $t('business.info.tiktok') }}</span>
              </a>
              <a v-if="place.website && qc('website')" class="qc-btn" :href="place.website" target="_blank" rel="noopener" :aria-label="$t('business.info.website')" @click="logWebsite">
                <ion-icon :icon="globeOutline" /><span>{{ $t('business.info.website') }}</span>
              </a>
              <a v-if="place.line_id && qc('line')" class="qc-btn" :href="`line://ti/p/~${place.line_id}`" aria-label="LINE" @click="logLine">
                <ion-icon :icon="chatboxEllipsesOutline" /><span>LINE</span>
              </a>
              <button v-if="isLoggedIn && qc('save')" type="button" class="qc-btn" :aria-label="$t('savedLocations.save')" @click="openSaveModal">
                <ion-icon :icon="isLocationSaved(place?.id || 0) ? bookmark : bookmarkOutline" />
                <span>{{ isLocationSaved(place?.id || 0) ? $t('savedLocations.saved') : $t('savedLocations.save') }}</span>
              </button>
              <button v-if="qc('share')" type="button" class="qc-btn" :aria-label="$t('search.details.share')" @click="share">
                <ion-icon :icon="shareSocialOutline" /><span>{{ $t('search.details.share') }}</span>
              </button>
            </div>

            <!-- PREVIEW ONLY: a closure that came from IslamTaiwan's sync -->
            <div v-if="partnerClosed" class="muslim-friendly-disclaimer-card">
              <div class="disclaimer-content">
                <ion-icon :icon="alertCircleOutline" class="disclaimer-icon" />
                <div class="disclaimer-text"><strong>Permanently closed.</strong> Updated by IslamTaiwan.</div>
              </div>
            </div>

            <!-- ⚠️ Combined Muslim-friendly Disclaimer Banner -->
            <div
                v-if="isMuslimFriendly"
                class="muslim-friendly-disclaimer-card animate__animated animate__fadeIn"
                :class="{ 'clickable': !!place.description }"
                @click="place.description ? scrollToDescription() : null"
            >
              <div class="disclaimer-content">
                <ion-icon :icon="alertCircleOutline" class="disclaimer-icon" />
                <div class="disclaimer-text">
                  <strong>{{ $t('explore.details.ifInDoubt') }}</strong> {{ combinedDisclaimer }}
                </div>
              </div>
              <ion-icon v-if="place.description" :icon="chevronDown" class="disclaimer-arrow" />
            </div>

            <!-- 🕌 Muslim facilities: what the owner states and visitors report -->
            <div v-if="combinedFacilities.length > 0" class="consensus-squares">
              <div
                v-for="fac in (showAllBadges ? combinedFacilities : combinedFacilities.slice(0, 3))"
                :key="fac.code"
                class="consensus-square"
                :class="[fac.status, fac.source === 'owner' ? 'owner-source' : 'visitor-source']"
                @click="fac.source === 'owner' ? showVerifiedToast() : null"
              >
                <span class="square-icon">{{ fac.icon }}</span>
                <span class="square-label">{{ fac.customLabel || getShortLabel(fac.code) }}</span>
                <!-- Verified owner checkmark icon -->
                <ion-icon v-if="fac.source === 'owner'" :icon="checkmarkCircle" class="owner-verified-icon" />
                <button
                  v-if="fac.code === 'halal_certified' && certLink"
                  type="button"
                  class="view-cert-btn"
                  @click.stop="openHalalCert"
                >
                  <ion-icon :icon="documentTextOutline" />
                  {{ $t('facilityReview.viewCertificate') }}
                </button>
              </div>
              <div
                v-if="!showAllBadges && combinedFacilities.length > 3"
                class="consensus-square more-square"
                @click="showAllBadges = true"
              >
                <span class="square-label">{{ $t('explore.details.moreCount', { count: combinedFacilities.length - 3 }) }}</span>
              </div>
              <div
                v-if="showAllBadges && combinedFacilities.length > 3"
                class="consensus-square more-square"
                @click="showAllBadges = false"
              >
                <span class="square-label">{{ $t('explore.details.showLess') }}</span>
              </div>
            </div>

            <!-- What is on here soon -->
            <PlaceUpcomingEvents :location-id="place?.id" />

            <!-- Partner-store discount codes (Pro perk) -->
            <OfferCodeCard v-if="place?.id" :location-id="Number(place.id)" :focus="route.query.offer === '1'" />

            <!-- Promotions and Menu Action Buttons -->
            <div v-if="activePromos.length > 0 || menuItems.length > 0" class="biz-actions-row ion-margin-vertical">
              <ion-button v-if="activePromos.length > 0" fill="solid" color="carrot" class="action-sheet-btn" @click="showPromosModal = true">
                <ion-icon :icon="sparkles" slot="start" />
                {{ $t('business.tabs.promos') || $t('ui.place.promotions') }}
              </ion-button>
              <ion-button v-if="menuItems.length > 0" fill="outline" color="carrot" class="action-sheet-btn" @click="showMenuModal = true">
                <ion-icon :icon="restaurantOutline" slot="start" />
                {{ $t('business.tabs.menu') || $t('ui.place.viewMenu') }}
              </ion-button>
            </div>

            <!-- Order Via delivery apps -->
            <div v-if="place.foodpanda_url || place.ubereats_url" class="ion-margin-top ion-margin-bottom">
              <h3 class="section-heading">{{ $t('explore.details.orderVia') }}</h3>
              <div class="order-via-row">
                <div v-if="place.foodpanda_url" class="order-via-card">
                  <img
                    src="/social-logo/foodpanda-logo.svg"
                    alt="Foodpanda"
                    class="order-via-card-logo"
                  />
                  <a
                      class="order-via-send-btn"
                      :href="place.foodpanda_url"
                      target="_blank"
                      @click="logFoodpanda"
                  >
                    <ion-icon :icon="sendOutline" />
                  </a>
                </div>
                <div v-if="place.ubereats_url" class="order-via-card">
                  <img
                    src="/social-logo/ubereats-logo.png"
                    alt="Uber Eats"
                    class="order-via-card-logo ubereats-card-logo"
                  />
                  <a
                      class="order-via-send-btn"
                      :href="place.ubereats_url"
                      target="_blank"
                      @click="logUberEats"
                  >
                    <ion-icon :icon="sendOutline" />
                  </a>
                </div>
              </div>
            </div>

            <!-- 📝 Description (+ hashtags live inside the same block) -->
            <div v-if="place.description || place.tags?.length" id="place-description-section" :class="{ 'info-card description-card': place.description }">
              <template v-if="place.description">
                <h3 class="section-heading">{{ isMuslimFriendly ? $t('explore.details.handlingDetails') : $t('search.details.description') }}</h3>
                <p class="description-text">{{ place.description }}</p>
              </template>
              <!-- 🏷️ Location Tags -->
              <div v-if="place.tags?.length" class="hashtag-row in-description">
                <template v-if="showAllTags">
                  <span v-for="tag in place.tags" :key="tag" class="location-hashtag">
                    #{{ tag }}
                  </span>
                  <span class="location-hashtag-more" @click="showAllTags = false">
                    {{ $t('explore.details.less') }}
                  </span>
                </template>
                <template v-else>
                  <span v-for="tag in place.tags.slice(0, 3)" :key="tag" class="location-hashtag">
                    #{{ tag }}
                  </span>
                  <span v-if="place.tags.length > 3" class="location-hashtag-more" @click="showAllTags = true">
                    {{ $t('explore.details.more') }}
                  </span>
                </template>
              </div>
            </div>

            <!-- Certified By (Gold Partner) -->
            <div
                v-if="!loadingCertifications && certifications.length"
                class="ion-margin-top"
            >
              <h3 class="section-heading">{{ $t(certifications.every(c => c.partner.partner_type === 'halal_body') ? 'explore.details.certifiedBy' : 'explore.details.affiliatedWith') }}</h3>

              <div
                  v-for="c in certifications"
                  :key="c.partner.id"
                  class="gold-cert-card"
                  role="button"
                  tabindex="0"
                  @click="goToPartner(c.partner.id)"
              >
                <div class="gold-glow"></div>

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
                        <ion-icon :icon="sparkles" />
                        {{ $t('explore.details.verifiedGoldPartner') }}
                      </div>
                    </div>
                  </div>

                  <!-- RIGHT SIDE ACTION -->
                  <ion-button
                      v-if="c.proof_url"
                      fill="clear"
                      size="small"
                      color="carrot"
                      @click.stop
                      :href="c.proof_url"
                      target="_blank"
                      :aria-label="$t('ui.place.viewCertificate')"
                  >
                    <ion-icon slot="icon-only" :icon="documentTextOutline" />
                  </ion-button>
                </div>
              </div>
            </div>

            <!-- 🕒 Opening Hours -->
            <template v-if="place.opening_hours">
              <div class="info-card hours-card ion-margin-top ion-margin-bottom">
                <div class="info-card-header">
                  <h3 class="section-heading">{{ $t('explore.details.openingHours') }}</h3>
                </div>

                <ion-list>
                  <ion-item v-for="(value, day) in visibleOpeningHours" :key="day" :class="{ 'today-highlight': day === todayDayLabel }">
                    <ion-label class="capitalize">{{ day }}</ion-label>
                    <ion-label slot="end" class="ion-text-right">
          <span v-if="value.active">
            <template v-if="value.shifts && value.shifts.length > 1">
              <span v-for="(s, i) in value.shifts" :key="i" style="display: block;">{{ s.open }} – {{ s.close }}</span>
            </template>
            <template v-else>{{ value.open }} – {{ value.close }}</template>
          </span>
                      <span v-else class="text-gray-400">{{ $t('common.closed') }}</span>
                    </ion-label>
                  </ion-item>
                </ion-list>
                <div v-if="Object.keys(formattedOpeningHours).length > 1" class="hours-toggle" @click="showAllHours = !showAllHours">
                  {{ showAllHours ? $t('explore.details.hideHours') : $t('explore.details.allHours') }}
                  <ion-icon :icon="showAllHours ? chevronUp : chevronDown" />
                </div>
              </div>
            </template>

            <!-- 📍 Address + Map (grouped info card) -->
            <div class="info-card address-map-card ion-margin-vertical">
              <ion-item lines="none" class="info-card-item">
                <ion-icon :icon="navigateOutline" slot="start" color="carrot"/>

                <ion-label>
                  <p class="text-sm text-gray-500">{{ $t('explore.details.address') }}</p>
                  <p>{{ place.address || $t('explore.details.noAddress') }}</p>
                </ion-label>

                <ion-button
                    fill="clear"
                    size="small"
                    color="carrot"
                    @click="logOpenMaps"
                    :href="mapsUrl"
                    target="_blank"
                >
                  {{ $t('common.open') }}
                </ion-button>
              </ion-item>

              <!-- 🗺️ Interactive Map -->
              <div class="detail-map-container">
                <div ref="detailMapRef" class="detail-map"></div>
              </div>
            </div>

            <!-- 📞 Contact Info & Price Range (Additional Details) -->
            <div v-if="place.phone || place.instagram || place.facebook || place.tiktok || place.website || place.line_id || place.price_range">
              <div class="collapsible-header" @click="showAdditionalDetails = !showAdditionalDetails">
                <h3 class="section-heading">{{ $t('explore.details.additionalDetails') || $t('ui.place.additionalDetails') }}</h3>
                <ion-icon :icon="showAdditionalDetails ? chevronUp : chevronDown" class="collapsible-chevron" />
              </div>

              <div v-show="showAdditionalDetails" class="collapsible-content info-card">
                <ion-item lines="none" v-if="place.phone">
                  <ion-icon :icon="callOutline" slot="start" color="carrot"/>
                  <ion-label>
                    <p class="text-sm text-gray-500">{{ $t('common.phone') }}</p>
                    <p>{{ place.phone }}</p>
                  </ion-label>

                  <ion-button
                      fill="clear"
                      color="carrot"
                      @click="logCall"
                      :href="`tel:${place.phone}`"
                  >
                    {{ $t('common.call') }}
                  </ion-button>
                </ion-item>

                <ion-item lines="none" v-if="place.instagram">
                  <ion-icon :icon="logoInstagram" slot="start" color="carrot"/>
                  <ion-label>
                    <p class="text-sm text-gray-500">{{ $t('common.instagram') }}</p>
                    <p>@{{ place.instagram.replace('@', '') }}</p>
                  </ion-label>
                  <ion-button
                      fill="clear"
                      size="small"
                      @click="logInstagram"
                      :href="`https://instagram.com/${place.instagram.replace('@','')}`"
                      target="_blank">
                    {{ $t('common.open') }}
                  </ion-button>
                </ion-item>

                <ion-item lines="none" v-if="place.facebook">
                  <ion-icon :icon="logoFacebook" slot="start" color="carrot"/>
                  <ion-label>
                    <p class="text-sm text-gray-500">{{ $t('business.info.facebook') }}</p>
                    <p>Facebook</p>
                  </ion-label>
                  <ion-button fill="clear" size="small" @click="logFacebook" :href="place.facebook" target="_blank">
                    {{ $t('common.open') }}
                  </ion-button>
                </ion-item>

                <ion-item lines="none" v-if="place.tiktok">
                  <ion-icon :icon="logoTiktok" slot="start" color="carrot"/>
                  <ion-label>
                    <p class="text-sm text-gray-500">{{ $t('business.info.tiktok') }}</p>
                    <p>@{{ place.tiktok.replace('@', '') }}</p>
                  </ion-label>
                  <ion-button fill="clear" size="small" @click="logTiktok" :href="`https://tiktok.com/@${place.tiktok.replace('@','')}`" target="_blank">
                    {{ $t('common.open') }}
                  </ion-button>
                </ion-item>

                <ion-item lines="none" v-if="place.website">
                  <ion-icon :icon="globeOutline" slot="start" color="carrot"/>
                  <ion-label>
                    <p class="text-sm text-gray-500">{{ $t('business.info.website') }}</p>
                    <p>{{ place.website.replace(/^https?:\/\//, '') }}</p>
                  </ion-label>
                  <ion-button fill="clear" size="small" @click="logWebsite" :href="place.website" target="_blank">
                    {{ $t('common.open') }}
                  </ion-button>
                </ion-item>

                <ion-item lines="none" v-if="place.line_id">
                  <ion-icon :icon="chatboxEllipsesOutline" slot="start" color="carrot"/>
                  <ion-label>
                    <p class="text-sm text-gray-500">{{ $t('common.lineId') }}</p>
                    <p>{{ place.line_id }}</p>
                  </ion-label>

                  <ion-button
                      fill="clear"
                      size="small"
                      @click="logLine"
                      :href="`line://ti/p/~${place.line_id}`">
                    {{ $t('common.open') }}
                  </ion-button>
                </ion-item>

                <!-- 💰 Price Range -->
                <template v-if="place.price_range">
                  <ion-item lines="none">
                    <ion-icon :icon="cashOutline" slot="start" color="carrot"/>
                    <ion-label>
                      <p class="text-sm text-gray-500">{{ $t('explore.details.estimatedPrice') }}</p>
                      <p>{{ place.price_range }}</p>
                    </ion-label>
                  </ion-item>
                </template>
              </div>
            </div>

            <!-- ⭐ Visitor Reviews List -->
            <div v-if="place && isReviewableType" class="reviews-section ion-margin-top" id="visitor-reviews-section">
              <div 
                v-if="reviews.length > 1" 
                class="collapsible-header" 
                @click="showAllReviews = !showAllReviews"
              >
                <h3 class="section-heading">
                  {{ $t('facilityReview.reviewsHeader') || $t('ui.place.visitorReviews') }} ({{ reviews.length }})
                </h3>
                <ion-icon :icon="showAllReviews ? chevronUp : chevronDown" class="collapsible-chevron" />
              </div>
              <h3 v-else class="section-heading">
                {{ $t('facilityReview.reviewsHeader') || $t('ui.place.visitorReviews') }}
              </h3>

              <!-- Check in + Review buttons -->
              <div class="action-btn-row" v-if="!isOwner">
                <ion-button
                  :fill="checkedIn ? 'solid' : 'outline'"
                  color="carrot"
                  size="small"
                  class="rate-btn"
                  :disabled="checkedIn || checkingIn"
                  @click="checkIn"
                >
                  <ion-icon slot="start" :icon="checkedIn ? checkmarkCircle : locationOutline" />
                  {{ checkedIn ? ($t('explore.details.checkedIn') || $t('ui.place.checkedIn')) : ($t('explore.details.checkIn') || $t('ui.place.checkIn')) }}
                </ion-button>
                <ion-button
                  fill="outline"
                  color="carrot"
                  size="small"
                  class="rate-btn"
                  :disabled="userHasReviewed"
                  @click="openFacilityReview"
                >
                  <ion-icon v-if="userHasReviewed" slot="start" :icon="checkmarkCircle" />
                  {{ userHasReviewed ? ($t('explore.details.reviewed') || $t('ui.place.reviewed')) : ($t('explore.details.review') || $t('ui.place.review')) }}
                </ion-button>
              </div>

              <div v-if="reviews.length > 0" class="review-list">
                <div v-for="review in displayedReviews" :key="review.id" class="review-card">
                  <div class="review-header">
                    <ion-avatar class="reviewer-avatar">
                      <img :src="review.user_profiles?.public_profile ? review.user_profiles?.avatar_url || '/favicon-32x32.png' : '/favicon-32x32.png'" />
                    </ion-avatar>
                    <div class="reviewer-info">
                      <span class="reviewer-name">{{ review.user_profiles?.public_profile ? review.user_profiles?.display_name || $t('ui.place.user') : ($t('profile.anonymous') || $t('ui.place.anonymous')) }}</span>
                      <span class="review-date">{{ fromNowToTaipei(review.created_at) }}</span>
                    </div>
                    <div class="review-stars-badge" v-if="review.rating">
                      <span class="star-badge-icon">★</span>
                      <span class="star-badge-val">{{ review.rating }}</span>
                    </div>
                  </div>

                  <p v-if="review.comment" class="review-comment">{{ review.comment }}</p>

                  <!-- Owner Response (if exists) -->
                  <div class="owner-reply-block" v-if="review.owner_response">
                    <div class="owner-reply-header">
                      <span class="owner-reply-badge">🏪 {{ $t('business.reviews.ownerReplyBadge') || $t('ui.place.ownerResponse') }}</span>
                      <span class="owner-reply-date" v-if="review.owner_responded_at">{{ fromNowToTaipei(review.owner_responded_at) }}</span>
                    </div>
                    <p class="owner-reply-text">{{ review.owner_response }}</p>
                  </div>

                  <!-- User's own review actions -->
                  <div class="review-actions-row" v-if="currentUser?.id === review.user_id">
                    <ion-button fill="clear" size="small" color="carrot" class="action-btn" @click="openFacilityReview">
                      <ion-icon :icon="createOutline" slot="start" />
                      {{ $t('common.edit') || $t('ui.place.edit') }}
                    </ion-button>
                    <ion-button fill="clear" size="small" color="danger" class="action-btn" @click="review.id && confirmDeleteReview(review.id)">
                      <ion-icon :icon="trashOutline" slot="start" />
                      {{ $t('common.delete') || $t('ui.place.delete') }}
                    </ion-button>
                  </div>
                </div>
              </div>
              <p v-else class="no-consensus-text">
                {{ combinedFacilities.length ? ($t('facilityReview.noReviewsYet') || $t('ui.place.noReviewsYet')) : ($t('facilityReview.noConsensusYet') || $t('ui.place.noVisitorReportsYetBeThe')) }}
              </p>
            </div>

            <!-- Sponsored card — placed after the Rate & Review CTA (not
                 before it) so it doesn't sit between the user and the
                 engagement action this page wants them to take. Reuses
                 the tall image-top "trip" card layout (no side margin of
                 its own, so it fills the page's ion-padding width like
                 the surrounding Handling Details / Address cards).
                 Restricted to partner/trip sponsors only (not another
                 location or product) and gold/silver tier — reserved for
                 the more prominent sponsors, but not gold-only anymore
                 since that pool alone is too thin for good variety.
                 Skipped entirely when this place is itself a gold
                 partner — showing another sponsor's ad on a gold
                 partner's own page is redundant, not just duplicative.
                 Always shown alongside the real banner (not just as a
                 fallback when it fails to fill) — same always-on treatment
                 as the recurring native cards in Search/Explore/Trip/Store. -->
            <HouseAdNativeCard
                v-if="showAds && String(place?.partner_tier || '').toLowerCase() !== 'gold'"
                mode="trip"
                :only-kinds="['partner', 'trip']"
                :only-tiers="['gold', 'silver']"
                :slot="0"
            />

            <!-- Similar Places (queried when scrolled near) -->
            <LazySection placeholder-height="1px" @load="onSimilarSectionVisible">
            <div v-if="similarPlaces.length" class="related-section">
              <h3 class="section-heading">{{ $t('explore.details.similarPlaces') }}</h3>
              <div class="discover-grid">
                <ion-card
                    v-for="p in similarPlaces"
                    :key="p.id"
                    class="discover-item"
                    :class="p.partner_tier ? 'tier-card-' + p.partner_tier.toLowerCase() : ''"
                    button
                    @click="openSimilar(p)"
                >
                  <div v-if="p.partner_tier" class="tier-badge" :class="p.partner_tier.toLowerCase()">
                    <ion-icon :icon="sparkles" />
                    {{ p.partner_tier.toUpperCase() }}
                  </div>

                  <img
                      :src="p.image || '/placeholders/place.svg'"
                      alt="place"
                      class="discover-img"
                  />
                  <ion-label class="discover-label">
                    <div class="discover-meta-row">
                      <ion-chip class="capitalize similar-type-chip">
                        {{ placeTypeLabel(p.type) }}
                      </ion-chip>
                    </div>
                    <h3 :class="p.partner_tier ? 'product-name-' + p.partner_tier.toLowerCase() : ''">
                      {{ p.name }}
                    </h3>
                    <div class="discover-footer">
                      <p>
                        <span v-if="p.review_count">★ {{ (p.avg_rating || 0).toFixed(1) }} · </span>{{ formatDistance(p.distance) }}
                      </p>
                      <span v-if="p.partner_tier" class="premium-verified-tag">{{ $t('explore.details.officialPartner') }}</span>
                    </div>
                  </ion-label>
                </ion-card>
              </div>
            </div>
            </LazySection>

            <!-- 🏪 "Are you the owner?" — only after repeat visits to an unclaimed place -->
            <div v-if="showClaimHint" class="claim-hint-card">
              <ion-icon :icon="storefrontOutline" class="claim-hint-icon" />
              <div class="claim-hint-text">
                <strong>{{ $t('business.claim.hintTitle') }}</strong>
                <p>{{ $t('business.claim.hintBody') }}</p>
                <ion-button size="small" fill="outline" color="carrot" @click="claimBusiness">
                  {{ $t('business.claim.action') }}
                </ion-button>
              </div>
              <button type="button" class="claim-hint-close" :aria-label="$t('common.close')" @click="dismissClaimHint">
                <ion-icon :icon="closeOutline" />
              </button>
            </div>

            <!-- Footer meta -->
            <p v-if="place?.author?.public_profile" class="attribution-text">
              {{ $t('home.addedBy', { author: place.author.display_name }) }} - {{ fromNowToTaipei(place.created_at) }}
            </p>
            <p v-else class="attribution-text">
              {{ $t('home.added') }} {{ fromNowToTaipei(place.created_at) }}
            </p>

            <!-- PREVIEW ONLY: partner credit -->
            <a v-if="partnerLink" :href="partnerLink" target="_blank" rel="noopener" class="partner-source-card">
              <!-- PREVIEW ONLY: the release build must bundle this logo, not load it from their site -->
              <img class="partner-source-icon" src="https://www.islamtaiwan.com/icons/app-icon-transparent-bg.png" alt="" />
              <span class="partner-source-text">
                <strong>{{ partnerLabel }}</strong>
                <small>{{ partnerLabel === 'View on IslamTaiwan' ? 'Opens their website' : 'View this place on their website' }}</small>
              </span>
              <ion-icon :icon="chevronForwardOutline" class="partner-source-chevron" />
            </a>

            <!-- Audit History Log (queried when scrolled near) -->
            <LazySection placeholder-height="1px">
              <AuditHistoryLog ref="auditLogRef" entityType="location" :entityId="place.id" :createdAt="place.created_at" />
            </LazySection>
            </template>
            <div v-else class="preview-rest" aria-busy="true">
              <div class="skeleton-actions-row">
                <ion-skeleton-text animated class="skeleton-action-btn" />
                <ion-skeleton-text animated class="skeleton-action-btn" />
                <ion-skeleton-text animated class="skeleton-action-btn" />
              </div>
              <div class="skeleton-desc-block">
                <ion-skeleton-text animated style="width: 100%; height: 12px; margin-bottom: 8px;" />
                <ion-skeleton-text animated style="width: 95%; height: 12px; margin-bottom: 8px;" />
                <ion-skeleton-text animated style="width: 70%; height: 12px; margin-bottom: 16px;" />
              </div>
              <ion-skeleton-text animated class="skeleton-map" />
            </div>
          </div>
        </div>
      </div>

      <!-- Skeleton while loading -->
      <div v-else class="ion-padding skeleton-container">
        <!-- Hero image placeholder -->
        <ion-skeleton-text animated class="skeleton-hero" />

        <!-- Title & Subtitle placeholders -->
        <ion-skeleton-text animated class="skeleton-title-line" />
        <ion-skeleton-text animated class="skeleton-subtitle-line" />

        <!-- Quick actions row placeholders -->
        <div class="skeleton-actions-row">
          <ion-skeleton-text animated class="skeleton-action-btn" />
          <ion-skeleton-text animated class="skeleton-action-btn" />
          <ion-skeleton-text animated class="skeleton-action-btn" />
        </div>

        <!-- Description placeholders -->
        <div class="skeleton-desc-block">
          <ion-skeleton-text animated style="width: 100%; height: 12px; margin-bottom: 8px;" />
          <ion-skeleton-text animated style="width: 95%; height: 12px; margin-bottom: 8px;" />
          <ion-skeleton-text animated style="width: 70%; height: 12px; margin-bottom: 16px;" />
        </div>

        <!-- Interactive Map placeholder -->
        <ion-skeleton-text animated class="skeleton-map" />

        <!-- Grid of facility rectangular badges -->
        <div class="skeleton-facilities-grid">
          <ion-skeleton-text animated class="skeleton-facility-card" />
          <ion-skeleton-text animated class="skeleton-facility-card" />
          <ion-skeleton-text animated class="skeleton-facility-card" />
        </div>
      </div>
    </ion-content>

    <!-- 🟢 Fullscreen image modal -->
    <ion-modal :is-open="showImageModal" @didDismiss="closeImageModal">
      <ion-content fullscreen>
        <ion-button
            fill="solid"
            color="carrot"
            class="image-modal-close-btn"
            @click="closeImageModal"
        >
          ✕
        </ion-button>

        <Swiper
            v-if="showImageModal"
            :modules="[Zoom, Pagination]"
            :zoom="true"
            :slides-per-view="1"
            :pagination="{ clickable: true }"
            :initial-slide="initialPhotoIndex"
            class="fullscreen-swiper"
        >
          <SwiperSlide v-if="place?.image">
            <div class="swiper-zoom-container">
              <img :src="place.image" :alt="$t('ui.place.placeImage2')"/>
            </div>
          </SwiperSlide>
          <SwiperSlide v-for="photo in locationPhotos" :key="photo.id">
            <div class="swiper-zoom-container">
              <img :src="photo.url" :alt="$t('ui.place.placeImage2')"/>
            </div>
          </SwiperSlide>
        </Swiper>
      </ion-content>
    </ion-modal>

    <!-- Save Location Modal -->
    <SaveLocationModal
      :is-open="showSaveLocationModal"
      :location-id="place?.id || 0"
      :location-name="place?.name || ''"
      @close="showSaveLocationModal = false"
      @saved="checkSavedState(place?.id || 0)"
    />

    <ion-modal 
      :is-open="showTwoStepGate" 
      @didDismiss="showTwoStepGate = false" 
      class="two-step-gate-modal"
      :initial-breakpoint="0.6"
      :breakpoints="[0, 0.6, 0.95]"
      :handle="true"
    >
      <ion-content class="ion-no-padding">
        <!-- Place Image Banner -->
        <div class="place-banner">
          <img v-if="place?.image" :src="place.image" class="place-img" />
          <div v-else class="place-placeholder-banner">
            <span class="placeholder-icon">🕌</span>
          </div>
          <div class="category-badge-wrapper">
            <span class="category-badge">{{ place?.type || $t('ui.place.location') }}</span>
          </div>
        </div>

        <div class="ion-padding content-wrapper ion-text-center">
          <h2 class="place-title">{{ place?.name }}</h2>
          <p v-if="place?.address" class="place-address">
            <ion-icon :icon="navigateOutline" class="address-icon" /> {{ place.address }}
          </p>

          <div class="gate-divider"></div>

          <template v-if="gateStep === 1">
            <h3 class="gate-heading">{{ $t('facilityReview.gate.didYouVisitPrompt') || $t('ui.place.didYouVisitHere') }}</h3>
            <p class="gate-desc">{{ $t('facilityReview.gate.didYouVisitDesc') }}</p>
            <div class="gate-buttons">
              <ion-button expand="block" color="carrot" class="action-btn" @click="goToStep2">
                {{ $t('facilityReview.gate.yes') }}
              </ion-button>
              <ion-button expand="block" fill="clear" color="medium" class="cancel-btn" @click="dismissGate">
                {{ $t('facilityReview.gate.no') }}
              </ion-button>
            </div>
          </template>

          <template v-else-if="gateStep === 2">
            <h3 class="gate-heading">{{ $t('facilityReview.gate.leaveReview') }}</h3>
            <p class="gate-desc">{{ $t('facilityReview.gate.leaveReviewDesc') }}</p>
            <div class="gate-buttons">
              <ion-button expand="block" color="carrot" class="action-btn" @click="openReviewFromGate">
                {{ $t('facilityReview.gate.writeReview') }}
              </ion-button>
              <ion-button expand="block" fill="clear" color="medium" class="cancel-btn" @click="showTwoStepGate = false">
                {{ $t('facilityReview.gate.maybeLater') }}
              </ion-button>
            </div>
          </template>
        </div>
      </ion-content>
    </ion-modal>

    <!-- Facility Review Modal -->
    <FacilityReviewModal
      :is-open="facilityReviewModalOpen"
      :location-id="place?.id || 0"
      :location-name="place?.name || ''"
      :is-accommodation="isAccommodation"
      @close="facilityReviewModalOpen = false"
      @success="handleReviewSuccess"
    />

    <!-- 🏷️ Promotions Bottom Sheet Modal -->
    <ion-modal 
      :is-open="showPromosModal" 
      @didDismiss="showPromosModal = false" 
      class="bottom-sheet-modal"
      :initial-breakpoint="0.6"
      :breakpoints="[0, 0.6, 0.95]"
      :handle="true"
    >
      <ion-header>
        <ion-toolbar>
          <ion-title>{{ $t('business.tabs.promos') || $t('ui.place.promotions') }}</ion-title>
          <ion-buttons slot="end">
            <ion-button @click="showPromosModal = false">{{ $t('common.close') || $t('ui.place.close') }}</ion-button>
          </ion-buttons>
        </ion-toolbar>
      </ion-header>
      <ion-content class="ion-padding">
        <div class="promos-modal-list">
          <div v-for="promo in activePromos" :key="promo.id" class="promo-card">
            <div class="promo-badge">
              <ion-icon :icon="sparkles" />
              <span>{{ $t('ui.place.specialOffer') }}</span>
            </div>
            <h4 class="promo-title">{{ promo.title }}</h4>
            <p v-if="promo.body" class="promo-body">{{ promo.body }}</p>
          </div>
        </div>
      </ion-content>
    </ion-modal>

    <!-- 🍽️ Menu Bottom Sheet Modal -->
    <ion-modal 
      :is-open="showMenuModal" 
      @didDismiss="showMenuModal = false" 
      class="bottom-sheet-modal"
      :initial-breakpoint="0.7"
      :breakpoints="[0, 0.7, 0.95]"
      :handle="true"
    >
      <ion-header>
        <ion-toolbar>
          <ion-title>{{ $t('business.tabs.menu') || $t('ui.place.menu') }}</ion-title>
          <ion-buttons slot="end">
            <ion-button @click="showMenuModal = false">{{ $t('common.close') || $t('ui.place.close') }}</ion-button>
          </ion-buttons>
        </ion-toolbar>
      </ion-header>
      <ion-content class="ion-padding">
        <div class="menu-modal-list">
          <div v-for="item in menuItems" :key="item.id" class="menu-item-row">
            <img v-if="item.photo_url" :src="item.photo_url" class="menu-item-photo" />
            <div v-else class="menu-item-photo-placeholder">
              <ion-icon :icon="restaurantOutline" />
            </div>
            <div class="menu-item-info">
              <div class="menu-item-header">
                <span class="menu-item-name">{{ item.name }}</span>
                <span v-if="item.price != null" class="menu-item-price">${{ item.price }}</span>
              </div>
              <p v-if="item.description" class="menu-item-description">{{ item.description }}</p>
            </div>
          </div>
        </div>
      </ion-content>
    </ion-modal>
  </ion-page>
</template>

<script setup lang="ts">
import { placeTypeLabel } from '@/utils/dbLabels'
import { pushOrBack } from '@/utils/pushOrBack'
import AdRemoveLine from '@/components/ads/AdRemoveLine.vue'
import {
  IonPage,
  IonContent,
  IonSkeletonText,
  IonIcon,
  IonItem,
  IonLabel,
  IonModal,
  IonButton, IonHeader, IonChip,
  IonList,
  IonCard,
  IonAvatar,
  IonToolbar, IonTitle, IonButtons,
  popoverController, onIonViewDidEnter,
  alertController, toastController
} from '@ionic/vue'
import { Capacitor } from '@capacitor/core'
import HouseAdNativeCard from '@/components/ads/HouseAdNativeCard.vue'
import OfferCodeCard from '@/components/offers/OfferCodeCard.vue'
import { isAdFree } from '@/composables/useSubscriptionStatus'
import { useAdSlotCollapsed, adSpaceStyle } from '@/composables/useAdFallback'
import { scheduleBannerUpdate } from '@/plugins/admob'
import {ref, onMounted, computed, nextTick, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import {onIonViewWillEnter} from '@ionic/vue'
import {useRoute, useRouter} from 'vue-router'
import {supabase} from '@/plugins/supabaseClient'
import { isMemberUser } from '@/utils/guestAwareness'
import {Share} from '@capacitor/share'
import {Swiper, SwiperSlide} from 'swiper/vue'
import {Pagination, Zoom} from 'swiper/modules'
import 'swiper/css'
import 'swiper/css/pagination'
import 'swiper/css/zoom'
import AppHeader from '@/components/AppHeader.vue'
import AuditHistoryLog from '@/components/AuditHistoryLog.vue'
import LazySection from '@/components/LazySection.vue'
import { handOffPlace, peekPlacePreview, runAfterPaint, type PlacePreview } from '@/services/detailHandoff'
import {
  alertCircle, informationCircle, chevronDown, chevronUp,
  alertCircleOutline, callOutline, cashOutline, chatboxEllipsesOutline,
  createOutline, documentTextOutline, logoInstagram,
  trashOutline,
  navigateOutline,
  locationOutline,
  shareSocialOutline,
  sparkles,
  shieldCheckmarkOutline,
  bookmarkOutline,
  bookmark,
  briefcaseOutline,
  ribbonOutline,
  storefrontOutline,
  closeOutline,
  checkmarkCircle,
  logoFacebook,
  logoTiktok,
  globeOutline,
  chevronForwardOutline,
  restaurantOutline,
  sendOutline
} from 'ionicons/icons'
import dayjs from "dayjs";
import utc from "dayjs/plugin/utc";
import timezone from "dayjs/plugin/timezone";
import relativeTime from "dayjs/plugin/relativeTime";

dayjs.extend(utc);
dayjs.extend(timezone);
dayjs.extend(relativeTime);

function fromNowToTaipei(dateString?: string) {
  if (!dateString) return ''
  return dayjs.utc(dateString).tz('Asia/Taipei').fromNow()
}

import {ActivityLogService} from "@/services/ActivityLogService";
import { Browser } from '@capacitor/browser'
import {ClaimService} from "@/services/ClaimService";
import { useSavedLocations } from '@/composables/useSavedLocations';
import SaveLocationModal from '@/components/SaveLocationModal.vue';
import mapsLoader from '@/plugins/googleMapsLoader'
import { useLocation } from '@/composables/useLocation'
import { currentUser } from '@/composables/userProfile'
import { MUSLIM_FACILITIES } from '@/constants/muslimFacilities'
import FacilityReviewModal from '@/components/FacilityReviewModal.vue'
import { halalCertLink } from '@/lib/halalCert'
import { placeMapsUrl } from '@/utils/mapsLink'
import PlaceUpcomingEvents from '@/components/events/PlaceUpcomingEvents.vue'
import type { LocationReview, FacilitySummary } from '@/types/LocationReview'

type DayKey = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun"

type OpeningHours = {
  [key: string]: {
    active: boolean
    open: string
    close: string
  }
}

type PlaceDetail = {
  id: number
  name: string
  lat: number
  lng: number
  image?: string | null
  address?: string | null
  description?: string | null
  type: string
  location_types: { name: string } | null
  phone?: string | null
  instagram?: string | null
  facebook?: string | null
  tiktok?: string | null
  website?: string | null
  line_id?: string | null
  /** Quick buttons the owner switched off (see set_location_quick_actions). */
  hiddenQuickActions?: string[]
  foodpanda_url?: string | null
  ubereats_url?: string | null
  google_maps_url?: string | null
  price_range?: string | null
  opening_hours?: OpeningHours | null
  created_at?: string
  author?: {
    display_name: string | null;
    public_profile: boolean;
  } | null;
  partner_tier?: 'Gold' | 'Silver' | 'Bronze' | null;
  approved?: boolean;
  tags?: string[] | null;
  is_claimed?: boolean;
  typeId?: number | null;
  has_prayer_room?: boolean;
  has_wudu?: boolean;
  is_alcohol_free?: boolean;
  has_bidet?: boolean;
  has_space_to_pray?: boolean;
  is_pork_free?: boolean;
  is_cash_only?: boolean;
  has_halal_food?: boolean;
  has_vegan_option?: boolean;
  is_muslim_owned?: boolean;
  is_muslim_staff?: boolean;
  has_free_wifi?: boolean;
  has_qibla_direction?: boolean;
  halal_status?: string | null;
  halal_cert_url?: string | null;
  avg_rating?: number;
  review_count?: number;
}

type LocationCertification = {
  certified_at: string | null
  proof_url?: string | null
  partner: {
    id: string
    name: string
    logo_url: string | null
    partner_tier: 'gold' | 'silver' | 'bronze' | null
    partner_type: string | null
    verified: boolean
  }
}


type SimilarPlace = {
  id: number
  name: string
  image: string | null
  type: string
  avg_rating: number | null
  review_count: number | null
  partner_tier: string | null
  distance: number
}

const similarPlaces = ref<SimilarPlace[]>([])

const certifications = ref<LocationCertification[]>([])
const loadingCertifications = ref(false)

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const place = ref<PlaceDetail | null>(null)
const auditLogRef = ref<InstanceType<typeof AuditHistoryLog> | null>(null)
const showAllTags = ref(false)
const showAllBadges = ref(false)
const canEdit = ref(false)
const isOwner = ref(false)
const isAdminUser = ref(false)

// "Are you the owner?" card: shown from the 3rd open of the same unclaimed place on this device.
const CLAIM_HINT_VISITS = 3
const claimHintVisits = ref(0)
const claimHintDismissed = ref(false)
const showClaimHint = computed(() =>
  !!place.value && !place.value.is_claimed && !isOwner.value && !isAdminUser.value &&
  claimStatus.value !== 'pending' && !claimHintDismissed.value && claimHintVisits.value >= CLAIM_HINT_VISITS
)
function trackClaimHintVisit(id: number | string) {
  try {
    claimHintDismissed.value = localStorage.getItem(`claim_hint_dismissed:${id}`) === '1'
    const n = Number(localStorage.getItem(`claim_hint_visits:${id}`) || 0) + 1
    localStorage.setItem(`claim_hint_visits:${id}`, String(n))
    claimHintVisits.value = n
  } catch { claimHintVisits.value = 0 }
}
function dismissClaimHint() {
  claimHintDismissed.value = true
  try { if (place.value) localStorage.setItem(`claim_hint_dismissed:${place.value.id}`, '1') } catch { /* ignore */ }
}
const ownerName = ref<string | null | undefined>() // undefined until looked up, null = no name to show
const claimStatus = ref<'pending' | 'approved' | 'rejected' | null>(null)
const modules = [Pagination, Zoom]
const isLoggedIn = ref(false)
// Is this quick button switched on by the store's owner? (Everything is on by default.)
const qc = (key: string) => !place.value?.hiddenQuickActions?.includes(key)
const isNative = ref(Capacitor.isNativePlatform())
const adSlotCollapsed = useAdSlotCollapsed('ad-space-place-detail', isAdFree)

const showAds = computed(() => !isAdFree.value)

onIonViewDidEnter(() => {
  scheduleBannerUpdate()
})

// Saved Locations
const { isLocationSaved, checkSavedState } = useSavedLocations()
const showSaveLocationModal = ref(false)

const isScrolled = ref(false)
const handleScroll = (ev: any) => {
  isScrolled.value = ev.detail.scrollTop > 80
}

const showImageModal = ref(false)
const locationPhotos = ref<any[]>([])
const menuItems = ref<any[]>([])
const activePromos = ref<any[]>([])
const showPromosModal = ref(false)
const showMenuModal = ref(false)
const showAdditionalDetails = ref(false)
const showAllHours = ref(false)
const showAllReviews = ref(false)
const displayedReviews = computed(() => {
  if (reviews.value.length <= 1) return reviews.value
  return showAllReviews.value ? reviews.value : [reviews.value[0]]
})
const initialPhotoIndex = ref(0)

function openImageModal(index = 0) {
  initialPhotoIndex.value = index
  if (place.value) {
    ActivityLogService.log("explore_detail_open_image", {
      id: place.value.id,
      name: place.value.name,
      photo_index: index
    });
  }
  showImageModal.value = true
}

function openSaveModal() {
  if (!place.value) return
  showSaveLocationModal.value = true
  ActivityLogService.log("location_save_click", {
    location_id: place.value.id,
    location_name: place.value.name,
    source: "place_details"
  })
}

function closeImageModal() {
  showImageModal.value = false
}

const loading = ref(true)

/* ---------------- Map State ---------------- */
let mapInstance: google.maps.Map | null = null
let placeMarker: google.maps.marker.AdvancedMarkerElement | null = null
let userMarker: google.maps.marker.AdvancedMarkerElement | null = null
let advancedMarkerLib: typeof google.maps.marker | null = null
const { userLocation } = useLocation()
const detailMapRef = ref<HTMLElement | null>(null)

const MAP_ID = '6d203f1adb514723' // Same as ExploreView

const initMap = async () => {
  const el = detailMapRef.value
  if (!el || !place.value) return
  
  const [{Map}, marker] = await Promise.all([
    mapsLoader.importLibrary('maps'),
    mapsLoader.importLibrary('marker')
  ])
  advancedMarkerLib = marker
  
  const center = { lat: place.value.lat, lng: place.value.lng }
  
  mapInstance = new Map(el, {
    center,
    zoom: 16,
    disableDefaultUI: true,
    mapId: MAP_ID,
    clickableIcons: false,
    // Display-only: no pan/zoom, so scrolling the page over the map just
    // scrolls the page. "Open" next to the address launches full Google Maps.
    gestureHandling: 'none',
    keyboardShortcuts: false,
    draggable: false,
    scrollwheel: false,
    disableDoubleClickZoom: true
  })
  
  // Create place marker with custom pin element
  const pinElement = document.createElement('div')
  pinElement.className = 'place-marker-pin'
  pinElement.innerHTML = `
    <svg viewBox="0 0 24 24" width="36" height="36" fill="var(--ion-color-carrot, #ff9800)">
      <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5z"/>
    </svg>
  `
  
  placeMarker = new marker.AdvancedMarkerElement({
    position: center,
    map: mapInstance,
    content: pinElement,
    title: place.value.name
  })
  
  // Add user location marker if available
  if (userLocation.value) {
    const dot = document.createElement('div')
    dot.className = 'user-location-dot'
    
    userMarker = new marker.AdvancedMarkerElement({
      position: { lat: userLocation.value.lat, lng: userLocation.value.lng },
      map: mapInstance,
      content: dot,
      title: t('ui.place.yourLocation')
    })
  }
}

watch([place, detailMapRef], ([newPlace, el]) => {
  if (newPlace && el) {
    initMap()
  }
})

const formattedOpeningHours = computed(() => {
  if (!place.value?.opening_hours) return {}

  // Check if opening_hours is in Google Places format (with periods)
  const hours = place.value.opening_hours as any
  if (hours.periods && Array.isArray(hours.periods)) {
    const dayMap = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"]
    const labels = {
      sun: "Sun",
      mon: "Mon",
      tue: "Tue",
      wed: "Wed",
      thu: "Thu",
      fri: "Fri",
      sat: "Sat",
    }

    const result: any = {}
    
    // Initialize all days as closed
    dayMap.forEach(day => {
      result[labels[day as keyof typeof labels]] = { active: false, open: '', close: '' }
    })

    // Process periods
    hours.periods.forEach((period: any) => {
      if (!period?.open) return
      
      const dayKey = dayMap[period.open.day] as keyof typeof labels
      if (!dayKey) return
      
      const openTime = period.open.time ? period.open.time.replace(':', '') : ''
      const closeTime = period.close?.time ? period.close.time.replace(':', '') : (period.open.time === '0000' ? '2400' : '')
      
      // Format time from HHMM to HH:MM
      const formatTime = (time: string) => {
        if (time.length === 4) {
          return `${time.substring(0, 2)}:${time.substring(2, 4)}`
        }
        return time
      }

      // A day can have several periods (split shifts such as 11:00-14:00 and 17:00-19:00): keep all of them.
      const shift = {
        open: formatTime(openTime),
        close: closeTime ? formatTime(closeTime) : t('explore.details.open24Hours') || '24h'
      }
      const existing = result[labels[dayKey]]
      if (existing.active) {
        existing.shifts.push(shift)
        existing.shifts.sort((a: any, b: any) => a.open.localeCompare(b.open))
        existing.open = existing.shifts[0].open
        existing.close = existing.shifts[0].close
      } else {
        result[labels[dayKey]] = { active: true, ...shift, shifts: [shift] }
      }
    })

    return result
  }

  // Original format (day keys with active/open/close)
  const order = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]
  const labels = {
    mon: "Mon",
    tue: "Tue",
    wed: "Wed",
    thu: "Thu",
    fri: "Fri",
    sat: "Sat",
    sun: "Sun",
  }

  const result: any = {}
  order.forEach(day => {
    const key = day as DayKey
    if (place.value?.opening_hours?.[key]) {
      result[labels[key]] = place.value.opening_hours[key]
    }
  })

  return result
})

const isOpenNow = computed(() => {
  if (!place.value?.opening_hours) return false
  
  const hours = place.value.opening_hours as any
  
  // Check if opening_hours is in Google Places format (with periods)
  if (hours.periods && Array.isArray(hours.periods)) {
    const now = dayjs().tz('Asia/Taipei')
    const currentDay = now.day() // 0 = Sunday, 1 = Monday, etc.
    const currentTime = now.format('HHmm')
    
    for (const period of hours.periods) {
      // Skip malformed periods (same validation as ExploreView)
      if (!period?.open || !period?.close) continue
      if (typeof period.open.day !== 'number' || typeof period.close.day !== 'number') continue
      if (typeof period.open.time !== 'string' || typeof period.close.time !== 'string') continue
      
      const openDay = period.open.day
      const closeDay = period.close.day
      const openTime = period.open.time.replace(':', '')
      const closeTime = period.close.time.replace(':', '')
      
      // Handle same day opening
      if (openDay === currentDay && closeDay === currentDay) {
        if (currentTime >= openTime && currentTime <= closeTime) {
          return true
        }
      }
      // Handle overnight (e.g., opens Monday, closes Tuesday)
      else if (openDay === currentDay && closeDay !== currentDay) {
        if (currentTime >= openTime) {
          return true
        }
      }
      else if (closeDay === currentDay && openDay !== currentDay) {
        if (currentTime <= closeTime) {
          return true
        }
      }
    }
    
    return false
  }
  
  // Original format - check if current day is active and within time range
  const now = dayjs().tz('Asia/Taipei')
  const currentDay = now.day()
  const currentTime = now.format('HH:mm')
  const dayMap = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"]
  const currentDayKey = dayMap[currentDay] as DayKey
  
  const todayHours = hours[currentDayKey]
  if (!todayHours || !todayHours.active) return false
  
  return currentTime >= todayHours.open && currentTime <= todayHours.close
})

// Collapsed: only today's row; expanded: the whole week.
const visibleOpeningHours = computed(() => {
  const all = formattedOpeningHours.value as Record<string, any>
  if (showAllHours.value || !(todayDayLabel.value in all)) return all
  return { [todayDayLabel.value]: all[todayDayLabel.value] }
})

const todayDayLabel = computed(() => {
  const now = dayjs().tz('Asia/Taipei')
  const currentDay = now.day()
  const labels = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
  return labels[currentDay]
})

// same link as the Explore card arrow: name searched around the saved pin
const mapsUrl = computed(() => place.value
  ? placeMapsUrl({ name: place.value.name, address: place.value.address, lat: place.value.lat, lng: place.value.lng, google_maps_url: place.value.google_maps_url })
  : '')


/* ---------------- Loading ----------------
 * 1. Opened from a card: the card's data (name, photo, type...) paints at once from the hand-off.
 * 2. The main row, the signed-in user and the queries keyed only by the id (photos, menu,
 *    promotions, certifications) run together; the page reveals as soon as the main row is in.
 * 3. Queries that need the row (author, owner name) or the user (role, ownership, claim,
 *    check-in) follow straight away.
 * 4. Below the fold waits: reviews and the view log run once the page has painted; similar
 *    places and the change history only when scrolled near.
 */
const detailsReady = ref(false)     // the full row is on screen (not just the card preview)
const photosLoaded = ref(false)
const previewThumb = ref<string | null>(null)
const heroImageLoaded = ref(false)
const ratingKnown = computed(() => detailsReady.value || place.value?.review_count !== undefined)
let loadSeq = 0
let similarWanted = false           // the Similar Places section has been scrolled near

function placeFromPreview(p: PlacePreview): PlaceDetail {
  return {
    id: p.id,
    name: p.name,
    image: p.image ?? null,
    type: p.type ?? '',
    lat: p.lat as number,
    lng: p.lng as number,
    address: p.address,
    location_types: null,
    author: null,
    partner_tier: (p.partner_tier ?? null) as PlaceDetail['partner_tier'],
    is_claimed: p.is_claimed,
    avg_rating: p.avg_rating === undefined ? undefined : (p.avg_rating ?? 0),
    review_count: p.review_count === undefined ? undefined : (p.review_count ?? 0),
  }
}

const PLACE_SELECT = `
        id,
        name,
        lat,
        lng,
        image,
        address,
        description,
        created_by,
        phone,
        instagram,
        facebook,
        tiktok,
        website,
        line_id,
        hidden_quick_actions,
        foodpanda_url,
        ubereats_url,
        google_maps_url,
        price_range,
        opening_hours,
        created_at,
        approved,
        tags,
        is_claimed,
        type_id,
        has_prayer_room,
        has_wudu,
        is_alcohol_free,
        has_bidet,
        has_space_to_pray,
        is_pork_free,
        is_cash_only,
        has_halal_food,
        has_vegan_option,
        is_muslim_owned,
        is_muslim_staff,
        has_free_wifi,
        has_qibla_direction,
        halal_status,
        halal_cert_url,
        avg_rating,
        review_count,
        location_types(name),
        partner:partners(partner_tier)
      `

/** Photos, menu, promotions and certifications: need only the id. */
function loadIdKeyedDetails(locationId: string | number): Promise<void>[] {
  const photos = (async () => {
    try {
      const res = await supabase
        .from('location_photos')
        .select('*')
        .eq('location_id', locationId)
        .order('sort_order', { ascending: true })
      locationPhotos.value = res.data || []
    } catch (err) {
      console.error('Failed to load location photos:', err)
      locationPhotos.value = []
    } finally {
      photosLoaded.value = true
    }
  })()

  const menu = (async () => {
    try {
      const res = await supabase
        .from('location_menu_items')
        .select('*')
        .eq('location_id', locationId)
        .order('sort_order', { ascending: true })
      menuItems.value = res.data || []
    } catch (err) {
      console.error('Failed to load menu items:', err)
      menuItems.value = []
    }
  })()

  const promos = (async () => {
    try {
      const res = await supabase
        .from('location_promotions')
        .select('*')
        .eq('location_id', locationId)
        .eq('is_active', true)
        .order('created_at', { ascending: false })
      activePromos.value = res.data || []
    } catch (err) {
      console.error('Failed to load promotions:', err)
      activePromos.value = []
    }
  })()

  return [photos, menu, promos, fetchLocationCertifications(Number(locationId))]
}

// PREVIEW ONLY: IslamTaiwan, from a local file. Nothing is written anywhere.
const partnerLink = ref('')
const partnerClosed = ref(false)
const partnerLabel = ref('Also available on IslamTaiwan')

async function loadPartnerPreview(rawId: string): Promise<boolean> {
  partnerLink.value = ''
  partnerClosed.value = false
  partnerLabel.value = 'Also available on IslamTaiwan'
  if (!(import.meta.env.DEV || import.meta.env.VITE_PARTNER_PREVIEW === '1')) return false
  const { default: preview } = await import('@/dev/islamtaiwanPreview.json')
  partnerLink.value = (preview.linked as Record<string, { url: string }>)[rawId]?.url ?? ''
  // Places the owner added that IslamTaiwan also has: credit both.
  const theirs = (preview.fromThem as Record<string, string>)[rawId]
  if (theirs) {
    partnerLink.value = theirs
    partnerLabel.value = 'Also available on IslamTaiwan'
  }
  // Sample closure: place 92, checked on Google Maps as permanently closed.
  partnerClosed.value = rawId === '92'
  if (!rawId.startsWith('it-')) return false
  const p = (preview.newPlaces as Record<string, { name: string; lat: number; lng: number; address: string; phone: string; url: string }>)[rawId.slice(3)]
  if (!p) return false
  place.value = {
    id: 0, name: p.name, image: null, type: 'Muslim-friendly Restaurant', lat: p.lat, lng: p.lng,
    address: p.address, phone: p.phone, approved: true, created_at: new Date().toISOString(),
    location_types: null, tags: [], hiddenQuickActions: [],
    author: { display_name: 'IslamTaiwan', public_profile: true },
  } as unknown as PlaceDetail
  partnerLink.value = p.url
  partnerLabel.value = 'View on IslamTaiwan'
  detailsReady.value = true
  photosLoaded.value = true
  loading.value = false
  return true
}

const loadPlace = async () => {
  const seq = ++loadSeq
  const rawId = Array.isArray(route.params.id) ? route.params.id[0] : route.params.id
  if (!rawId) {
    loading.value = false
    return
  }

  if (await loadPartnerPreview(String(rawId))) return

  // Re-entering (back from edit/claim) or refreshing after a review: keep the page on screen
  // while it refreshes. A new open starts from the card's preview, or the skeleton.
  const showingThis = !!place.value && String(place.value.id) === String(rawId) && detailsReady.value
  if (!showingThis) {
    const preview = peekPlacePreview(rawId)
    place.value = preview ? placeFromPreview(preview) : null
    previewThumb.value = preview?.thumb && preview.thumb !== preview.image ? preview.thumb : null
    heroImageLoaded.value = false
    detailsReady.value = false
    photosLoaded.value = false
    loading.value = !preview
  }

  // When the place is known to exist (opened from a card, or on screen), the id-keyed queries
  // start together with the main row. A cold deep link waits for the row first, so a missing
  // place costs one query, as before.
  const idKeyed: Promise<void>[] = place.value ? loadIdKeyedDetails(rawId) : []

  const [placeResult, userResult] = await Promise.all([
    supabase.from('locations').select(PLACE_SELECT).eq('id', rawId).maybeSingle(),
    supabase.auth.getUser()
  ])
  if (seq !== loadSeq) return

  const { data, error } = placeResult
  if (error || !data) {
    if (error) console.error(error)
    // Not found: nothing to show (as before). A failed refresh keeps what is on screen.
    if (!error && !showingThis) place.value = null
    loading.value = false
    return
  }

  // A guest (anonymous scan session) is treated like a visitor: no check-in, save or claim
  const rawUser = userResult?.data?.user || null
  const user = isMemberUser(rawUser) ? rawUser : null

  const locationType = Array.isArray(data.location_types)
      ? data.location_types[0]
      : data.location_types

  place.value = {
    id: data.id,
    name: data.name,
    image: data.image,
    type: locationType?.name ?? t('ui.place.halalLocation'),
    lat: data.lat,
    lng: data.lng,
    address: data.address,
    description: data.description,
    phone: data.phone,
    instagram: data.instagram,
    facebook: data.facebook,
    tiktok: data.tiktok,
    website: data.website,
    line_id: data.line_id,
    hiddenQuickActions: data.hidden_quick_actions ?? [],
    foodpanda_url: data.foodpanda_url,
    ubereats_url: data.ubereats_url,
    google_maps_url: data.google_maps_url,
    price_range: data.price_range,
    opening_hours: data.opening_hours,
    created_at: data.created_at,
    approved: data.approved,
    is_claimed: data.is_claimed ?? false,
    author: null,
    location_types: locationType ?? null,
    tags: data.tags ?? [],
    partner_tier: Array.isArray(data.partner) ? data.partner[0]?.partner_tier : (data.partner as any)?.partner_tier,
    typeId: data.type_id,
    has_prayer_room: data.has_prayer_room,
    has_wudu: data.has_wudu,
    is_alcohol_free: data.is_alcohol_free,
    has_bidet: data.has_bidet,
    has_space_to_pray: data.has_space_to_pray,
    is_pork_free: data.is_pork_free,
    is_cash_only: data.is_cash_only,
    has_halal_food: data.has_halal_food,
    has_vegan_option: data.has_vegan_option,
    is_muslim_owned: data.is_muslim_owned,
    is_muslim_staff: data.is_muslim_staff,
    has_free_wifi: data.has_free_wifi,
    has_qibla_direction: data.has_qibla_direction,
    halal_status: data.halal_status,
    halal_cert_url: data.halal_cert_url,
    avg_rating: data.avg_rating,
    review_count: data.review_count
  }

  // Cold deep link: the id-keyed queries start now that the place is known to exist.
  if (!idKeyed.length) idKeyed.push(...loadIdKeyedDetails(data.id))

  // Reveal the page: the rest fills in behind it.
  detailsReady.value = true
  loading.value = false

  const promises: Promise<void>[] = [...idKeyed]

  // Author details (if creator exists)
  if (data.created_by) {
    promises.push((async () => {
      const res = await supabase
        .from('user_profiles')
        .select('display_name, public_profile')
        .eq('id', data.created_by)
        .maybeSingle()
      if (res.data && place.value && seq === loadSeq) {
        place.value.author = res.data
      }
    })())
  }

  trackClaimHintVisit(data.id)

  // Claimed status owner display name (if claimed)
  if (data.is_claimed) {
    promises.push((async () => {
      const res = await supabase
        .rpc('location_owner_name', { p_location_id: data.id })
      ownerName.value = (res.data as string | null) || null
    })())
  }

  // User authorization checks (role, ownership, claim)
  if (user) {
    isLoggedIn.value = true

    promises.push((async () => {
      const [roleRes, ownerRes, claimRes] = await Promise.all([
        supabase
          .from('user_roles')
          .select('role')
          .eq('user_id', user.id)
          .single(),
        supabase
          .from('location_owners')
          .select('role')
          .eq('location_id', data.id)
          .eq('user_id', user.id)
          .maybeSingle(),
        ClaimService.getUserClaimForLocation(data.id)
      ])

      const roleData = roleRes.data
      isOwner.value = !!ownerRes.data
      isAdminUser.value = roleData?.role === 'admin'

      if (
        user.id === data.created_by ||
        roleData?.role === 'admin' ||
        roleData?.role === 'contributor' ||
        isOwner.value
      ) {
        canEdit.value = true
      }

      if (!isOwner.value) {
        claimStatus.value = claimRes?.status ?? null
      }
    })())

    promises.push(loadCheckInState())
  }

  // Below the fold: once the page has painted.
  const below = new Promise<void>((resolve) => {
    runAfterPaint(() => {
      if (seq !== loadSeq) return resolve()
      const work: Promise<void>[] = [fetchReviewsAndSummary()]
      // Similar places load when their section is scrolled near; a refresh after that re-runs them.
      if (similarWanted) work.push(fetchSimilarPlaces())
      // Non-blocking Activity Log fire
      ActivityLogService.log("explore_place_detail_view", {
        id: data.id,
        name: data.name,
        type: locationType?.name ?? null
      })
      Promise.all(work).finally(() => resolve())
    })
  })
  promises.push(below)

  await Promise.all(promises)
}

function onSimilarSectionVisible() {
  if (similarWanted) return
  similarWanted = true
  if (detailsReady.value) fetchSimilarPlaces()
}

function distanceKm(lat1: number, lng1: number, lat2: number, lng2: number) {
  const rad = Math.PI / 180
  const dLat = (lat2 - lat1) * rad
  const dLng = (lng2 - lng1) * rad
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) ** 2
  return 6371 * 2 * Math.asin(Math.sqrt(a))
}

function formatDistance(km: number) {
  return km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1)} km`
}

async function fetchSimilarPlaces() {
  similarPlaces.value = []
  const current = place.value
  if (!current?.typeId || current.lat == null || current.lng == null) return

  try {
    const { data, error } = await supabase
      .from('locations')
      .select('id, name, image, lat, lng, avg_rating, review_count, location_types(name), partner:partners(partner_tier)')
      .eq('approved', true)
      .eq('type_id', current.typeId)
      .neq('id', current.id)
      .limit(100)

    if (error || !data) return

    const tierPriority: Record<string, number> = { gold: 1, silver: 2, bronze: 3 }

    similarPlaces.value = data
      .filter((p: any) => p.lat != null && p.lng != null)
      .map((p: any): SimilarPlace => {
        const type = Array.isArray(p.location_types) ? p.location_types[0] : p.location_types
        const partner = Array.isArray(p.partner) ? p.partner[0] : p.partner
        return {
          id: p.id,
          name: p.name,
          image: p.image,
          type: type?.name ?? current.type,
          avg_rating: p.avg_rating,
          review_count: p.review_count,
          partner_tier: partner?.partner_tier ?? null,
          distance: distanceKm(current.lat, current.lng, p.lat, p.lng)
        }
      })
      .sort((a, b) => {
        const tA = tierPriority[(a.partner_tier || '').toLowerCase()] || 4
        const tB = tierPriority[(b.partner_tier || '').toLowerCase()] || 4
        if (tA !== tB) return tA - tB
        return a.distance - b.distance
      })
      .slice(0, 15)
  } catch (err) {
    console.error('Failed to load similar places:', err)
  }
}

function openSimilar(p: SimilarPlace) {
  if (place.value) {
    ActivityLogService.log("related_place_click", {
      from_id: place.value.id,
      from_name: place.value.name,
      clicked_id: p.id,
      clicked_name: p.name,
    })
  }
  handOffPlace(p) // the card shows the full photo, already cached
  router.replace(`/place/${p.id}`)
}

async function fetchLocationCertifications(locationId: number) {
  loadingCertifications.value = true

  const { data, error } = await supabase
      .from('location_certifications')
      .select(`
    certified_at,
    proof_url,
    partners:partner_id (
      id,
      name,
      logo_url,
      partner_tier,
      partner_type,
      verified
    )
  `)
      .eq('location_id', locationId)
      .eq('status', 'active')



  if (!error && data) {
    certifications.value = data
        .map(c => {
          const body = Array.isArray(c.partners)
              ? c.partners[0]
              : c.partners

          if (!body) return null

          return {
            certified_at: c.certified_at ?? null,
            proof_url: c.proof_url ?? null,
            partner: body
          }
        })
        .filter(c => c !== null)
        .filter(c => c.partner.partner_tier === 'gold')
  }

  loadingCertifications.value = false
}

let hasEntered = false
onIonViewWillEnter(async () => {
  // The change history fetches itself when it first appears; only a re-entry refreshes it.
  const reentry = hasEntered
  hasEntered = true
  await loadPlace()
  if (reentry) auditLogRef.value?.fetchLogs()

  // Honor ?review=1 query parameter
  if (route.query.review === '1') {
    gateStep.value = 1
    showTwoStepGate.value = true
  }
})

const logInstagram = () => {
  if (!place.value) return;
  ActivityLogService.log("explore_detail_instagram", {
    id: place.value.id,
    instagram: place.value.instagram
  });
};

function goToPartner(id: string) {
  ActivityLogService.log("partner_click", {
    partner_id: id,
    source: "location_detail"
  })

  pushOrBack(router, `/partner/${id}`)
}


const share = async () => {
  if (!place.value) return

  await ActivityLogService.log("explore_detail_share", {
    id: place.value.id,
    name: place.value.name
  });

  await Share.share({
    title: place.value.name,
    text: `${place.value.name} (${place.value.type})\n🔗 https://app.halalformosa.com/place/${place.value.id}\n\nShared via Halal Formosa 🕌`,
    dialogTitle: t('search.details.share'),
  })
}

const logOpenMaps = () => {
  if (!place.value) return;
  ActivityLogService.log("explore_detail_open_maps", {
    id: place.value.id,
    name: place.value.name
  });
};

const logCall = () => {
  if (!place.value) return;
  ActivityLogService.log("explore_detail_call", {
    id: place.value.id,
    phone: place.value.phone
  });
};


const editItem = async () => {
  if (!place.value) return;

  ActivityLogService.log("explore_detail_edit", {
    id: place.value.id,
    name: place.value.name
  });

  try {
    await popoverController.dismiss();
  } catch {
    // Ignore if no popover is open
  }

  router.push(`/place/${place.value.id}/edit`);
};

const claimBusiness = async () => {
  if (!place.value) return;
  try { await popoverController.dismiss(); } catch { /* no popover */ }
  ActivityLogService.log("business_claim_start", { id: place.value.id, location_id: place.value.id });
  router.push(`/place/${place.value.id}/claim`);
};

const manageBusiness = async () => {
  if (!place.value) return;
  try { await popoverController.dismiss(); } catch { /* no popover */ }
  router.push(`/business/${place.value.id}`);
};

const reportItem = async () => {
  if (!place.value) return;

  ActivityLogService.log("explore_detail_report", {
    id: place.value.id,
    name: place.value.name
  });

  try {
    await popoverController.dismiss();
  } catch {
    // Ignore if no popover is open
  }

  router.push(`/place/${place.value.id}/report`);
};

const logLine = () => {
  if (!place.value) return;
  ActivityLogService.log("explore_detail_line", {
    id: place.value.id,
    line_id: place.value.line_id
  });
};

const logWebsite = () => {
  if (!place.value) return;
  ActivityLogService.log("explore_detail_website", { id: place.value.id, website: place.value.website });
};

const logFacebook = () => {
  if (!place.value) return;
  ActivityLogService.log("explore_detail_facebook", { id: place.value.id, facebook: place.value.facebook });
};

const logTiktok = () => {
  if (!place.value) return;
  ActivityLogService.log("explore_detail_tiktok", { id: place.value.id, tiktok: place.value.tiktok });
};

const logFoodpanda = () => {
  if (!place.value) return;
  ActivityLogService.log("explore_detail_foodpanda", {
    id: place.value.id,
    foodpanda_url: place.value.foodpanda_url
  });
};

const logUberEats = () => {
  if (!place.value) return;
  ActivityLogService.log("explore_detail_ubereats", {
    id: place.value.id,
    ubereats_url: place.value.ubereats_url
  });
};

// Generate Foodpanda search URL from location data
const generateFoodpandaSearchUrl = (name: string, lat: number, lng: number) => {
  const encodedName = encodeURIComponent(name);
  return `https://www.foodpanda.com.tw/?query=${encodedName}&lat=${lat}&lng=${lng}`;
};

const isMuslimFriendly = computed(() => {
  if (!place.value?.type) return false
  return place.value.type.toLowerCase().includes('muslim-friendly')
})

const combinedDisclaimer = computed(() => {
  if (!place.value?.type) return ''
  const typeLower = place.value.type.toLowerCase()
  let actionText: string

  if (typeLower.includes('restaurant') || typeLower.includes('stall') || typeLower.includes('bakery') || typeLower.includes('kitchen')) {
    actionText = t('explore.details.doubtRestaurant')
  } else if (typeLower.includes('accomodation') || typeLower.includes('hotel')) {
    actionText = t('explore.details.doubtStay')
  } else {
    actionText = t('explore.details.doubtOther')
  }

  if (place.value?.description) {
    return t('explore.details.doubtWithDetails', { type: placeTypeLabel(place.value.type), action: actionText })
  }
  return t('explore.details.doubtPlain', { type: placeTypeLabel(place.value.type), action: actionText })
})

const scrollToDescription = () => {
  if (!place.value?.description) return
  const el = document.getElementById('place-description-section')
  if (el) {
    el.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }
}

/* ---------------- Reviews & Facility Summary ---------------- */
const reviews = ref<LocationReview[]>([])
const userHasReviewed = computed(() => {
  if (!currentUser.value?.id || !reviews.value.length) return false
  return reviews.value.some(rev => rev.user_id === currentUser.value.id)
})
const facilitySummary = ref<FacilitySummary>({})
const loadingReviews = ref(false)

const showTwoStepGate = ref(false)
const gateStep = ref(1)
const facilityReviewModalOpen = ref(false)

const isAccommodation = computed(() => {
  if (!place.value?.type) return false
  const typeLower = place.value.type.toLowerCase()
  return typeLower.includes('hotel') || typeLower.includes('accommodation') || typeLower.includes('accomodation')
})

const isReviewableType = computed(() => {
  return !!place.value
})

const getFacilityStatus = (code: string): 'yes' | 'no' | null => {
  const counts = facilitySummary.value[code]
  if (!counts) return null
  const yes = counts.yes || 0
  const no = counts.no || 0
  
  if (yes === 0 && no === 0) return null
  
  if (yes > no) {
    return 'yes'
  } else if (no > yes) {
    return 'no'
  }
  return null
}

const hasAnyConsensus = computed(() => {
  return MUSLIM_FACILITIES.some(fac => {
    if (fac.code === 'qibla_direction' && !isAccommodation.value) return false
    return getFacilityStatus(fac.code) !== null
  })
})

const combinedFacilities = computed(() => {
  if (!place.value) return []
  const p = place.value
  const list: any[] = []
  
  const isOfficial = (code: string) => {
    if (code === 'halal_certified') return p.halal_status === 'certified'
    if (code === 'prayer_room') return !!p.has_prayer_room
    if (code === 'wudu') return !!p.has_wudu
    if (code === 'alcohol_free') return !!p.is_alcohol_free
    if (code === 'bidet') return !!p.has_bidet
    if (code === 'space_to_pray') return !!p.has_space_to_pray
    if (code === 'pork_free') return !!p.is_pork_free
    if (code === 'cash_only') return !!p.is_cash_only
    if (code === 'halal_food') return !!p.has_halal_food
    if (code === 'vegan_option') return !!p.has_vegan_option
    if (code === 'muslim_owned') return !!p.is_muslim_owned
    if (code === 'muslim_staff') return !!p.is_muslim_staff
    if (code === 'free_wifi') return !!p.has_free_wifi
    if (code === 'qibla_direction') return !!p.has_qibla_direction
    return false
  }

  MUSLIM_FACILITIES.forEach(fac => {
    if (fac.code === 'qibla_direction' && !isAccommodation.value) return
    const official = isOfficial(fac.code)
    const visitorStatus = getFacilityStatus(fac.code)
    
    if (official || visitorStatus === 'yes') {
      list.push({
        ...fac,
        source: official ? 'owner' : 'visitor',
        status: 'yes'
      })
    } else if (fac.code === 'halal_certified' && (p.halal_status === 'self_reported' || p.halal_status === 'muslim_friendly')) {
      list.push({
        ...fac,
        source: 'owner',
        status: 'yes',
        customLabel: p.halal_status === 'self_reported' ? t('facilityReview.selfReported') : t('facilityReview.muslimFriendly')
      })
    }
  })

  // Sort: most relevant to Muslim visitors first (priority), then owner-reported (official) before visitor-reported, then by code
  list.sort((a, b) => {
    if (a.priority !== b.priority) {
      return a.priority - b.priority
    }
    if (a.source !== b.source) {
      return a.source === 'owner' ? -1 : 1
    }
    return a.code.localeCompare(b.code)
  })

  return list
})

const certLink = computed(() => halalCertLink(place.value?.halal_status, place.value?.halal_cert_url))

const openHalalCert = async () => {
  if (!certLink.value) return
  ActivityLogService.log('halal_certificate_view', { location_id: place.value?.id })
  await Browser.open({ url: certLink.value, toolbarColor: '#e67e22', presentationStyle: 'fullscreen' })
}

const showVerifiedToast = async () => {
  const msg = t('facilityReview.ownerVerified')
  const toast = await toastController.create({
    message: msg === 'facilityReview.ownerVerified' ? 'Verified by business owner' : msg,
    duration: 1500,
    position: 'bottom',
    color: 'success'
  })
  await toast.present()
}

const getShortLabel = (code: string): string => t(`facilityReview.short.${code}`)

const fetchReviewsAndSummary = async () => {
  if (!place.value?.id) return
  loadingReviews.value = true
  try {
    // Reviews and the facility summary are independent: fetch both at once.
    const reviewsQuery = supabase
      .from('location_reviews')
      .select(`
        id,
        user_id,
        rating,
        comment,
        facilities,
        created_at,
        updated_at,
        owner_response,
        owner_responded_at,
        user_profiles (
          display_name,
          avatar_url,
          public_profile
        )
      `)
      .eq('location_id', place.value.id)
      .order('created_at', { ascending: false })
    const summaryQuery = supabase
      .rpc('get_location_facility_summary', { p_location_id: place.value.id })

    const [{ data: revData, error: revError }, { data: sumData, error: sumError }] =
      await Promise.all([reviewsQuery, summaryQuery])

    if (!revError) {
      reviews.value = (revData || []) as any[]
    }
    if (!sumError) {
      facilitySummary.value = (sumData || {}) as FacilitySummary
    }
  } catch (err) {
    console.warn('[PlaceDetailsView] Failed to fetch reviews and facility summary', err)
  } finally {
    loadingReviews.value = false
  }
}

const goToStep2 = () => {
  gateStep.value = 2
}

const dismissGate = async () => {
  showTwoStepGate.value = false
  if (currentUser.value?.id && place.value?.id) {
    try {
      await supabase
        .from('location_visits')
        .update({ dismissed: true })
        .eq('user_id', currentUser.value.id)
        .eq('location_id', place.value.id)
    } catch (err) {
      console.warn('[PlaceDetailsView] Failed to dismiss visit in DB', err)
    }
  }
}

const openReviewFromGate = () => {
  showTwoStepGate.value = false
  openFacilityReview()
}

const openFacilityReview = () => {
  facilityReviewModalOpen.value = true
}

/* ---------------- Check-in ---------------- */
const checkedIn = ref(false)
const checkingIn = ref(false)

async function showCheckInToast(message: string, color: 'success' | 'warning' | 'danger') {
  const toast = await toastController.create({ message, duration: 2500, position: 'bottom', color })
  await toast.present()
}

async function loadCheckInState() {
  checkedIn.value = false
  if (!isLoggedIn.value || !place.value) return
  const { data } = await supabase.rpc('get_checkin_next_at', { p_location_id: place.value.id })
  checkedIn.value = !!data
}

async function checkIn() {
  if (!place.value || checkingIn.value || checkedIn.value) return
  if (!isLoggedIn.value) {
    await showCheckInToast(t('explore.details.checkInLogin') || t('ui.place.pleaseLogInToCheckIn'), 'warning')
    return
  }

  checkingIn.value = true
  try {
    // Fresh fix at tap time — the cached/watched location can be stale
    const { Geolocation } = await import('@capacitor/geolocation')
    let pos
    try {
      pos = await Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 10000 })
    } catch {
      await showCheckInToast(t('explore.details.checkInNoLocation') || t('ui.place.turnOnLocationToCheckIn'), 'warning')
      return
    }

    const { data, error } = await supabase.rpc('check_in_location', {
      p_location_id: place.value.id,
      p_lat: pos.coords.latitude,
      p_lng: pos.coords.longitude
    })
    if (error) throw error

    switch (data?.status) {
      case 'ok':
        checkedIn.value = true
        ActivityLogService.log('location_check_in', { id: place.value.id, name: place.value.name })
        await showCheckInToast(t('explore.details.checkInSuccess') || t('ui.place.checkedIn2'), 'success')
        break
      case 'already_checked_in':
        checkedIn.value = true
        await showCheckInToast(t('explore.details.checkInAlready') || t('ui.place.youAlreadyCheckedInHereRecently'), 'warning')
        break
      case 'rate_limited':
        await showCheckInToast(t('explore.details.checkInRateLimited') || t('ui.place.youCheckedInSomewhereMomentsAgo'), 'warning')
        break
      case 'too_far':
        await showCheckInToast(t('explore.details.checkInTooFar') || t('ui.place.youNeedToBeAtThis'), 'warning')
        break
      default:
        await showCheckInToast(t('explore.details.checkInFailed') || t('ui.place.couldNotCheckIn'), 'danger')
    }
  } catch (err) {
    console.error('Check-in failed:', err)
    await showCheckInToast(t('explore.details.checkInFailed') || t('ui.place.couldNotCheckIn'), 'danger')
  } finally {
    checkingIn.value = false
  }
}

const handleReviewSuccess = async () => {
  await loadPlace()
}

const confirmDeleteReview = async (reviewId: number) => {
  const alert = await alertController.create({
    header: t('common.confirm') || t('ui.place.confirm'),
    message: t('facilityReview.deleteConfirmMsg') || t('ui.place.areYouSureYouWantTo'),
    buttons: [
      {
        text: t('common.cancel') || t('ui.place.cancel'),
        role: 'cancel'
      },
      {
        text: t('common.delete') || t('ui.place.delete'),
        role: 'destructive',
        handler: async () => {
          await deleteReview(reviewId)
        }
      }
    ]
  })
  await alert.present()
}

const deleteReview = async (reviewId: number) => {
  try {
    const { error } = await supabase
      .from('location_reviews')
      .delete()
      .eq('id', reviewId)

    if (error) throw error

    if (currentUser.value?.id && place.value?.id) {
      try {
        await supabase
          .from('location_visits')
          .update({ reviewed: false })
          .eq('user_id', currentUser.value.id)
          .eq('location_id', place.value.id)
      } catch (visitErr) {
        console.warn('Failed to reset visit reviewed status', visitErr)
      }
    }

    const toast = await toastController.create({
      message: t('ui.place.reviewDeletedSuccessfully'),
      duration: 2000,
      color: 'success'
    })
    toast.present()

    await loadPlace()
  } catch (err: any) {
    console.error('Failed to delete review:', err)
    const toast = await toastController.create({
      message: t('ui.place.error', { message: err.message || t('ui.place.failedToDeleteReview') }),
      duration: 3000,
      color: 'danger'
    })
    toast.present()
  }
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

const hasFacilities = (facilities: any) => {
  return facilities && Object.keys(facilities).length > 0
}

const getReviewFacilities = (facilities: any) => {
  return MUSLIM_FACILITIES.map(fac => {
    if (fac.code === 'qibla_direction' && !isAccommodation.value) return null
    const val = facilities[fac.code]
    if (val && val !== 'unsure') {
      return { ...fac, val }
    }
    return null
  }).filter(f => f !== null)
}

const getTriStateLabel = (val: string) => {
  return t(`facilityReview.triState.${val}`)
}

const scrollToReviews = () => {
  const el = document.getElementById('visitor-reviews-section')
  if (el) {
    el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
}
</script>


<style scoped>
/* PREVIEW ONLY: partner source card. Flat card with a hairline border, per brand guidelines. */
.partner-source-card {
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 8px 0 16px;
  padding: 12px 14px;
  min-height: 60px;
  border-radius: 16px;
  border: 1px solid rgba(127, 127, 127, 0.18);
  background: var(--ion-card-background, #fff);
  color: var(--ion-text-color, #000);
  text-decoration: none;
}
.partner-source-card:active { background: rgba(230, 126, 34, 0.1); }
.partner-source-icon {
  width: 40px;
  height: 40px;
  flex-shrink: 0;
  padding: 0;
  border-radius: 10px;
  border: 1px solid rgba(127, 127, 127, 0.25);
  background: #fff;
  object-fit: contain;
}
.partner-source-text { display: flex; flex-direction: column; flex: 1; min-width: 0; }
.partner-source-text strong { font-size: 14px; font-weight: 700; }
.partner-source-text small { font-size: 12px; color: var(--ion-color-medium); }
.partner-source-chevron { color: var(--ion-color-medium); font-size: 18px; flex-shrink: 0; }

/* One column, one gap. Sections (child components included) bring no outer margin of their own. */
.place-sections { position: relative; z-index: 2; display: flex; flex-direction: column; gap: 20px; }
.place-sections > * { margin-top: 0 !important; margin-bottom: 0 !important; }
/* the heading block reads as one unit */
.place-sections > .status-action-row,
.place-sections > .rating-header-row { margin-top: -8px !important; }
.collapsible-header .section-heading, .info-card-header .section-heading { margin: 0; }
.description-card { padding: 14px 16px; }
.description-text { margin: 0; font-size: 0.92rem; line-height: 1.5; white-space: pre-line; overflow-wrap: anywhere; }

/* HERO GALLERY */
.hero-wrapper {
  position: relative;
}

/* Card photo shown under the carousel until the full-size photo has loaded */
.hero-thumb {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 350px;
  object-fit: cover;
  z-index: 0;
}
.hero-wrapper .place-swiper {
  z-index: 1;
}

.skeleton-type-chip {
  display: inline-block;
  width: 96px;
  height: 32px;
  margin: 4px 0;
  border-radius: 16px;
}
.skeleton-rating-line {
  width: 45%;
  height: 20px;
  margin: 0;
  border-radius: 4px;
}
.preview-rest {
  padding-top: 8px;
}

.hero-gradient-overlay {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 90px;
  background: linear-gradient(to bottom, rgba(0, 0, 0, 0) 0%, rgba(0, 0, 0, 0.28) 100%);
  pointer-events: none;
  z-index: 5;
}

.quick-contact {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}
.qc-btn {
  height: 40px;
  padding: 0 14px;
  gap: 6px;
  border-radius: 999px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 14px;
  font-weight: 600;
  color: var(--ion-color-carrot, #ff7a00);
  border: 1px solid var(--ion-color-carrot, #ff7a00);
  background: color-mix(in srgb, var(--ion-color-carrot, #ff7a00) 10%, transparent);
  text-decoration: none;
}
button.qc-btn { font-family: inherit; cursor: pointer; }
.qc-btn ion-icon { font-size: 20px; }
.qc-btn:active { opacity: 0.7; }

.hours-toggle { display: flex; align-items: center; justify-content: center; gap: 4px; padding: 8px; font-size: 13px; font-weight: 600; color: var(--ion-color-carrot); cursor: pointer; }

.claim-hint-card { position: relative; display: flex; gap: 12px; align-items: flex-start; padding: 14px 40px 14px 14px; margin: 0 0 16px; border: 1px dashed var(--ion-color-carrot, #ff7a00); border-radius: 16px; }
.claim-hint-icon { font-size: 26px; color: var(--ion-color-carrot, #ff7a00); flex-shrink: 0; margin-top: 2px; }
.claim-hint-text p { margin: 4px 0 8px; font-size: 13px; opacity: 0.8; }
.claim-hint-close { position: absolute; top: 6px; right: 6px; background: none; border: 0; padding: 6px; color: inherit; opacity: 0.6; cursor: pointer; font-size: 18px; }

/* GROUPED INFO CARDS */
.info-card {
  background: var(--card-bg);
  border: 1px solid var(--card-border);
  border-radius: var(--radius-lg);
  box-shadow: var(--card-shadow);
  overflow: hidden;
}

.info-card-item {
  --background: transparent;
}

.address-map-card {
  padding-bottom: 0;
}

.hours-card {
  padding: 14px 16px 4px;
}

.hours-card ion-item {
  --background: transparent;
}

.info-card-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

/* MAP STYLES */
.detail-map-container {
  width: 100%;
  height: 200px;
  overflow: hidden;
}

.detail-map {
  width: 100%;
  height: 100%;
}

/* Place Marker */
.place-marker-pin {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  filter: drop-shadow(0 3px 6px rgba(0,0,0,0.3));
  transform: translateY(-50%);
}

/* User Location Dot (same as ExploreView) */
.user-location-dot {
  width: 16px;
  height: 16px;
  background: #4285f4;
  border: 2px solid white;
  border-radius: 50%;
  box-shadow: 0 2px 6px rgba(0,0,0,0.3);
}

/* TIERED PAGE STYLES - Inherit from global variables if needed, otherwise clean up redundant local backgrounds */
.tier-gold .official-verified-tag {
  color: #ca8a04;
}
.tier-silver .official-verified-tag {
  color: #64748b;
}

.foodpanda-logo-wrapper {
  display: flex;
  align-items: center;
  height: 24px;
}

.foodpanda-logo {
  height: 24px;
  width: auto;
  object-fit: contain;
}

.order-via-row {
  display: flex;
  gap: 8px;
}

.order-via-card {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  background: var(--card-bg);
  border-radius: var(--radius-md);
  padding: 8px 8px 8px 12px;
  box-shadow: var(--card-shadow);
  border: 1px solid var(--card-border);
}

.order-via-card-logo {
  height: 20px;
  width: auto;
  object-fit: contain;
}

.ubereats-card-logo {
  /* The wordmark's "Uber" half is near-black, unreadable on a dark card
     background, so it needs its own light backing chip. */
  height: 36px;
  background: white;
  border-radius: var(--radius-sm);
  padding: 6px 12px;
}

.order-via-send-btn {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: var(--ion-color-carrot);
  color: var(--ion-color-carrot-contrast, #000);
  font-size: 16px;
  transition: transform 0.2s ease;
}

.order-via-send-btn:active {
  transform: scale(0.92);
}

.details-container {
  background: var(--ion-background-color); /* Default theme background */
  margin-top: -24px;
  position: relative;
  border-radius: var(--radius-xl) var(--radius-xl) 0 0;
  min-height: 100vh; /* Ensure background fills to bottom */
  z-index: 10;
  overflow: hidden;
}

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
  font-weight: 800;
  font-size: 1.65rem;
  letter-spacing: -0.02em;
  line-height: 1.18;
  /* A global, unscoped .product-title rule in SearchView.vue also targets this class
     and falls back to white text when --ion-text-color isn't set (i.e. outside dark
     palette) — declare color explicitly here so this scoped rule's higher specificity
     wins instead of leaking that fallback in. */
  color: var(--ion-text-color, var(--ion-color-step-900));
}

/* DESCRIPTION NOTICE BANNER */
.description-notice-banner {
  background: rgba(234, 88, 12, 0.08); /* carrot light */
  border: 1px solid rgba(234, 88, 12, 0.2);
  border-radius: 12px;
  padding: 12px;
  margin: 16px 0;
  display: flex;
  align-items: center;
  gap: 12px;
  cursor: pointer;
  transition: all 0.2s ease;
}

.description-notice-banner:active {
  transform: scale(0.98);
  background: rgba(234, 88, 12, 0.15);
}

.description-notice-banner.is-muslim-friendly {
  background: rgba(245, 158, 11, 0.1); /* warning light */
  border-color: rgba(245, 158, 11, 0.4);
}

.description-notice-banner.is-muslim-friendly .notice-icon-wrapper {
  background: #f59e0b;
  color: #fff;
}

.description-notice-banner.is-muslim-friendly .notice-title {
  color: #d97706;
}

.notice-icon-wrapper {
  width: 32px;
  height: 32px;
  border-radius: 8px;
  background: var(--ion-color-carrot);
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 20px;
  flex-shrink: 0;
}

.notice-text-content {
  flex: 1;
}

.notice-title {
  font-weight: 700;
  font-size: 13px;
  color: var(--ion-color-carrot);
  margin-bottom: 2px;
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

.notice-message {
  font-size: 12px;
  color: var(--ion-color-step-800);
  line-height: 1.4;
}

.notice-arrow {
  font-size: 20px;
  color: var(--ion-color-medium);
  opacity: 0.5;
}

.attribution-text {
  font-size: 12px;
  color: var(--ion-color-medium);
  margin: 10px 0 12px 0;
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
  color: var(--ion-color-dark);
}

.similar-type-chip {
  margin: 0;
  height: 18px;
  min-height: 0;
  max-width: 100%;
  padding: 0 8px;
  font-size: 0.65rem;
  font-weight: 700;
  line-height: 18px;
  border-radius: 6px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  display: inline-block;
}

.product-name-gold   { color: #ca8a04 !important; }
.product-name-silver { color: #475569 !important; }
.product-name-bronze { color: #b45309 !important; }

.open-status-badge {
  display: inline-block;
  padding: 4px 10px;
  border-radius: var(--radius-pill);
  font-weight: 700;
  font-size: 0.72rem;
}

/* not green/red: those are kept for the halal verdicts */
.open-status-badge.open {
  background: var(--ion-color-carrot);
  color: var(--ion-color-carrot-contrast, #000);
  border: 1px solid transparent;
}

.open-status-badge.closed {
  background: transparent;
  color: var(--ion-color-medium);
  border: 1px solid var(--ion-color-medium);
}

.today-highlight {
  background: rgba(234, 88, 12, 0.08);
  border-left: 3px solid var(--ion-color-carrot);
}

.today-highlight ion-label {
  font-weight: 600;
  color: var(--ion-color-carrot);
}

/* PREMIUM BADGES */
.premium-badge-wrapper {
  flex-shrink: 0;
}

.premium-badge-pill {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 5px 11px;
  border-radius: 999px;
  font-weight: 800;
  font-size: 11px;
  text-transform: uppercase;
  letter-spacing: 0.03em;
  box-shadow: var(--card-shadow);
}

.premium-badge-pill.gold {
  background: linear-gradient(135deg, #facc15 0%, #ca8a04 100%);
  color: #422006;
}

.premium-badge-pill.silver {
  background: linear-gradient(135deg, #cbd5e1 0%, #64748b 100%);
  color: #0f172a;
}

.premium-badge-pill.bronze {
  background: linear-gradient(135deg, #d97706 0%, #78350f 100%);
  color: #fff;
}

.status-action-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.status-action-row ion-chip.capitalize {
  --background: rgba(var(--ion-color-carrot-rgb), 0.12);
  --color: var(--ion-color-carrot-shade);
  font-weight: 700;
  font-size: 0.72rem;
  letter-spacing: 0.02em;
  height: 26px;
  border-radius: var(--radius-pill);
  box-shadow: none;
  margin: 0;
}

.official-verified-tag {
  display: flex;
  align-items: center;
  gap: 4px;
  color: var(--ion-color-medium);
  font-weight: 700;
  font-size: 10px;
  letter-spacing: 0.5px;
}

.claim-review-banner {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  margin-top: 14px;
  padding: 14px 16px;
  border-radius: var(--radius-lg);
  background: rgba(var(--ion-color-carrot-rgb), 0.08);
  border: 1px solid rgba(var(--ion-color-carrot-rgb), 0.3);
}

.claim-review-banner ion-icon {
  font-size: 22px;
  color: var(--ion-color-carrot);
  flex-shrink: 0;
  margin-top: 1px;
}

.owned-by-line {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 10px 0 0;
  font-size: 0.9rem;
  font-weight: 700;
  color: var(--ion-color-dark);
}

.owned-by-line ion-icon {
  font-size: 16px;
  color: var(--ion-color-medium);
}

.claim-review-text strong {
  display: block;
  font-size: 0.95rem;
  font-weight: 800;
  color: var(--ion-color-dark);
  margin-bottom: 2px;
}

.claim-review-text p {
  margin: 0;
  font-size: 0.82rem;
  color: var(--ion-color-medium);
  line-height: 1.35;
}

.description-card .hashtag-row { margin-top: 10px; }
.hashtag-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 0;
}

.location-hashtag {
  font-size: 13px;
  font-weight: 600;
  color: var(--ion-color-carrot);
  opacity: 0.8;
  transition: opacity 0.2s ease;
  cursor: pointer;
}

.location-hashtag:hover {
  opacity: 1;
  text-decoration: underline;
}

.tier-gold .official-verified-tag {
  color: #ca8a04;
}

.image-modal-close-btn {
  position: absolute;
  top: calc(env(safe-area-inset-top, 0px) + 16px);
  right: 16px;
  z-index: 9999;
}

.place-swiper {
  margin: 0 !important;
  padding: 0 !important;
  width: 100%;
  height: 350px;
  overflow: hidden;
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

.fullscreen-swiper img {
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
}

iframe {
  border-radius: 4px;
}

.text-gray-500 {
  color: var(--ion-color-step-400, #718096) !important;
}

ion-item ion-label p:not(.text-gray-500) {
  color: var(--ion-text-color, #2d3748) !important;
}

.ion-palette-dark .text-gray-500 {
  color: #cbd5e0 !important; /* Whiter light-grey for label headers */
}

.ion-palette-dark ion-item ion-label p:not(.text-gray-500) {
  color: #ffffff !important; /* Pure white for content text */
}

/* ⚠️ Combined Muslim-friendly Disclaimer Card styling */
.muslim-friendly-disclaimer-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  background: rgba(var(--ion-color-warning-rgb, 255, 196, 9), 0.12);
  border: 1px solid var(--ion-color-warning, #ffc409);
  padding: 12px 16px;
  border-radius: var(--radius-lg);
  margin: 16px 0;
  transition: all 0.2s ease;
}

.muslim-friendly-disclaimer-card.clickable {
  cursor: pointer;
}

.muslim-friendly-disclaimer-card.clickable:active {
  transform: scale(0.98);
  background: rgba(var(--ion-color-warning-rgb, 255, 196, 9), 0.18);
}

.disclaimer-content {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  flex: 1;
}

.disclaimer-icon {
  font-size: 24px;
  color: var(--ion-color-warning, #ffc409);
  flex-shrink: 0;
  margin-top: 1px;
}

.disclaimer-text {
  font-size: 0.85rem;
  line-height: 1.45;
  color: var(--ion-text-color);
}

.disclaimer-arrow {
  font-size: 20px;
  color: var(--ion-color-warning, #ffc409);
  flex-shrink: 0;
}

.location-hashtag-more {
  font-size: 13px;
  font-weight: 700;
  color: var(--ion-color-medium);
  cursor: pointer;
  text-decoration: underline;
  user-select: none;
}

/* Ratings & Reviews Styles */
.rating-header-row {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 0.95rem;
  font-weight: 500;
  cursor: pointer;
}
.rating-stars {
  color: #ffc409;
}
.rating-value {
  color: var(--ion-text-color);
  font-weight: 700;
}
.rating-count {
  color: var(--ion-color-medium);
}
.no-ratings {
  color: var(--ion-color-medium);
  font-style: italic;
}
.rating-stars-badge {
  display: flex;
  align-items: center;
  gap: 3px;
  background: rgba(255, 196, 9, 0.15);
  color: #ffc409;
  font-weight: 700;
  padding: 4px 8px;
  border-radius: 8px;
  font-size: 0.85rem;
}
.section-subtitle {
  font-size: 0.9rem;
  font-weight: 600;
  color: var(--ion-color-medium);
  text-transform: uppercase;
  margin-bottom: 8px;
  letter-spacing: 0.3px;
}
.facilities-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.consensus-squares {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.consensus-square {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border-radius: var(--radius-md);
  box-sizing: border-box;
  transition: transform 0.2s ease;
  min-height: 42px;
  position: relative;
}
.consensus-square:active {
  transform: scale(0.95);
}
.consensus-square.yes {
  background: rgba(var(--ion-color-success-rgb, 16, 185, 129), 0.12);
  color: var(--ion-color-success, #10b981);
  border: 1px solid rgba(var(--ion-color-success-rgb, 16, 185, 129), 0.25);
}
.consensus-square.no {
  background: rgba(var(--ion-color-danger-rgb, 239, 68, 68), 0.12);
  color: var(--ion-color-danger, #ef4444);
  border: 1px solid rgba(var(--ion-color-danger-rgb, 239, 68, 68), 0.25);
}
.square-icon {
  font-size: 1.25rem;
  margin: 0;
  display: flex;
  align-items: center;
}
.square-label {
  font-size: 0.7rem;
  font-weight: 800;
  letter-spacing: 0.3px;
  text-transform: uppercase;
  white-space: nowrap;
}

.consensus-square.more-square {
  background: rgba(var(--ion-text-color-rgb), 0.06);
  color: var(--ion-color-medium);
  border: 1px dashed rgba(var(--ion-text-color-rgb), 0.2);
  cursor: pointer;
}

.no-consensus-text {
  font-size: 0.85rem;
  color: var(--ion-color-medium);
  font-style: italic;
  margin: 8px 0 12px;
}
.rate-btn {
  margin: 0;
  --border-radius: var(--radius-pill);
}
.action-btn-row {
  display: flex;
  gap: 10px;
  margin-top: 10px;
}
.action-btn-row .rate-btn {
  flex: 1 1 0;
}
.review-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin-top: 12px;
}
.review-card {
  background: var(--card-bg);
  border-radius: var(--radius-md);
  padding: 12px;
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
  flex-grow: 1;
}
.reviewer-name {
  font-size: 0.9rem;
  font-weight: 600;
}
.review-date {
  font-size: 0.75rem;
  color: var(--ion-color-medium);
}
.review-actions-row {
  display: flex;
  justify-content: flex-end;
  gap: 12px;
  margin-top: 8px;
  border-top: 1px dashed rgba(var(--ion-text-color-rgb), 0.06);
  padding-top: 4px;
}
.review-actions-row .action-btn {
  font-size: 0.75rem;
  font-weight: 700;
  margin: 0;
  --padding-start: 4px;
  --padding-end: 4px;
}
.review-facilities-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-bottom: 8px;
}
.review-fac-chip {
  font-size: 0.75rem;
  font-weight: 600;
  padding: 2px 6px;
  border-radius: 6px;
  border: 1px solid;
}
.review-fac-chip.yes {
  background: rgba(var(--ion-color-success-rgb), 0.1);
  color: var(--ion-color-success);
  border-color: rgba(var(--ion-color-success-rgb), 0.2);
}
.review-fac-chip.no {
  background: rgba(var(--ion-color-danger-rgb), 0.1);
  color: var(--ion-color-danger);
  border-color: rgba(var(--ion-color-danger-rgb), 0.2);
}
.review-comment {
  margin: 0;
  font-size: 0.9rem;
  color: var(--ion-text-color);
  line-height: 1.4;
}
.owner-reply-block {
  margin-top: 10px;
  padding: 10px;
  background: rgba(var(--ion-color-carrot-rgb, 255, 152, 0), 0.05);
  border-left: 3px solid var(--ion-color-carrot, #ff9800);
  border-radius: 4px;
}
.owner-reply-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 4px;
}
.owner-reply-badge {
  font-size: 0.75rem;
  font-weight: 700;
  color: var(--ion-color-carrot, #ff9800);
  text-transform: uppercase;
}
.owner-reply-date {
  font-size: 0.7rem;
  color: var(--ion-color-medium);
}
.owner-reply-text {
  margin: 0;
  font-size: 0.85rem;
  line-height: 1.35;
  color: var(--ion-text-color);
}
.two-step-gate-modal {
  --border-radius: 16px 16px 0 0;
  --overflow: hidden;
}

.place-banner {
  width: 100%;
  height: 180px;
  position: relative;
  overflow: hidden;
}

.place-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.place-placeholder-banner {
  width: 100%;
  height: 100%;
  background: linear-gradient(135deg, var(--ion-color-carrot, #ff9800), var(--ion-color-primary, #3880ff));
  display: flex;
  justify-content: center;
  align-items: center;
}

.placeholder-icon {
  font-size: 3rem;
  filter: drop-shadow(0 2px 4px rgba(0,0,0,0.2));
}

.category-badge-wrapper {
  position: absolute;
  bottom: 12px;
  left: 12px;
}

.category-badge {
  background: rgba(0, 0, 0, 0.6);
  color: #fff;
  padding: 4px 10px;
  border-radius: 20px;
  font-size: 0.75rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  backdrop-filter: blur(4px);
  border: 1px solid rgba(255, 255, 255, 0.15);
}

.content-wrapper {
  display: flex;
  flex-direction: column;
  align-items: center;
}

.place-title {
  font-size: 1.35rem;
  font-weight: 800;
  margin-top: 8px;
  margin-bottom: 6px;
  color: var(--ion-text-color);
}

.place-address {
  font-size: 0.85rem;
  color: var(--ion-color-medium);
  margin: 0;
  display: flex;
  align-items: center;
  gap: 4px;
  max-width: 90%;
  text-align: center;
}

.address-icon {
  font-size: 0.95rem;
  color: var(--ion-color-carrot);
  flex-shrink: 0;
}

.gate-divider {
  width: 40px;
  height: 3px;
  background: rgba(var(--ion-text-color-rgb), 0.1);
  border-radius: 2px;
  margin: 16px 0;
}

.gate-heading {
  font-size: 1.15rem;
  font-weight: 700;
  margin: 0 0 8px 0;
  color: var(--ion-color-carrot);
}

.gate-desc {
  font-size: 0.88rem;
  line-height: 1.45;
  color: var(--ion-color-medium);
  margin: 0 0 20px 0;
}

.gate-buttons {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.action-btn {
  margin: 0;
  --border-radius: 12px;
  --box-shadow: none;
  font-weight: 700;
  height: 46px;
}

.cancel-btn {
  margin: 0;
  --border-radius: 12px;
  font-weight: 700;
  font-size: 0.88rem;
}

.disabled-click {
  cursor: default !important;
}

/* Combined facilities styles */
.consensus-square.owner-source {
  cursor: pointer;
}
.view-cert-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-left: 4px;
  padding: 4px 10px;
  border: 0;
  border-radius: 999px;
  background: var(--ion-color-carrot);
  color: var(--ion-color-carrot-contrast, #fff);
  font: inherit;
  font-size: 0.7rem;
  font-weight: 700;
  cursor: pointer;
}
.owner-verified-icon {
  font-size: 0.95rem;
  color: var(--ion-color-success, #10b981);
  margin-left: 2px;
  flex-shrink: 0;
}

/* Promotions & Offers Styles */
.promo-card {
  background: linear-gradient(135deg, rgba(var(--ion-color-carrot-rgb, 242, 110, 36), 0.08) 0%, rgba(var(--ion-color-carrot-rgb, 242, 110, 36), 0.03) 100%);
  border: 1px dashed var(--ion-color-carrot);
  border-radius: var(--radius-lg);
  padding: 16px;
  margin-bottom: 12px;
  position: relative;
  overflow: hidden;
}
.promo-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  background: var(--ion-color-carrot);
  color: var(--ion-color-carrot-contrast, #000);
  padding: 3px 8px;
  border-radius: 6px;
  font-size: 0.65rem;
  font-weight: 800;
  letter-spacing: 0.5px;
  margin-bottom: 8px;
  text-transform: uppercase;
}
.promo-title {
  font-size: 1rem;
  font-weight: 700;
  margin: 0 0 6px 0;
  color: var(--ion-text-color);
}
.promo-body {
  font-size: 0.88rem;
  margin: 0;
  color: var(--ion-color-medium);
  line-height: 1.4;
}

/* Menu Section Styles */
.menu-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.menu-item-row {
  display: flex;
  align-items: flex-start;
  gap: 16px;
  padding: 12px;
  background: var(--card-bg);
  border: 1px solid var(--card-border);
  border-radius: var(--radius-md);
  box-shadow: var(--card-shadow);
  transition: transform 0.2s ease, box-shadow 0.2s ease;
}
.menu-item-row:hover {
  transform: translateY(-2px);
  box-shadow: var(--card-shadow-hover);
}
.menu-item-photo,
.menu-item-photo-placeholder {
  width: 70px;
  height: 70px;
  border-radius: 8px;
  object-fit: cover;
  flex-shrink: 0;
}
.menu-item-photo-placeholder {
  background: rgba(var(--ion-color-carrot-rgb, 242, 110, 36), 0.1);
  color: var(--ion-color-carrot);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 1.5rem;
}
.menu-item-info {
  flex: 1;
  min-width: 0;
}
.menu-item-header {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 8px;
  margin-bottom: 4px;
}
.menu-item-name {
  font-size: 0.95rem;
  font-weight: 700;
  color: var(--ion-text-color);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.menu-item-price {
  font-size: 0.95rem;
  font-weight: 700;
  color: var(--ion-color-carrot);
}
.menu-item-description {
  font-size: 0.8rem;
  color: var(--ion-color-medium);
  margin: 0;
  line-height: 1.35;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

/* Modal and Actions Styles */
.biz-actions-row {
  display: flex;
  gap: 12px;
  margin-top: 16px;
  margin-bottom: 16px;
}
.action-sheet-btn {
  flex: 1;
  --border-radius: var(--radius-pill);
  font-weight: 700;
  height: 44px;
}
.bottom-sheet-modal {
  --border-radius: 16px;
}
.promos-modal-list, .menu-modal-list {
  padding-bottom: 30px;
}
.collapsible-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 4px 0;
  cursor: pointer;
}
.collapsible-chevron {
  font-size: 1.4rem;
  color: var(--ion-color-carrot);
}
.collapsible-content {
  margin-top: 8px;
  animation: slideDown 0.25s ease-out;
}

.collapsible-content.info-card {
  padding: 2px 12px 6px;
}

.collapsible-content.info-card ion-item {
  --background: transparent;
}
@keyframes slideDown {
  from { opacity: 0; transform: translateY(-5px); }
  to { opacity: 1; transform: translateY(0); }
}
.skeleton-container {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.skeleton-hero {
  width: 100%;
  height: 200px;
  border-radius: 12px;
  margin-bottom: 8px;
}
.skeleton-title-line {
  width: 65%;
  height: 24px;
  border-radius: 4px;
}
.skeleton-subtitle-line {
  width: 40%;
  height: 16px;
  border-radius: 4px;
  margin-bottom: 12px;
}
.skeleton-actions-row {
  display: flex;
  gap: 10px;
  margin-bottom: 12px;
}
.skeleton-action-btn {
  flex: 1;
  height: 38px;
  border-radius: 8px;
}
.skeleton-desc-block {
  margin-bottom: 12px;
}
.skeleton-map {
  width: 100%;
  height: 150px;
  border-radius: 12px;
  margin-bottom: 16px;
}
.skeleton-facilities-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.skeleton-facility-card {
  width: 110px;
  height: 38px;
  border-radius: 8px;
}
</style>
