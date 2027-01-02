<template>
  <ion-page :class="searchMode === 'discover' ? ['discover-page', { 'discover-flush': isAdFree }] : 'browse-page'">
    <ion-header :class="{ 'house-ad-top': houseAdAtTop }">
      <!-- Native (mobile) banner ad — LevelPlay renders with isOverlap:true,
           so it draws on top of the WebView rather than pushing it down.
           This reserved space keeps the ad from covering the header, same
           pattern as Trip/Store. When there's no real ad (web, or the
           banner failed to fill / LevelPlay is disabled) a house-ad banner
           takes the slot, like Explore — minus the 'product' kind, since
           this IS the product list. The feed also gets recurring native
           cards (see HouseAdNativeCard below). -->
      <div v-if="isNative && !isAdFree" id="ad-space-search" :style="adSpaceStyle(houseAdAtTop)"></div>
      <ad-remove-line space-id="ad-space-search" />
      <HouseAdCard v-if="!isAdFree && (!isNative || failedAdSpaceId === 'ad-space-search')" variant="banner" exclude-kind="product" />

      <app-header
          :title="
  activeStores.length === 1
    ? `${$t('search.title')} : ${activeStores[0].name}`
    : activeStores.length > 1
      ? `${$t('search.title')} (${activeStores.length})`
      : $t('search.title')
"
          :icon="gridOutline"
          :showProfile="true"
      />

      <!-- Filter Section (Desktop: Toolbar expansion) -->
      <transition name="collapse">
        <ion-toolbar v-show="showFilters && !isSmallScreen" class="filter-toolbar">
          <div class="filter-section">
            <FilterContent
                :loadingStores="loadingStores"
                :stores="stores"
                v-model:activeStores="activeStores"
                :loadingCategories="loadingCategories"
                :categories="categories"
                :activeCategories="activeCategories"
                @toggleCategory="toggleCategory"
                :statuses="statuses"
                :activeStatuses="activeStatuses"
                @toggleStatus="toggleStatus"
                :hasActiveFilters="hasActiveFilters"
                @clearAllFilters="clearAllFilters"
                :categoryIcons="categoryIcons"
                :sortBy="sortBy"
                @update:sortBy="sortBy = $event"
                :canShowForYouSort="canShowForYouSort"
                :isDonor="isDonor"
            />
          </div>
        </ion-toolbar>
      </transition>

      <!-- Mobile Filters (Modal Bottom Sheet) -->
      <ion-modal
          :is-open="isFilterModalOpen"
          @didDismiss="isFilterModalOpen = false"
          :initial-breakpoint="0.5"
          :breakpoints="[0, 0.5, 0.8]"
          handle-behavior="cycle"
          class="filter-modal"
      >
        <ion-header class="ion-no-border">
          <ion-toolbar>
            <ion-title>{{ $t('common.filter') || $t('ui.search.filter') }}</ion-title>
            <ion-buttons slot="end">
              <ion-button v-if="hasActiveFilters" @click="clearAllFilters" color="carrot" class="modal-reset-btn">
                {{ $t('common.reset') || $t('ui.search.reset') }}
              </ion-button>
              <ion-button @click="isFilterModalOpen = false">
                <ion-icon :icon="closeOutline" />
              </ion-button>
            </ion-buttons>
          </ion-toolbar>
        </ion-header>
        <ion-content class="ion-padding filter-modal-content">
          <FilterContent
              :loadingStores="loadingStores"
              :stores="stores"
              v-model:activeStores="activeStores"
              :loadingCategories="loadingCategories"
              :categories="categories"
              :activeCategories="activeCategories"
              @toggleCategory="toggleCategory"
              :statuses="statuses"
              :activeStatuses="activeStatuses"
              @toggleStatus="toggleStatus"
              :hasActiveFilters="hasActiveFilters"
              @clearAllFilters="clearAllFilters"
              :categoryIcons="categoryIcons"
              :sortBy="sortBy"
              @update:sortBy="sortBy = $event"
              :canShowForYouSort="canShowForYouSort"
              :isDonor="isDonor"
          />
        </ion-content>
      </ion-modal>

    </ion-header>
    <ion-content ref="contentRef">
      <!-- Discover scrolls inside itself, so without this a swipe back to the previous card would reload the feed -->
      <ion-refresher style="margin-top: 78px;" slot="fixed" :disabled="searchMode === 'discover' && !discoverAtTop" @ionRefresh="refreshList">
        <ion-refresher-content
            :pulling-icon="chevronDownCircleOutline"
            :pullingText="$t('search.pullToRefresh')"
            refreshingSpinner="circles"
        >
        </ion-refresher-content>
      </ion-refresher>

      <!-- Search bar + grid/filter buttons float over the content instead of
           sitting in their own ion-toolbar — transparent surroundings, each
           pill keeps its own background, so the product grid is visible
           (and later scrolls) behind them rather than a solid bar. -->
      <div class="header-main-actions" slot="fixed">
        <ion-button
            v-if="!searchExpanded"
            fill="clear"
            @click="expandSearch"
            class="classic-action-btn search-toggle-btn"
            data-tour="search-bar"
        >
          <ion-icon :icon="searchOutline" />
        </ion-button>

        <div v-else class="searchbar-wrap inline-searchbar" data-tour="search-bar">
          <ion-searchbar
              ref="searchbarEl"
              :placeholder="$t('search.placeholder')"
              :debounce="1000"
              @ionInput="handleSearchInput($event)"
              @ionBlur="handleSearchBlur"
              :value="searchQuery"
              class="compact-searchbar searchbar-expanded"
              :animated="true"
          ></ion-searchbar>
          <!-- Invisible hit-target over the searchbar's own leading icon so
               tapping it again collapses the search, same spot the user
               tapped to open it. -->
          <button
              class="searchbar-icon-hit"
              type="button"
              :aria-label="$t('common.close') || $t('ui.search.close')"
              @click="collapseSearch"
          ></button>
        </div>

        <!-- Discover | Browse switch, between the search button and the filter button. Discover (the social-style
             feed) is the default; typing a query or picking a filter flips to Browse, the classic results grid. -->
        <div v-if="!searchExpanded" class="search-mode-switch" role="tablist" :aria-label="$t('discover.mode.label')">
          <span class="mode-pill" :class="{ right: searchMode === 'browse' }" aria-hidden="true"></span>
          <button role="tab" type="button" :aria-selected="searchMode === 'discover'" :class="{ active: searchMode === 'discover' }" @click="setSearchMode('discover', 'tap')">
            {{ $t('discover.mode.discover') }}
          </button>
          <button role="tab" type="button" :aria-selected="searchMode === 'browse'" :class="{ active: searchMode === 'browse' }" @click="setSearchMode('browse', 'tap')">
            {{ searchMode === 'browse' && hasActiveFilters ? $t('discover.mode.browseCount', { count: totalProductsCount }) : $t('discover.mode.browse') }}
          </button>
        </div>

        <div class="right-actions-group">
          <!-- 📱 Grid/List Toggle (Browse only) -->
          <ion-button
              v-if="searchMode === 'browse'"
              fill="clear"
              @click="toggleViewMode"
              class="classic-action-btn swap-pop"
          >
            <ion-icon :icon="viewMode === 'grid' ? listOutline : gridOutline" />
          </ion-button>

          <!-- Discover: Add product sits where Browse has the grid/list toggle -->
          <ion-button
              v-if="searchMode === 'discover' && isAuthenticated"
              fill="clear"
              ref="topAddEl"
              class="classic-action-btn add-top-btn"
              :aria-label="$t('common.add') || $t('ui.search.add')"
              @click="goToAddProduct"
          >
            <ion-icon :icon="addOutline" />
          </ion-button>

          <!-- 🎚️ Filter Toggle (sort now lives inside here too), same place in Discover and Browse -->
          <ion-button fill="clear" @click="toggleFilters" class="classic-action-btn" data-tour="search-filters">
            <ion-icon :icon="optionsOutline" />
            <div v-if="activeFiltersCount > 0" class="badge-dot">
              <span class="badge-count">{{ activeFiltersCount }}</span>
            </div>
          </ion-button>
        </div>
      </div>

      <div class="mode-stage" :class="{ 'discover-shell': searchMode === 'discover' }">
        <Transition name="mode-left">
        <div v-if="searchMode === 'discover'" class="discover-wrap">
          <discover-feed ref="discoverFeedRef" immersive :ad-free="isAdFree" :stores="stores" :filters="discoverFilters" @store="filterToStore" @status="filterToStatus" @at-top="discoverAtTop = $event" />
        </div>
        </Transition>

        <Transition name="mode-right">
        <div v-show="searchMode === 'browse'" class="ion-padding search-results-wrap">

          <!-- Skeleton loader -->
          <template v-if="loadingProducts && results.length === 0 && !showForYouGate">
            <div :class="['product-grid', viewMode + '-mode']">
              <template v-if="viewMode === 'list'">
                <ion-card v-for="n in 12" :key="'skeleton-' + n" class="product-card" style="margin: 0;">
                  <div style="display: flex; align-items: center; padding: 12px;">
                    <!-- Skeleton Image -->
                    <ion-skeleton-text
                        animated
                        style="width: 115px; height: 110px; border-radius: 10px; flex-shrink: 0;"
                    ></ion-skeleton-text>
    
                    <!-- Skeleton Text & Chip -->
                    <div
                        style="flex: 1; margin-left: 12px; display: flex; flex-direction: column; justify-content: space-between;">
                      <div>
                        <ion-skeleton-text
                            animated
                            style="width: 70%; height: 20px; margin-bottom: 8px;"
                        ></ion-skeleton-text>
                        <ion-skeleton-text
                            animated
                            style="width: 50%; height: 14px;"
                        ></ion-skeleton-text>
                      </div>
    
                      <!-- Skeleton Chip -->
                      <ion-skeleton-text
                          animated
                          style="width: 80px; height: 24px; border-radius: 100px; margin-top: 12px;"
                      ></ion-skeleton-text>
                    </div>
                  </div>
                </ion-card>
              </template>
              <template v-else>
                <div v-for="n in 12" :key="'skeleton-grid-' + n" class="grid-product-card">
                  <ion-skeleton-text animated style="width: 100%; height: 100%; margin: 0;"></ion-skeleton-text>
                </div>
              </template>
            </div>
          </template>

          <!-- 🔒 For You (Non-Pro Gate MUST COME FIRST) -->
          <template v-else-if="showForYouGate">
            <ion-card class="for-you-info">
              <ion-card-content>
                <div class="for-you-row">
                  <Sparkles :size="24" class="for-you-icon" />
                  <div>
                    <strong>{{ $t('search.forYou.title') }}</strong>
                    <p>
                      {{ $t('search.forYou.gateDesc') }}
                    </p>
                  </div>
                </div>

                <ion-button
                    color="carrot"
                    size="small"
                    expand="block"
                    @click="onForYouUpgradeClick"
                >
                  {{ $t('search.forYou.upgrade') }}
                </ion-button>
              </ion-card-content>
            </ion-card>
          </template>


          <!-- 🧾 Empty state (ONLY for normal modes) -->
          <template v-else-if="!loadingProducts && !isNavigatingToItem && results.length === 0">
            <ion-card>
              <ion-card-content>
                <p class="search-empty"><ion-icon :icon="searchOutline" aria-hidden="true" />{{ $t('search.noProductFound') }}</p>
              </ion-card-content>
            </ion-card>
          </template>

          <!-- Actual product results -->
          <template v-else>
            <!-- ✨ For You Explanation -->
            <ion-card
                v-if="showForYouInfo && !hideForYouInfo"
                class="for-you-info"
            >
              <ion-card-content>
                <div class="for-you-row">
                  <Sparkles :size="24" class="for-you-icon" />
                  <div>
                    <strong>{{ $t('search.forYou.title') }}</strong>
                    <p>
                      {{ $t('search.forYou.infoDesc') }}
                    </p>

                    <p
                        v-if="forYouReason"
                        style="margin-top:6px; font-size:12px; color:var(--ion-color-medium);"
                    >
                      {{ $t('search.forYou.reasonMsg', { reason: forYouReason }) }}
                    </p>

                    <p
                        v-else
                        style="margin-top:6px; font-size:12px; color:var(--ion-color-medium);"
                    >
                      {{ $t('search.forYou.learningMsg') }}
                    </p>
                  </div>
                </div>

                <ion-button fill="clear" size="small" @click="dismissForYouInfo">
                  {{ $t('search.gotIt') }}
                </ion-button>
              </ion-card-content>
            </ion-card>

            <!-- 🏆 FEATURED GOLD PARTNERS (Horizontal Scroll) -->
            <div v-if="goldProducts.length > 0 && !searchQuery" class="featured-partners-container" v-reveal>
            
              <div class="horizontal-scroller no-scrollbar" ref="goldScroller">
                <div 
                  v-for="product in goldProducts" 
                  :key="'featured-' + product.barcode"
                  class="featured-gold-wrapper"
                  @click="openDetails(product)"
                >
                  <!-- LIST MODE BANNER -->
                  <div v-if="viewMode === 'list'" class="modern-product-card search-card status-halal tier-card-gold featured-inner-card">
                    <div class="card-inner">
                      <!-- Left: Image -->
                      <div class="card-image-section">
                        <img
                          loading="lazy"
                          decoding="async"
                          :src="getOptimizedImageUrl(product.photo_front_url, 290, 320, 'cover')"
                          @error="onProductImageError"
                        />
                        <div class="status-strip" :class="product.status.toLowerCase().replace(' ', '-')"></div>
                      </div>

                      <!-- Right: Info -->
                      <div class="card-info-section">
                        <div class="info-top">
                          <div class="tier-header">
                            <div class="tier-badge gold">
                              <Sparkles :size="14" />
                              <span>GOLD</span>
                            </div>
                          </div>
                          <h3 class="name">{{ product.name }}</h3>
                          <div class="card-verdict" :class="product.status.toLowerCase().replace(' ', '-')">
                            <component :is="getStatusIcon(product.status)" :size="14" />
                            <span>{{ $t('search.status.' + product.status) }}</span>
                          </div>
                          <div class="metas metas-indent">
                             <span v-if="product.product_categories?.name" class="meta">
                                {{ $te('search.categoriesList.' + product.product_categories.name) ? $t('search.categoriesList.' + product.product_categories.name) : product.product_categories.name }}
                             </span>
                             
                             <span class="meta">
                               <Eye :size="14" class="lucide-meta-icon" />
                               {{ product.view_count || 0 }}
                             </span>
                             
                              <span class="meta">
                               <Clock :size="14" class="lucide-meta-icon" />
                               {{ fromNowToTaipei(product.created_at) }}
                             </span>
                           </div>
                        </div>
                        <div class="info-bottom">
                          <div class="premium-verified-tag">
                            <ShieldCheck :size="14" />
                            <span class="verified-label">{{ $t('search.officialPartner') }}</span>
                          </div>
                        </div>
                      </div>
                    </div>
                    <!-- Premium Flare for Gold -->
                    <div class="premium-flare"></div>
                  </div>

                  <!-- GRID MODE 2-COLUMN CAROUSEL CARD -->
                  <div v-else :class="['grid-product-card grid-col-span-2 featured-grid-card', getStatusClass(product.status)]">
                    <div class="featured-grid-inner">
                      <!-- Left: Image Section -->
                      <div class="featured-image-section">
                        <!-- Blurred background -->
                        <img
                            loading="lazy"
                            decoding="async"
                            :src="getOptimizedImageUrl(product.photo_front_url, 100, 100, 'cover', 40)"
                            @error="onProductImageError"
                            :alt="product.name"
                            class="featured-bg-blur"
                        />
                        <!-- Product photo -->
                        <img
                            loading="lazy"
                            decoding="async"
                            :src="getOptimizedImageUrl(product.photo_front_url, 500, 500, 'cover', 65)"
                            @error="onProductImageError"
                            :alt="product.name"
                            class="featured-fg-image"
                        />
                        <!-- Mobile-only status/tier badges -->
                        <div class="grid-tier-badge gold mobile-only">
                          <Sparkles :size="14" />
                          <span>GOLD</span>
                        </div>
                        <div :class="['grid-status-label mobile-only', product.status.toLowerCase().replace(' ', '-')]">
                          <component :is="getStatusIcon(product.status)" :size="14" />
                          <span>{{ $t('search.status.' + product.status) }}</span>
                        </div>
                      </div>

                      <!-- Right: Details Section (Desktop/Tablet only) -->
                      <div class="featured-details-section">
                        <div class="details-header">
                          <div class="grid-tier-badge gold">
                            <Sparkles :size="14" />
                            <span>GOLD</span>
                          </div>
                          <div :class="['status-badge-pill', product.status.toLowerCase().replace(' ', '-')]">
                            <component :is="getStatusIcon(product.status)" :size="12" />
                            <span>{{ $t('search.status.' + product.status) }}</span>
                          </div>
                        </div>

                        <h3 class="product-title">{{ product.name }}</h3>

                        <div class="product-category" v-if="product.product_categories?.name">
                          {{ $te('search.categoriesList.' + product.product_categories.name) ? $t('search.categoriesList.' + product.product_categories.name) : product.product_categories.name }}
                        </div>

                        <div class="product-meta">
                          <span class="meta-item">
                            <Eye :size="14" /> {{ product.view_count || 0 }} {{ $t('ui.search.views') }}
                          </span>
                          <span class="meta-item">
                            <Clock :size="14" /> {{ fromNowToTaipei(product.created_at) }}
                          </span>
                        </div>

                        <div class="details-footer">
                          <div class="official-partner-label">
                            <ShieldCheck :size="14" />
                            <span class="verified-label">{{ $t('search.officialPartner') }}</span>
                          </div>
                          <span class="action-link-btn">
                            {{ $t('common.details') }} →
                          </span>
                        </div>
                      </div>
                    </div>
                    <div class="premium-flare"></div>
                  </div>
                </div>
              </div>
            </div>

            <div :class="['product-grid', viewMode + '-mode']">
              <!-- Hidden Honeypot Cards for Crawlers -->
              <div v-if="viewMode === 'list'" class="modern-product-card honeypot-card" @click="triggerHoneypot">
                <a href="/product/honeypot-trap" class="honeypot-link" @click.prevent="triggerHoneypot">
                  <h3 class="name">{{ $t('ui.search.specialVerifiedCatalogProduct') }}</h3>
                </a>
              </div>
              <div v-else class="grid-product-card honeypot-card" @click="triggerHoneypot">
                <a href="/product/honeypot-trap" class="honeypot-link" @click.prevent="triggerHoneypot">
                  {{ $t('ui.search.specialVerifiedCatalogProduct') }}
                </a>
              </div>

              <template v-for="(product, productIndex) in displayedProducts" :key="product.barcode">
                <!-- LIST MODE -->
                <div
                    v-if="viewMode === 'list'"
                    v-reveal
                    :class="[
                      'modern-product-card search-card', 
                      getStatusClass(product.status),
                      product.partner_tier ? 'tier-card-' + product.partner_tier.toLowerCase() : ''
                    ]"
                    @click="openDetails(product)"
                >
                  <div class="card-inner">
                    <!-- Left: Full Height Image -->
                    <div class="card-image-section">
                      <img
                          loading="lazy"
                          decoding="async"
                          :src="getOptimizedImageUrl(product.photo_front_url, 290, 320, 'cover')"
                          @error="onProductImageError"
                          :alt="product.name"
                      />
                      <!-- Vertical Separator Strip -->
                      <div :class="['status-strip', product.status.toLowerCase().replace(' ', '-')]"></div>
                    </div>
    
                    <!-- Right: Information -->
                    <div class="card-info-section">
                      <!-- TOP: Tier badge + Name -->
                      <div class="info-top">
                        <!-- Tier Badge (Gold, Silver, Bronze) -->
                        <div v-if="product.partner_tier" class="tier-header">
                          <div :class="['tier-badge', product.partner_tier.toLowerCase()]">
                            <Sparkles :size="14" />
                            <span>{{ (product.partner_tier || '').toUpperCase() }}</span>
                          </div>
                        </div>
                        <h3 class="name">{{ product.name }}</h3>
                        <div class="card-verdict" :class="product.status.toLowerCase().replace(' ', '-')">
                          <component :is="getStatusIcon(product.status)" :size="14" />
                          <span>{{ $t('search.status.' + product.status) }}</span>
                        </div>
                        <div class="metas" :class="{ 'metas-indent': product.partner_tier }">
                          <span v-if="product.product_categories?.name" class="meta">
                            {{ $te('search.categoriesList.' + product.product_categories.name) ? $t('search.categoriesList.' + product.product_categories.name) : product.product_categories.name }}
                          </span>
                          
                          <span class="meta">
                            <Eye :size="14" class="lucide-meta-icon" />
                            {{ product.view_count || 0 }}
                          </span>
                          
                          <span class="meta">
                            <Clock :size="14" class="lucide-meta-icon" />
                            {{ fromNowToTaipei(product.created_at) }}
                          </span>
                        </div>
                      </div>
    
                      <!-- BOTTOM: Official partner (if any) + metas, always at the bottom -->
                      <div class="info-bottom">
                        <div v-if="product.partner_tier" class="premium-verified-tag">
                          <ShieldCheck :size="14" />
                          <span class="verified-label">{{ $t('search.officialPartner') }}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                  
                  <!-- Premium Flare for Gold/Silver -->
                  <div v-if="['gold', 'silver'].includes(String(product.partner_tier || '').toLowerCase())" class="premium-flare"></div>
                </div>

                <!-- GRID MODE -->
                <div
                    v-else
                    v-reveal
                    :class="[
                      'grid-product-card', 
                      getStatusClass(product.status),
                      product.partner_tier ? 'tier-card-' + product.partner_tier.toLowerCase() : '',
                      (product.partner_tier || '').toLowerCase() === 'gold' ? 'grid-col-span-2' : ''
                    ]"
                    @click="openDetails(product)"
                >
                  <div class="grid-card-image">
                    <img
                        loading="lazy"
                        decoding="async"
                        :src="getOptimizedImageUrl(product.photo_front_url, 400, 400, 'cover')"
                        @error="onProductImageError"
                        :alt="product.name"
                    />
                    <!-- Floating Tier Badge (Top Left) -->
                    <div v-if="product.partner_tier" :class="['grid-tier-badge', product.partner_tier.toLowerCase()]">
                      <Sparkles :size="14" />
                      <span>{{ (product.partner_tier || '').toUpperCase() }}</span>
                    </div>

                    <!-- Small Status Label -->
                    <div :class="['grid-status-label', product.status.toLowerCase().replace(' ', '-')]">
                      <component :is="getStatusIcon(product.status)" :size="14" />
                      <span>{{ $t('search.status.' + product.status) }}</span>
                    </div>
                  </div>

                  <!-- Premium Flare for Gold/Silver -->
                  <div v-if="['gold', 'silver'].includes(String(product.partner_tier || '').toLowerCase())" class="premium-flare"></div>
                </div>

                <!-- Recurring native sponsored card, woven into the feed
                     every HOUSE_AD_NATIVE_INTERVAL products instead of a
                     separate banner slot. -->
                <HouseAdNativeCard
                    v-if="!isAdFree && (productIndex + 1) % HOUSE_AD_NATIVE_INTERVAL === 0"
                    :mode="viewMode"
                    pro-turns
                    :slot="Math.floor(productIndex / HOUSE_AD_NATIVE_INTERVAL)"
                />
              </template>
            </div>
          </template>
        </div>
        </Transition>
      </div>

      <!-- When there are results but we’ve loaded them all -->
      <ion-text v-if="searchMode === 'browse' && allLoaded && results.length > 0" class="end-of-list">
        {{ $t('search.endOfList') }}
      </ion-text>

      <!-- bind the ref so we can disable/enable it -->
      <ion-infinite-scroll
          v-if="!showForYouGate && searchMode === 'browse'"
          ref="infiniteScroll"
          @ionInfinite="loadMore"
          threshold="100px"
          :disabled="infiniteDisabled"
      >
        <ion-infinite-scroll-content
            loading-spinner="bubbles"
            :loading-text="$t('search.loadingMoreProduct')"
        />
      </ion-infinite-scroll>

      <!-- 🟠 Stacked FABs: Add Product on top, Scan Barcode just below it.
           Built as our own fixed column rather than nested <ion-fab>s, since
           ion-fab only auto-positions a single direct button per anchor. -->
      <div class="stacked-fabs" :class="{ 'on-discover': searchMode !== 'browse' }" slot="fixed">
        <ion-fab-button v-if="isAuthenticated && searchMode === 'browse'" ref="fabAddEl" color="carrot" @click="goToAddProduct">
          <ion-icon :icon="addOutline"/>
        </ion-fab-button>
        <ion-fab-button v-show="searchMode === 'browse'" color="carrot" @click="goToBarcodeScan" data-tour="search-barcode">
          <ion-icon :icon="barcodeOutline"/>
        </ion-fab-button>
      </div>

      <!-- Results-count pill: lives inside ion-content (slot="fixed") rather
           than a separate <ion-footer>, so it floats OVER the product grid
           instead of ion-content stopping short before a footer's reserved
           row — the frosted-glass blur now actually has real scrolling
           content behind it to blur, not blank page background. -->
      <div v-show="searchMode === 'browse'" class="footer-count" slot="fixed">
        <small>
          {{ $t('search.showingResults', {count: results.length, total: totalProductsCount}) }}
        </small>
      </div>

      <!-- First-open tutorial for this tab (new installs, and after Replay tutorial) -->
      <TabTour tab="search" :steps="searchTourSteps" :ready="searchTourReady" />
    </ion-content>
  </ion-page>
</template>

<script setup lang="ts">
import AdRemoveLine from '@/components/ads/AdRemoveLine.vue'
import { vReveal } from '@/directives/reveal';

/* ---------------- Imports ---------------- */
import {
  IonPage, IonHeader, IonContent, IonSearchbar, IonText, IonModal, IonPopover, IonToolbar, IonButton, IonIcon, IonFooter, IonChip,
  IonInfiniteScroll, IonInfiniteScrollContent, IonRefresher, IonRefresherContent,
  IonSkeletonText, IonThumbnail, IonCard, IonCardContent,
  onIonViewDidEnter, IonLabel, IonFab, IonFabButton, onIonViewWillEnter, onIonViewWillLeave, IonList, IonItem,
  toastController, IonTitle, IonButtons
} from '@ionic/vue'
import { ref, onMounted, onUnmounted, nextTick, watch, computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter, useRoute } from 'vue-router'
import {supabase} from '@/plugins/supabaseClient'
import { isMemberSession } from '@/utils/guestAwareness'
import {notifyFetchError} from '@/utils/offlineFeedback'
import {
  barcodeOutline,
  chevronDownCircleOutline,
  gridOutline,
  addOutline,
  chevronUpOutline,
  chevronDownOutline,
  optionsOutline,
  closeCircleOutline,
  pricetagsOutline, storefrontOutline, shieldCheckmarkOutline,
  warning, alertCircle, sparkles,
  eyeOutline,
  listOutline,
  closeOutline,
  searchOutline,
  basketOutline, bonfireOutline, cafeOutline, cubeOutline, eggOutline, fastFoodOutline, fileTrayStackedOutline, fishOutline, flameOutline, flaskOutline, giftOutline, homeOutline, iceCreamOutline, leafOutline, medkitOutline, nutritionOutline, pintOutline, pizzaOutline, restaurantOutline, snowOutline, sparklesOutline, waterOutline, checkmarkCircleOutline, alertCircleOutline
} from 'ionicons/icons'
import {
  CheckCircle2,
  ShieldCheck,
  AlertCircle,
  XCircle,
  AlertTriangle,
  Eye,
  Clock,
  Sparkles
} from 'lucide-vue-next'
import {Capacitor} from '@capacitor/core'
import {Haptics, ImpactStyle} from '@capacitor/haptics'
import dayjs from 'dayjs'
import utc from 'dayjs/plugin/utc'
import timezone from 'dayjs/plugin/timezone'
import relativeTime from 'dayjs/plugin/relativeTime'
import { flagBot } from '@/utils/botShield';
import { delayForHuman } from '@/utils/interactionShield';
import { useRecaptcha } from '@/composables/useRecaptcha';


import AppHeader from '@/components/AppHeader.vue'
import FilterContent from '@/components/FilterContent.vue'
import type { DiscoverFilters } from '@/utils/discoverFilters'
import TabTour, { type TabTourStepDef } from '@/components/tour/TabTour.vue'
import { useTabTourReady } from '@/composables/useTabTourReady'


import StoreLogoBar from "@/components/StoreLogoBar.vue";
import {ActivityLogService} from "@/services/ActivityLogService";
import { handOffProduct } from "@/services/detailHandoff";
import { presentProPaywall } from '@/utils/proPaywall'
import { scheduleBannerUpdate } from '@/plugins/admob'
import HouseAdCard from '@/components/ads/HouseAdCard.vue'
import HouseAdNativeCard from '@/components/ads/HouseAdNativeCard.vue'
import DiscoverFeed from '@/components/discover/DiscoverFeed.vue'
import { setDiscoverStatusBar } from '@/plugins/systemBars'
import { isDark as themeIsDark } from '@/composables/useTheme'
import { useSearchMode } from '@/composables/useSearchMode'
import { failedAdSpaceId, useHouseAdAtTop, adSpaceStyle } from '@/composables/useAdFallback'
import { isDonor, isAdFree, refreshSubscriptionStatus } from '@/composables/useSubscriptionStatus'
import {Purchases} from "@revenuecat/purchases-capacitor";
import {getOptimizedImageUrl, onProductImageError, productThumbUrl} from "@/utils/imageHelpers";


/* ---------------- Day.js ---------------- */
dayjs.extend(utc)
dayjs.extend(timezone)
dayjs.extend(relativeTime)

/* ---------------- Types ---------------- */
interface Product {
  barcode: string
  name: string
  status: string
  category_id?: number
  product_categories?: { name: string }
  ingredients?: string
  description?: string
  photo_front_url?: string
  photo_back_url?: string
  created_at?: string
  view_count?: number
  partner_tier?: 'Gold' | 'Silver' | 'Bronze'
  tags?: string[]
}


/* ---------------- State ---------------- */
const router = useRouter()
const route = useRoute()
const infiniteDisabled = ref(false)
const isAuthenticated = ref(false)

const { execute: executeRecaptcha, isCaptchaEnabled } = useRecaptcha()


const totalProductsCount = ref(0)
const allProducts = ref<Product[]>([])
const results = ref<Product[]>([])
const errorMsg = ref('')

function setFetchError(err: { message?: string } | null | undefined) {
  errorMsg.value = err?.message || t('common.error')
  notifyFetchError(err)
}
const isScanning = ref(false)
// Suppresses the "no product found" empty state during the brief window
// between router.push(/item/...) and the page transition actually completing —
// fetchProducts' finally block resets loadingProducts before that transition finishes.
const isNavigatingToItem = ref(false)
const searchQuery = ref('')
const searchExpanded = ref(false)
const searchbarEl = ref<any>(null)
const categories = ref<{ id: number; name: string }[]>([])
const activeCategories = ref<{ id: number; name: string }[]>([])

const loadingProducts = ref(true)
const loadingCategories = ref(true)
const loadingCount = ref(true)

const allLoaded = ref(false)
const isFetching = ref(false)
const shouldResetSearch = ref(false)
const rotationSeed = ref(parseInt(localStorage.getItem('product_rotation_seed') || '0'))

const pageSize = 20
const currentPage = ref(0)
const ingredientDictionary = ref<Record<string, string>>({})
const infiniteScroll = ref<HTMLIonInfiniteScrollElement | null>(null)
const suppressSortWatcher = ref(false)
const isNative = ref(Capacitor.isNativePlatform())
const houseAdAtTop = useHouseAdAtTop('ad-space-search', isAdFree)

const categoryIcons: Record<string, string> = {
  "Snacks": pizzaOutline,
  "Confectionery": iceCreamOutline,
  "Sauces & Seasonings": flaskOutline,
  "Dairy & Ice Cream": eggOutline,
  "Cereal & Grains": leafOutline,
  "Instant Noodles": restaurantOutline,
  "Beverages": cafeOutline,
  "Spices & Condiments": flameOutline,
  "Vegetarian & Tofu": nutritionOutline,
  "Fresh Meat": bonfireOutline,
  "Bread & Bakery": basketOutline,
  "Health & Beauty": sparklesOutline,
  "Ready-to-Eat": fastFoodOutline,
  "Spreads & Jams": pintOutline,
  "Fresh Meat & Seafood": fishOutline,
  "Frozen Food": snowOutline,
  "Canned Food": fileTrayStackedOutline,
  "Cooking Oil": waterOutline,
  "Rice & Noodles": restaurantOutline,
  "Supplements": medkitOutline,
  "Household Products": homeOutline,
  "Gifts & Hampers": giftOutline,
  "Others": cubeOutline
}

const stores = ref<{ id: string; name: string; logo_url?: string }[]>([])
const activeStores = ref<{ id: string; name: string }[]>([])
const loadingStores = ref(true)
const showFilters = ref(false)
const isFilterModalOpen = ref(false)

// First-open tutorial: shown while the tab is on screen and the filter sheet is not covering it
const searchTourSteps: TabTourStepDef[] = [
  { selector: '[data-tour="search-bar"]', title: 'tabTour.search.barTitle', body: 'tabTour.search.barBody' },
  { selector: '[data-tour="search-filters"]', title: 'tabTour.search.filterTitle', body: 'tabTour.search.filterBody' },
  { selector: '[data-tour="search-barcode"]', title: 'tabTour.search.barcodeTitle', body: 'tabTour.search.barcodeBody' },
]
const searchTourReady = useTabTourReady(isFilterModalOpen)
const isSmallScreen = ref(window.innerWidth < 768)

function updateScreenSize() {
  isSmallScreen.value = window.innerWidth < 768
  if (!isSmallScreen.value) {
    isFilterModalOpen.value = false
  } else {
    showFilters.value = false
  }
}

onMounted(() => {
  window.addEventListener('resize', updateScreenSize)
})

onUnmounted(() => {
  window.removeEventListener('resize', updateScreenSize)
})


const statuses = [
  {key: 'Halal', icon: checkmarkCircleOutline},
  {key: 'Muslim-friendly', icon: shieldCheckmarkOutline},
  {key: 'Syubhah', icon: alertCircleOutline},
  {key: 'Haram', icon: closeCircleOutline}
]

const sortBy = ref<'recent' | 'views' | 'trending' | 'for_you'>('recent')
const forYouReason = ref<string | null>(null)


const activeStatuses = ref<string[]>([])

const viewMode = ref<'grid' | 'list'>((localStorage.getItem('searchViewMode') as 'grid' | 'list') || 'list')

function toggleViewMode() {
  viewMode.value = viewMode.value === 'grid' ? 'list' : 'grid'
  localStorage.setItem('searchViewMode', viewMode.value)
  Haptics.impact({ style: ImpactStyle.Light })
}

const activeFiltersCount = computed(() => {
  return activeStores.value.length + activeCategories.value.length + activeStatuses.value.length
})

function toggleFilters() {
  if (isSmallScreen.value) {
    isFilterModalOpen.value = !isFilterModalOpen.value
  } else {
    showFilters.value = !showFilters.value
  }
}

type HTMLIonContentElement = HTMLElement & {
  getScrollElement: () => Promise<HTMLElement>
}

const contentRef = ref<any>(null)
const savedScrollTop = ref<number | null>(null)

const getIonContentEl = (): HTMLIonContentElement | null => {
  if (!contentRef.value) return null

  // Vue component → underlying web component
  const el = contentRef.value.$el ?? contentRef.value
  return el as HTMLIonContentElement
}

async function ensureRevenueCatLoggedIn() {
  if (!Capacitor.isNativePlatform()) return

  const {data} = await supabase.auth.getUser()
  if (!data?.user) return

  await Purchases.logIn({
    appUserID: data.user.id
  })

  console.log("🔐 RevenueCat logged in as:", data.user.id)
}

function onForYouUpgradeClick() {
  return presentProPaywall("search_for_you_upgrade_button");
}

async function loadForYouReason() {
  const user = (await supabase.auth.getUser()).data.user
  if (!user) return

  const {data} = await supabase.rpc(
      'get_user_product_preferences',
      {p_user_id: user.id}
  )

  if (!data || data.length === 0) {
    forYouReason.value = null
    return
  }

  const labels = data.map((d: any) => d.label)

  if (labels.length === 1) {
    forYouReason.value = labels[0]
  } else if (labels.length === 2) {
    forYouReason.value = `${labels[0]} and ${labels[1]}`
  } else {
    forYouReason.value = `${labels[0]}, ${labels[1]}, and ${labels[2]}`
  }
}


/* ---------------- Filters ---------------- */

watch([activeStatuses], () => {
  if (activeStatuses.value.length > 0) {
    ActivityLogService.log("search_filter_status", {
      statuses: activeStatuses.value,
    });
  }
})

watch(activeStores, (newStores, oldStores) => {
  if (newStores.length > oldStores.length) {
    const added = newStores.find(s => !oldStores.some(os => os.id === s.id))
    if (added) {
      ActivityLogService.log("search_filter_store", {
        store_id: added.id,
        store_ids: newStores.map(s => s.id),
        store_names: newStores.map(s => s.name),
      })
    }
  }
})

watch([activeStores, activeCategories, activeStatuses, searchQuery, sortBy], () => {
  savedScrollTop.value = null; // reset scroll restore


  allLoaded.value = false
  currentPage.value = 0
  infiniteDisabled.value = false   // 👈 reset infinite scroll
  fetchProducts(true)
})

watch(isDonor, (val) => {
  console.log("👀 [Watcher] isDonor changed:", val);
});

watch([sortBy, isDonor], async () => {
  if (sortBy.value === 'for_you' && isDonor.value) {
    await loadForYouReason()
  }
})

watch(sortBy, async (val) => {
  if (val !== 'for_you') {
    forYouReason.value = null
  }
})

watch(isAuthenticated, (loggedIn) => {
  if (!loggedIn && sortBy.value === 'for_you') {
    sortBy.value = 'recent'
  }
})

watch(sortBy, async (val) => {
  if (suppressSortWatcher.value) return
  if (val !== 'for_you') return

  // Non-Pro user
  if (!isDonor.value) {
    // ⛔ Web guard
    if (!Capacitor.isNativePlatform()) {
      const toast = await toastController.create({
        message: t('search.forYou.nativeOnly'),
        duration: 2000,
        color: "medium",
        position: "bottom",
      })
      await toast.present()
      return
    }

    ActivityLogService.log("search_sort_change", {
      sort: val
    })

    await ensureRevenueCatLoggedIn()
    await presentProPaywall("search_sort_for_you")

    // 🔑 IMPORTANT:
    // Do NOT revert sortBy
    return
  }
})

const showForYouInfo = computed(() => {
  return sortBy.value === 'for_you' && isDonor.value
})

const showForYouGate = computed(() => {
  return sortBy.value === 'for_you' && !isDonor.value
})

const canShowForYouSort = computed(() => {
  return isAuthenticated.value
})


const hasActiveFilters = computed(() => {
  return (
      activeStores.value.length > 0 ||
      activeCategories.value.length > 0 ||
      activeStatuses.value.length > 0 ||
      searchQuery.value.length > 0
  )
})

const discoverFeedRef = ref<InstanceType<typeof DiscoverFeed> | null>(null)
const discoverAtTop = ref(true)
// Filters and sort apply inside Discover too; only typing a search query flips to Browse.
const hasSearchQuery = computed(() => searchQuery.value.length > 0)
const discoverFilters = computed<DiscoverFilters>(() => ({
  statuses: activeStatuses.value,
  categoryIds: activeCategories.value.map(c => c.id),
  storeIds: activeStores.value.map(s => s.id),
  sort: sortBy.value,
}))
const { searchMode, setSearchMode } = useSearchMode(hasSearchQuery, searchQuery)
// The Add (+) flies between its two homes: the top right in Discover, the round button above Scan in Browse.
const topAddEl = ref<any>(null)
const fabAddEl = ref<any>(null)
let flyFrom: DOMRect | null = null
watch(searchMode, (_now, before) => {
  const src = before === 'browse' ? fabAddEl.value : topAddEl.value
  flyFrom = src?.$el?.getBoundingClientRect?.() ?? null
}, { flush: 'pre' })
watch(searchMode, (now) => requestAnimationFrame(() => { // a frame later: the new button has its size by then
  const from = flyFrom
  flyFrom = null
  const el: HTMLElement | undefined = (now === 'browse' ? fabAddEl.value : topAddEl.value)?.$el
  if (!from || !el || typeof el.animate !== 'function') return
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
  const to = el.getBoundingClientRect()
  if (to.width < 10) return
  const dx = from.left + from.width / 2 - (to.left + to.width / 2)
  const dy = from.top + from.height / 2 - (to.top + to.height / 2)
  const k = from.width / (to.width || 1)
  el.animate(
    [{ translate: `${dx}px ${dy}px`, scale: String(k) }, { translate: '0px 0px', scale: '1' }],
    { duration: 420, easing: 'cubic-bezier(0.34, 1.2, 0.64, 1)' },
  )
}), { flush: 'post' })
watch(searchMode, () => { discoverAtTop.value = true }) // a feed that is shown again starts at the top

// Discover is a full-attention feed: while it is on screen the bottom bar docks flat to the screen edge (MainView styles body.discover-immersive).
const viewActive = ref(false)
function syncImmersive() {
  // The path too: opening a page outside the tabs (store, profile) sends no leave event to this view
  const on = viewActive.value && route.path === '/search' && searchMode.value === 'discover'
  document.body.classList.toggle('discover-immersive', on)
  void setDiscoverStatusBar(on, isAdFree.value, themeIsDark.value)
}
watch([viewActive, searchMode, isAdFree, () => route.path], syncImmersive)
onIonViewWillEnter(() => { viewActive.value = true })
onIonViewWillLeave(() => { viewActive.value = false })
onUnmounted(() => { document.body.classList.remove('discover-immersive'); void setDiscoverStatusBar(false, false, themeIsDark.value) })

// Tapping a store or the verdict pill on a Discover card narrows the feed to just that one, like opening a tag.
function filterToStore(name: string) {
  const match = stores.value.find(s => s.name?.trim().toLowerCase() === name.trim().toLowerCase())
  if (match) router.push(`/stores/${match.id}`)
}
function filterToStatus(status: string) {
  activeStatuses.value = [status]
}

function clearAllFilters() {
  activeStores.value = []
  activeCategories.value = []
  activeStatuses.value = []
  searchQuery.value = ''
}



const hideForYouInfo = ref(
    localStorage.getItem('hide_for_you_info') === '1'
)

function dismissForYouInfo() {
  hideForYouInfo.value = true
  localStorage.setItem('hide_for_you_info', '1')
}

const { t } = useI18n()

// How often a native sponsored card appears in the product feed (every Nth
// product), replacing the old fixed top-banner house-ad slot on this view.
const HOUSE_AD_NATIVE_INTERVAL = 6

/* ---------------- Product Groups ---------------- */
const goldProducts = computed(() => {
  return results.value.filter(p => (p.partner_tier || '').toLowerCase() === 'gold')
})

const regularProducts = computed(() => {
  return results.value.filter(p => (p.partner_tier || '').toLowerCase() !== 'gold')
})

const displayedProducts = computed(() => {
  if (!searchQuery.value) {
    return regularProducts.value
  }
  return results.value
})

/* ---------------- Gold Rotation Logic ---------------- */
const goldRotationOffset = ref(0) // Now acts as activeIndex
let goldRotationTimer: any = null
const goldScroller = ref<HTMLElement | null>(null)

function startGoldRotation() {
  if (goldRotationTimer) clearInterval(goldRotationTimer)
  goldRotationTimer = setInterval(() => {
    if (!goldScroller.value || goldProducts.value.length <= 1) return

    goldRotationOffset.value = (goldRotationOffset.value + 1) % goldProducts.value.length
    
    const children = goldScroller.value.querySelectorAll('.featured-gold-wrapper')
    const targetElement = children[goldRotationOffset.value] as HTMLElement
    if (targetElement) {
      goldScroller.value.scrollTo({
        left: targetElement.offsetLeft,
        behavior: 'smooth'
      })
    }
  }, 10000) // 10s rotation
}

function stopGoldRotation() {
  if (goldRotationTimer) {
    clearInterval(goldRotationTimer)
    goldRotationTimer = null
  }
}

async function applyGoldRotationOffset() {
  if (goldProducts.value.length === 0) return

  // The search_products RPC already orders gold items starting from the
  // correct position for the current rotationSeed (see its
  // `(gold_rank + p_seed) % total` ORDER BY clause). Re-applying the seed
  // here as an array index would double-rotate: since gold_rank is
  // 1-indexed on the server but this offset is 0-indexed, the two
  // rotations cancel out and always land on the same (highest-ranked)
  // item instead of cycling. Just start the carousel at the top of the
  // order the server already gave us.
  goldRotationOffset.value = 0

  await nextTick()
  if (goldScroller.value) {
    const children = goldScroller.value.querySelectorAll('.featured-gold-wrapper')
    if (children[goldRotationOffset.value]) {
      children[goldRotationOffset.value].scrollIntoView({
        behavior: 'auto',
        block: 'nearest',
        inline: 'center'
      })
    }
  }
}

function toggleCategory(cat: { id: number; name: string }) {
  const index = activeCategories.value.findIndex(c => c.id === cat.id)

  if (index > -1) {
    activeCategories.value = activeCategories.value.filter(c => c.id !== cat.id)
  } else {
    activeCategories.value = [...activeCategories.value, cat]
    ActivityLogService.log("search_filter_category", {
      category_id: cat.id,
      category_ids: activeCategories.value.map(c => c.id),
      category_names: activeCategories.value.map(c => c.name),
    })
  }
}

function toggleStatus(status: string) {
  if (activeStatuses.value.includes(status)) {
    activeStatuses.value = activeStatuses.value.filter(s => s !== status)
  } else {
    activeStatuses.value = [...activeStatuses.value, status]
  }
}



/* ---------------- Scanner ---------------- */
// Live camera + result-preview scanning now lives in its own full-screen
// route (see BarcodeScanCamera.vue) rather than an in-page modal.
function goToBarcodeScan() {
  router.push('/scan/barcode')
}

/* ---------------- Data Fetch ---------------- */
const fetchStores = async () => {
  loadingStores.value = true
  const {data, error} = await supabase
      .from("stores")
      .select("id, name, logo_url")
      .order("sort_order", {ascending: true})
  if (!error && data) stores.value = data
  loadingStores.value = false
}

const fetchCategories = async () => {
  loadingCategories.value = true
  const {data, error} = await supabase
      .from("product_categories")
      .select("id, name")
      .order("name", {ascending: true})

  if (!error && data) {
    categories.value = data
  }
  loadingCategories.value = false
}


const fetchProducts = async (reset = false) => {
  // 🔒 Non-Pro For You Gate
  if (sortBy.value === 'for_you' && !isDonor.value) {
    results.value = []
    loadingProducts.value = false
    allLoaded.value = true
    return
  }

  if (isFetching.value || (allLoaded.value && !reset)) return
  isFetching.value = true
  errorMsg.value = ''

  if (reset) {
    currentPage.value = 0
    allLoaded.value = false
    allProducts.value = []
    infiniteDisabled.value = false
    results.value = []
  }

  loadingProducts.value = reset

  try {
    const from = currentPage.value * pageSize

    let baseSelect = "barcode, name, status, view_count, created_at, updated_at, photo_front_url, product_category_id, product_categories(name), partner:partners(partner_tier)"
    if (activeStores.value.length > 0) {
      baseSelect += ", product_stores!inner(store_id)"
    }

    /* =========================================================
       🔎 SEARCH MODE
    ========================================================= */
    if (searchQuery.value && searchQuery.value.length > 1) {
      // Execute reCAPTCHA invisibly. A failed token is never proof of a bot,
      // so fall through and let the server decide.
      let captchaToken = 'disabled';
      if (isCaptchaEnabled) {
        try {
          captchaToken = await executeRecaptcha('search');
        } catch (e) {
          console.warn('reCAPTCHA token unavailable in search:', e);
          captchaToken = 'none';
        }
      }
      (window as any)._recaptchaToken = captchaToken;

      // Organic randomized human delay
      await delayForHuman();

      const q = searchQuery.value.trim()

      const isNumeric = /^\d+$/.test(q);

      // 1️⃣ PRIORITIZE EXACT BARCODE MATCH (FAST)
      if (isNumeric && q.length >= 8) {
        const { data: barcodeMatchRaw } = await supabase
          .from("products")
          .select(baseSelect)
          .eq("barcode", q) // exact match
          .single() as { data: Product | null }

        let barcodeMatch = barcodeMatchRaw

        if (!barcodeMatch) {
          // This barcode might have been merged into another product —
          // check product_barcodes before treating it as genuinely unknown.
          const { data: aliasData } = await supabase
            .from('product_barcodes')
            .select(`products (${baseSelect})`)
            .eq('barcode', q)
            .maybeSingle() as { data: any }
          const aliased: Product | null = Array.isArray(aliasData?.products) ? aliasData?.products[0] : aliasData?.products
          if (aliased) barcodeMatch = aliased
        }

        if (barcodeMatch) {
          if (isScanning.value) {
            isScanning.value = false;
            shouldResetSearch.value = true;
            isNavigatingToItem.value = true;
            router.push({path: `/item/${barcodeMatch.barcode}`});
            return;
          }
          results.value = [barcodeMatch]
          allLoaded.value = true
          isFetching.value = false
          loadingProducts.value = false
          return
        } else {
          // 🆕 If product not found but we were scanning, navigate anyway 
          // to trigger the contribution prompt in ItemDetailsView
          if (isScanning.value) {
             isScanning.value = false;
             shouldResetSearch.value = true;
             isNavigatingToItem.value = true;
             router.push({path: `/item/${q}`});
             return;
          }
        }
      }

      // 2️⃣ FALLBACK TO RPC FUZZY SEARCH
      const { data, error } = await supabase.rpc("search_products", {
        p_query: q,
        p_limit: pageSize,
        p_offset: from,
        p_sort: sortBy.value,
        p_store_ids: activeStores.value.length > 0 ? activeStores.value.map(s => s.id) : null,
        p_category_ids: activeCategories.value.length > 0 ? activeCategories.value.map(c => c.id) : null,
        p_statuses: activeStatuses.value.length > 0 ? activeStatuses.value : null,
        p_seed: rotationSeed.value
      })

      if (error) {
        setFetchError(error)
      } else {
        if (!data || data.length < pageSize) {
          allLoaded.value = true
        }

        const processedData = (data || []).map((p: any) => ({
          ...p,
          partner_tier: p.partner_tier || (Array.isArray(p.partner) ? p.partner[0]?.partner_tier : p.partner?.partner_tier)
        }))

        results.value = reset
            ? processedData
            : [...results.value, ...processedData]

        if (reset && q && results.value.length > 0) {
          ActivityLogService.log("search_results", {
            query: q,
            result_count: results.value.length,
            has_more: !allLoaded.value,
            filter_count: activeStores.value.length + activeCategories.value.length + activeStatuses.value.length,
            sort: sortBy.value
          })
        }

        if (reset && results.value.length === 0) {
          ActivityLogService.log("search_no_results", {
            query: q,
            filters: {
              stores: activeStores.value.map(s => s.id),
              categories: activeCategories.value.map(c => c.id),
              statuses: activeStatuses.value
            }
          })
        }

        currentPage.value++
      }

      return
    }

    /* =========================================================
       📈 TRENDING MODE (NEW)
    ========================================================= */
    if (sortBy.value === 'trending') {
      const oneDayAgo = dayjs().subtract(1, 'day').toISOString()
      
      // 1. Fetch activities from last 24h
      // We group by entity_id to find most popular items
      const { data: trendingLogs } = await supabase
        .from('activity_log')
        .select('entity_id')
        .eq('entity_type', 'product')
        .gte('created_at', oneDayAgo)
        .limit(2000)

      if (trendingLogs && trendingLogs.length > 0) {
        const counts: Record<string, number> = {}
        trendingLogs.forEach(log => {
          if (log.entity_id) counts[log.entity_id] = (counts[log.entity_id] || 0) + 1
        })

        const sortedBarcodes = Object.keys(counts)
          .sort((a, b) => counts[b] - counts[a])
          .slice(from, from + pageSize)

        if (sortedBarcodes.length > 0) {
          let trendingQuery = supabase
            .from("products")
            .select(baseSelect)
            .eq("approved", true)
            .in("barcode", sortedBarcodes)

          if (activeStores.value.length > 0) {
             trendingQuery = trendingQuery.in("product_stores.store_id", activeStores.value.map(s => s.id))
          }
          if (activeCategories.value.length > 0) {
             trendingQuery = trendingQuery.in("product_category_id", activeCategories.value.map(c => c.id))
          }
          if (activeStatuses.value.length > 0) {
             trendingQuery = trendingQuery.in("status", activeStatuses.value)
          }

          const { data: trendingProducts } = await trendingQuery.returns<Product[]>()

          if (trendingProducts) {
            // Sort by popularity again since .in() is unordered
            const ordered = trendingProducts.sort((a,b) => (counts[b.barcode] || 0) - (counts[a.barcode] || 0))
            
            results.value = reset ? ordered : [...results.value, ...ordered]
            if (sortedBarcodes.length < pageSize) allLoaded.value = true
            
            currentPage.value++
            isFetching.value = false
            loadingProducts.value = false
            return
          }
        }
      }
      
      // Fallback if no logs 
      if (reset) results.value = []
      allLoaded.value = true
      isFetching.value = false
      loadingProducts.value = false
      return
    }

    /* =========================================================
       ✨ FOR YOU MODE (Pro)
    ========================================================= */
    if (sortBy.value === 'for_you' && isDonor.value) {
      const { data, error } = await supabase.rpc(
          'get_for_you_products',
          {
            p_user_id: (await supabase.auth.getUser()).data.user?.id,
            p_limit: pageSize,
            p_offset: from,
          }
      )

      if (error) {
        setFetchError(error)
      } else {
        if (!data || data.length < pageSize) {
          allLoaded.value = true
        }

        const processedData = (data || []).map((p: any) => ({
          ...p,
          partner_tier: p.partner_tier || (Array.isArray(p.partner) ? p.partner[0]?.partner_tier : p.partner?.partner_tier)
        }))

        results.value = reset
            ? processedData
            : [...results.value, ...processedData]

        currentPage.value++
      }

      return
    }


    /* =========================================================
       📦 NORMAL BROWSING MODE
    ========================================================= */

    const { data, error } = await supabase.rpc('search_products', {
      p_query: '',
      p_limit: pageSize,
      p_offset: from,
      p_sort: sortBy.value,
      p_store_ids: activeStores.value.length > 0 ? activeStores.value.map(s => s.id) : null,
      p_category_ids: activeCategories.value.length > 0 ? activeCategories.value.map(c => c.id) : null,
      p_statuses: activeStatuses.value.length > 0 ? activeStatuses.value : null,
      p_seed: rotationSeed.value
    })

    if (error) {
      setFetchError(error)
    } else {
      if (!data || data.length < pageSize) {
        allLoaded.value = true
      }

      const processedData = (data || []).map((p: any) => ({
        ...p,
        partner_tier: p.partner_tier || (Array.isArray(p.partner) ? p.partner[0]?.partner_tier : p.partner?.partner_tier)
      }))

      results.value = reset ? processedData : [...results.value, ...processedData]
      currentPage.value++
    }




  } finally {
    isFetching.value = false
    loadingProducts.value = false
    isScanning.value = false
  }
}

const fetchTotalCount = async () => {
  loadingCount.value = true
  const {count, error} = await supabase
      .from('products')
      .select('barcode', {count: 'exact', head: true})
      .eq('is_archived', false)
  if (error) {
    setFetchError(error)
  } else {
    totalProductsCount.value = count || 0
  }
  loadingCount.value = false
}

/* ---------------- Search ---------------- */
const handleSearchInput = (event: Event) => {
  const target = event.target as HTMLInputElement;
  const q = target.value.trim();
  searchQuery.value = q;

  if (q.length > 1) {   // only log if at least 2 chars
    ActivityLogService.log("search_query", {query: q});
  }
};

const expandSearch = () => {
  searchExpanded.value = true;
  nextTick(() => searchbarEl.value?.$el?.setFocus());
};

const collapseSearch = () => {
  searchQuery.value = '';
  searchExpanded.value = false;
};

const handleSearchBlur = () => {
  if (!searchQuery.value) {
    searchExpanded.value = false;
  }
};

/* ---------------- UI helpers ---------------- */
function fromNowToTaipei(dateString?: string) {
  if (!dateString) return ''
  return dayjs.utc(dateString).tz('Asia/Taipei').fromNow()
}

const openDetails = async (product: Product) => {

  // ✅ safely read scroll position
  const ionContent = getIonContentEl()
  if (ionContent) {
    const scrollEl = await ionContent.getScrollElement()
    savedScrollTop.value = scrollEl.scrollTop
  }

  ActivityLogService.log("search_product_click", {
    barcode: product.barcode,
    product_name: product.name,
    status: product.status,
    store: activeStores.value.map(s => s.name),
    category: activeCategories.value.map(c => c.name),
    status_filters: activeStatuses.value,
    query_used: searchQuery.value || null,
    position: results.value.findIndex(p => p.barcode === product.barcode) + 1,
    result_count: results.value.length
  });

  // Lets the detail page paint the name, photo and verdict at once. The card shows the stored
  // thumbnail for front.jpg photos, so that one is already in the browser cache.
  const thumb = productThumbUrl(product.photo_front_url)
  handOffProduct(product, thumb !== product.photo_front_url ? thumb : null)
  router.push({path: `/item/${product.barcode}`})
}

function goToAddProduct() {
  router.push('/add')
}

function triggerHoneypot() {
  flagBot('honeypot_trap_triggered');
}


function getStatusClass(status: string) {
  switch (status) {
    case 'Halal':
      return 'status-halal'
    case 'Muslim-friendly':
      return 'status-muslim'
    case 'Syubhah':
      return 'status-syubhah'
    case 'Haram':
      return 'status-haram'
    default:
      return ''
  }
}


/* ---------------- Infinite Scroll ---------------- */
const loadMore = async (event: Event) => {
  try {
    await fetchProducts()
    // A failed page (e.g. offline) leaves allLoaded=false — without this it would
    // just keep re-triggering ionInfinite in a tight retry loop while still near
    // the bottom of the list. Pull-to-refresh re-enables it once back online.
    if (errorMsg.value) infiniteDisabled.value = true
  } finally {
    ;(event.target as HTMLIonInfiniteScrollElement).complete()
  }
}


async function refreshList(event: CustomEvent) {
  try {
    if (searchMode.value === 'discover') {
      await discoverFeedRef.value?.reload()
      return
    }
    await nextTick()
    infiniteDisabled.value = false   // ✅ reactive instead of mutating prop

    // Advance rotation seed on manual refresh too, so gold partner rotates
    rotationSeed.value = (rotationSeed.value + 1) % 1000
    localStorage.setItem('product_rotation_seed', rotationSeed.value.toString())

    await Promise.all([
      fetchProducts(true),
      fetchTotalCount(),
    ])

    await applyGoldRotationOffset()
  } finally {
    event.detail.complete()
  }
}


/* ---------------- Lifecycle ---------------- */
onMounted(async () => {

  // 🔹 Auth/session setup
  const {data: {session}} = await supabase.auth.getSession()

  // A guest (anonymous scan session) is treated like a visitor
  isAuthenticated.value = isMemberSession(session)
  supabase.auth.onAuthStateChange((_event, session) => {
    isAuthenticated.value = isMemberSession(session)
  })

  // 🔹 Ingredient dictionary preload
  const {data, error} = await supabase.from('ingredient_highlights').select('keyword, color')
  if (!isNative.value) {
    await nextTick()
  }
  if (!error && data) {
    ingredientDictionary.value = data.reduce((acc, item) => {
      acc[item.keyword] = item.color
      return acc
    }, {} as Record<string, string>)
  }

  // 🔹 Load static data only once
  await Promise.all([
    fetchCategories(),
    fetchStores(),
  ])
})

onIonViewWillEnter(async () => {
  if (Capacitor.isNativePlatform()) refreshSubscriptionStatus();

  isNavigatingToItem.value = false

  if (shouldResetSearch.value) {
    clearAllFilters();
    shouldResetSearch.value = false;
  }

  // Handle status filter from Analytics
  if (route.query.status) {
    const status = route.query.status as string;
    activeStatuses.value = [status];

    // Clean up URL
    const query = { ...route.query };
    delete query.status;
    router.replace({ query });
  }

  // Handle prefilled search query (e.g. from Partner "View More" links)
  if (route.query.q) {
    searchQuery.value = route.query.q as string;

    // Clean up URL
    const query = { ...route.query };
    delete query.q;
    router.replace({ query });
  }

  // Increment rotation seed for "Round Robin" feel
  rotationSeed.value = (rotationSeed.value + 1) % 1000
  localStorage.setItem('product_rotation_seed', rotationSeed.value.toString())

  // Refresh products and count on entry if we don't have results yet
  if (results.value.length === 0) {
    await Promise.all([
      fetchProducts(true),
      fetchTotalCount(),
    ])
  }

  // Set initial scroll position based on Round Robin seed (after products are loaded)
  await applyGoldRotationOffset()

  startGoldRotation()
})


onIonViewDidEnter(async () => {
  await ActivityLogService.log("search_page_open");
  // --- 🔥 Refresh view_count in one batch ---
  if (results.value.length > 0) {
    const barcodes = results.value.map(p => p.barcode);

    const {data: updatedCounts, error} = await supabase
        .from("products")
        .select("barcode, view_count")
        .in("barcode", barcodes);

    if (!error && updatedCounts) {
      for (const updated of updatedCounts) {
        const product = results.value.find(p => p.barcode === updated.barcode);
        if (product) product.view_count = updated.view_count;
      }
    }
  }

  // 🧭 RESTORE SCROLL POSITION
  if (savedScrollTop.value !== null) {
    await nextTick()
    const ionContent = getIonContentEl()
    if (ionContent) {
      const scrollEl = await ionContent.getScrollElement()
      scrollEl.scrollTo({
        top: savedScrollTop.value,
        behavior: 'auto'
      })
    }
  }

  // Banner now goes through the shared LevelPlay scheduler (same one every
  // other ad-bearing view uses) instead of a bespoke show/destroy pair here.
  scheduleBannerUpdate()
});


const getStatusIcon = (status: string) => {
  switch (status.toLowerCase()) {
    case 'halal': return CheckCircle2
    case 'muslim-friendly': return ShieldCheck
    case 'syubhah': return AlertCircle
    case 'haram': return XCircle
    default: return AlertTriangle
  }
}

</script>


<style>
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
  /* --ion-background-color-rgb isn't kept in sync with our custom
     --ion-background-color override, so build the tint from an explicit
     light/dark pair instead of trusting it (it silently fell back to
     black in light mode, producing an unreadable dark-on-dark pill). */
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


ion-chip {
  border-radius: 999px !important;
  --border-radius: 999px !important;
}

@keyframes shimmer {
  0% {
    background-position: -200% 0;
  }
  100% {
    background-position: 200% 0;
  }
}

ion-searchbar.rounded {
  --border-radius: 8px;
  --box-shadow: 0 1px 3px rgba(41, 40, 40, 0.1);
}

/* =========================
   Modern Product Card Redesign
   ========================= */

.product-grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 16px;
  /* Extra bottom padding so the last row always clears the fixed
     Add/Scan FABs instead of sitting flush underneath them. */
  padding: 4px 0 130px;
}

/* Top clearance for the floating search/filter bar (now inside
   ion-content, slot="fixed") lives on the outer wrapper — the actual
   first thing rendered (featured-gold section, "for you" card, or the
   product grid, depending on state) — not on .product-grid itself,
   since content before the grid needs to clear the bar too. */
.search-results-wrap {
  /* Ionic's .ion-padding utility sets padding-top via !important, so a
     plain override here never wins without matching it. */
  padding-top: 78px !important;
}

/* Laptop & Computer Only: Multiple columns */
@media (min-width: 1024px) {
  .product-grid {
    grid-template-columns: repeat(3, 1fr);
  }
}

@media (min-width: 1440px) {
  .product-grid {
    grid-template-columns: repeat(4, 1fr);
  }
}

/* Tablet: 2 columns */
@media (min-width: 768px) and (max-width: 1023px) {
  .product-grid {
    grid-template-columns: repeat(2, 1fr);
  }
}

.modern-product-card {
  margin: 0; /* Reset margin for grid layout */
  background: var(--card-bg);
  border-radius: var(--radius-lg);
  overflow: hidden;
  box-shadow: var(--card-shadow);
  border: 1px solid var(--card-border);
  transition: transform 0.15s ease, box-shadow 0.25s ease;
  cursor: pointer;
  position: relative;
  height: 160px; /* Fixed height for clean grid rows */
}

.modern-product-card:hover {
  box-shadow: var(--card-shadow-hover);
}

/* Mobile: restore bottom margin if grid is 1 column */
@media (max-width: 767px) {
  .modern-product-card {
    margin-bottom: 12px;
  }
}

.modern-product-card:active {
  transform: scale(0.98);
}

.card-inner {
  display: flex;
  height: 160px; /* Slightly taller for better product display */
}

/* Image Section */
.card-image-section {
  width: 145px;
  height: 100%;
  flex-shrink: 0;
  position: relative;
  background: var(--ion-background-color-step-100, #f8fafc);
}

.card-image-section img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

/* Status Strip on Image Side */
.status-strip {
  position: absolute;
  top: 0;
  left: 0;
  width: 5px;
  height: 100%;
}
.status-strip.halal { background: var(--hf-success-fill); }
.status-strip.muslim-friendly { background: var(--hf-primary-fill); }
.status-strip.syubhah { background: var(--ion-color-warning); }
.status-strip.haram { background: var(--hf-danger-fill); }

/* Status Strip Separator */
.status-strip {
  position: absolute;
  top: 0;
  right: 0; /* Move to right of image as separator */
  width: 4px;
  height: 100%;
  opacity: 0.8;
}
.status-strip.halal { background: var(--hf-success-fill); }
.status-strip.muslim-friendly { background: var(--hf-primary-fill); }
.status-strip.syubhah { background: #ffc107; }
.status-strip.haram { background: var(--hf-danger-fill); }

/* Floating Status Pill on Image */
.floating-status-pill {
  position: absolute;
  padding: 4px 10px;
  border-radius: var(--radius-md);
  display: flex;
  align-items: center;
  gap: 5px;
  z-index: 2;
  box-shadow: 0 4px 12px rgba(0,0,0,0.25);
  backdrop-filter: blur(8px);
  border: 1px solid rgba(255,255,255,0.3);
  font-size: 0.7rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.03em;
  color: #fff;
}

.floating-status-pill.bottom-left {
  bottom: 8px;
  left: 8px;
}

.floating-status-pill.top-left {
  top: 8px;
  left: 8px;
}

.floating-status-pill ion-icon {
  font-size: 14px;
}

.floating-status-pill.halal { background: var(--hf-success-fill); }
.floating-status-pill.muslim-friendly { 
  background: var(--hf-primary-fill); 
  font-size: 0.58rem; /* Smaller for longer text */
  padding: 3px 8px;
  gap: 3px;
  letter-spacing: 0.01em;
}
.floating-status-pill.muslim-friendly ion-icon { font-size: 12px; }
.floating-status-pill.syubhah { background: rgba(var(--ion-color-warning-rgb), 0.95); color: var(--ion-color-warning-contrast); }
.floating-status-pill.syubhah ion-icon { color: var(--ion-color-warning-contrast); }
.floating-status-pill.haram { background: var(--hf-danger-fill); }

/* Info Section */
.card-info-section {
  flex: 1;
  padding: 12px 16px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  min-width: 0;
  gap: 8px;
}

.info-top .name {
  margin: 0;
  font-size: 1.1rem;
  font-weight: 800;
  letter-spacing: -0.01em;
  color: var(--ion-color-dark);
  line-height: 1.25;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

/* metas is now inside info-top */
.info-top .metas {
  display: flex;
  align-items: flex-start;
  flex-wrap: wrap;
  gap: 3px !important;
  font-size: 0.78rem;
  color: var(--ion-color-medium);
  margin-top: 4px;
}

.meta-dot { opacity: 0.5; margin: 0 4px; }

.meta {
  display: flex;
  align-items: center;
  gap: 3px;
  white-space: nowrap;
}

.meta-icon {
  font-size: 0.85rem;
  margin-right: 2px;
  flex-shrink: 0;
}

/* Bottom row: partner badge stacked above metas, both pinned to bottom */
.info-bottom {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
  width: 100%;
  padding-bottom: 2px;
}

/* Browse list cards only. The styles above are global and shared with Explore,
   so everything new is held under .search-card. */
.modern-product-card.search-card { height: auto; }
.search-card .card-inner { height: 100%; min-height: 160px; }
.search-card .card-image-section { height: auto; }
.search-card .card-image-section img { position: absolute; inset: 0; width: 100%; height: 100%; }
.search-card .card-info-section { padding: 16px; justify-content: flex-start; }
.search-card .info-top { display: flex; flex-direction: column; gap: 8px; }
.search-card .info-top .name { font-size: 1.0625rem; font-weight: 700; line-height: 1.3; }
.search-card .info-top .metas {
  flex-direction: row;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 8px !important;
  margin: 0;
  font-size: 0.8125rem;
  color: var(--hf-muted-text);
}
.search-card .info-top .meta { font-size: 0.8125rem; }
.search-card .info-bottom { margin-top: auto; padding: 8px 0 0; } /* with the column gap: 16px above the partner tag */
.search-card .info-bottom:empty { display: none; }
.search-card .premium-verified-tag { padding: 4px 8px; font-size: 0.75rem; font-weight: 700; }
.search-card.tier-card-gold h3,
.search-card.tier-card-gold .premium-verified-tag { color: var(--hf-gold-text) !important; }

.card-verdict {
  display: inline-flex;
  align-items: center;
  align-self: flex-start;
  gap: 4px;
  padding: 4px 8px;
  border-radius: var(--radius-md);
  font-size: 0.8125rem;
  font-weight: 700;
  line-height: 1.2;
  color: #fff;
}
.card-verdict.halal { background: var(--hf-success-fill); }
.card-verdict.muslim-friendly { background: var(--hf-primary-fill); }
.card-verdict.syubhah { background: var(--ion-color-warning); color: var(--ion-color-warning-contrast); }
.card-verdict.haram { background: var(--hf-danger-fill); }

.vibrant-status-tag {
  display: flex;
  align-items: center;
  justify-content: center; /* Center the text */
  gap: 6px;
  padding: 6px 12px;
  border-radius: 12px;
  font-size: 0.75rem; /* Slightly smaller for long text */
  font-weight: 800;
  box-shadow: 0 2px 8px rgba(0,0,0,0.05);
  transition: transform 0.2s ease;
  width: 145px; /* Fixed width to longest text 'Muslim-friendly' */
  flex-shrink: 0;
}

.vibrant-status-tag .tag-icon {
  font-size: 16px;
}

.vibrant-status-tag.halal {
  background: var(--hf-success-fill);
  color: var(--ion-color-success-contrast);
}
.vibrant-status-tag.muslim-friendly {
  background: var(--hf-primary-fill);
  color: var(--ion-color-primary-contrast);
}
.vibrant-status-tag.syubhah {
  background: var(--ion-color-warning);
  color: var(--ion-color-warning-contrast);
}
.vibrant-status-tag.haram {
  background: var(--hf-danger-fill);
  color: var(--ion-color-danger-contrast);
}

.end-of-list {
  display: flex;
  justify-content: center;
  align-items: center;
  color: var(--ion-color-medium);
}

.collapse-enter-active,
.collapse-leave-active {
  transition: max-height 0.3s ease, opacity 0.3s ease;
}

.collapse-enter-from,
.collapse-leave-to {
  max-height: 0;
  opacity: 0;
}

.collapse-enter-to,
.collapse-leave-from {
  max-height: 300px; /* adjust to fit content */
  opacity: 1;
}

.filter-group {
  margin: 8px 0;
}

.filter-title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
  font-weight: 700;
  color: var(--ion-color-dark);
  padding: 0 16px;
  margin-bottom: 8px;
}

.filter-title ion-icon {
  font-size: 16px;
  color: var(--ion-color-carrot);
}

/* Consolidated Search Header Styles (3-Row Layout) */
/* Three separate pills (search bar + two buttons), floating over the
   product grid instead of sitting in a solid ion-toolbar — each pill
   keeps its own background, the space around them is transparent. */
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

/* Fade-in only — no animating width/flex-grow on the ion-searchbar itself.
   Resizing that custom element mid-animation can leave its shadow-DOM icon
   mispositioned on iOS WebKit (the icon doesn't reliably re-center while the
   host's box is still changing size), so the bar is laid out at its final
   width from the first frame and only opacity transitions. */
.searchbar-expanded {
  animation: searchbar-fade-in 0.2s ease-out;
}

@keyframes searchbar-fade-in {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

.search-toggle-btn {
  flex-shrink: 0;
}
.add-top-btn { flex-shrink: 0; }
/* Discover and Browse dress the same buttons differently (bare white icons, or round frosted buttons): the change eases instead of snapping.
   --mode-bg and --mode-radius are registered so the browser can animate them (ion-button's own --background can not be). */
@property --mode-bg { syntax: '<color>'; inherits: true; initial-value: transparent; }
@property --mode-radius { syntax: '<length-percentage>'; inherits: true; initial-value: 12px; }
.classic-action-btn { transition: --mode-bg 0.28s ease, --mode-radius 0.28s ease, width 0.28s ease, height 0.28s ease, min-width 0.28s ease, max-width 0.28s ease, min-height 0.28s ease, max-height 0.28s ease, border-color 0.28s ease, border-width 0.28s ease, box-shadow 0.28s ease; }
.classic-action-btn ion-icon { transition: font-size 0.28s ease, width 0.28s ease, height 0.28s ease, min-width 0.28s ease, color 0.28s ease, filter 0.28s ease; }
/* Add (Discover) and the grid/list toggle (Browse) trade places: the one that arrives pops in. */
@keyframes swap-pop { from { opacity: 0; scale: 0.6; } to { opacity: 1; scale: 1; } }
.swap-pop { animation: swap-pop 0.28s cubic-bezier(0.34, 1.4, 0.64, 1) both; }
@media (prefers-reduced-motion: reduce) { .classic-action-btn, .classic-action-btn ion-icon { transition: none; } .swap-pop { animation: none; } }

.searchbar-wrap {
  position: relative;
}

/* Sits over the searchbar's own leading search icon so tapping it again
   collapses the search — same spot the user tapped to open it. Placed
   after the input in DOM order but pinned over the icon, so it never
   covers the text/typing area. */
.searchbar-icon-hit {
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  width: 44px;
  background: transparent;
  border: none;
  padding: 0;
  margin: 0;
  cursor: pointer;
  z-index: 1;
  -webkit-appearance: none;
  appearance: none;
  outline: none;
  -webkit-tap-highlight-color: transparent;
}

.searchbar-icon-hit:focus,
.searchbar-icon-hit:active {
  background: transparent;
  outline: none;
}

/* Stacked FABs: Add Product (top) + Scan Barcode (just below it) */
.stacked-fabs {
  position: absolute;
  right: 16px;
  /* Cleared above the results-count pill, not floating far above it. */
  bottom: calc(var(--floating-tab-bar-offset) + 42px);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  z-index: 10;
}

/* Discover: only Add Product. Sits above the post card's action column (love, save, share) so it never covers them. */
.stacked-fabs.on-discover {
  bottom: calc(var(--floating-tab-bar-offset) + 340px);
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
  --mode-bg: rgba(255, 255, 255, 0.65);
  --mode-radius: var(--radius-md);
  --background: var(--mode-bg) !important;
  --border-radius: var(--mode-radius);
  --background-hover: rgba(var(--ion-color-carrot-rgb), 0.1);
  --background-activated: rgba(var(--ion-color-carrot-rgb), 0.14);
  --transition: background-color 0.2s ease;
  border: 1px solid var(--card-border);
  border-radius: var(--radius-md);
  box-shadow: var(--card-shadow);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  position: relative;
  font-weight: 700;
  text-transform: none;
}

.classic-action-btn ion-icon {
  font-size: 38px;
  color: var(--ion-color-dark);
}

.ion-palette-dark .classic-action-btn {
  --mode-bg: rgba(20, 20, 22, 0.65);
}

.right-actions-group {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
  margin-left: auto;
}

.badge-dot {
  position: absolute;
  top: 6px;
  right: 4px;
  min-width: 18px;
  height: 18px;
  background: var(--ion-color-carrot);
  border-radius: 10px;
  border: 2px solid var(--ion-background-color);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0 4px;
}

.badge-count {
  color: #000;
  font-size: 10px;
  font-weight: 800;
}

.filter-toolbar {
  --background: var(--ion-background-color);
  backdrop-filter: none;
  -webkit-backdrop-filter: none;
  --border-width: 0;
}

/* Make seamless with app-header */
ion-header :deep(app-header ion-toolbar) {
  --border-width: 0;
  border-bottom: none !important;
}

ion-header {
  border-bottom: none !important;
  box-shadow: none !important;
}





/* Force neutral text color in toolbar controls */
.header-main-actions ion-button,
.header-main-actions ion-icon {
  color: var(--ion-color-dark);
}

.filter-section {
  padding-bottom: 0;
}

.for-you-info {
  border-left: 4px solid var(--ion-color-warning);
  margin-bottom: 12px;
}

.for-you-row {
  display: flex;
  gap: 10px;
  align-items: flex-start;
}

.for-you-icon {
  font-size: 20px;
  color: var(--ion-color-warning);
  margin-top: 2px;
}

.for-you-info p {
  font-size: 13px;
  margin: 4px 0 0;
}

.filter-modal-content {
  --background: var(--ion-background-color);
}

.modal-footer-gap {
  height: 40px;
}

.ion-palette-dark .modern-category-chip {
  --cat-bg: var(--ion-background-color);
}

.modern-category-chip.active {
  background: var(--cat-color) !important;
  color: var(--cat-contrast, #ffffff);
  border-color: var(--cat-color) !important;
  border-radius: 100px !important;
  --border-radius: 100px !important;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.2);
  transform: translateY(-1px);
}

.category-icon { margin-right: 6px; font-size: 1.1rem; }

.filter-clear-row {
  display: flex;
  justify-content: flex-start;
  padding: 4px 12px 4px;
}

/* =========================
   Grid View Styles
   ========================= */

.product-grid.grid-mode {
  grid-template-columns: repeat(2, 1fr);
  gap: 12px;
  padding: 8px 8px 130px;
}

@media (min-width: 768px) {
  .product-grid.grid-mode {
    grid-template-columns: repeat(4, 1fr);
  }
}

@media (min-width: 1024px) {
  .product-grid.grid-mode {
    grid-template-columns: repeat(6, 1fr);
  }
}

.grid-product-card {
  aspect-ratio: 1 / 1;
  border-radius: var(--radius-lg);
  overflow: hidden;
  background: var(--card-bg);
  box-shadow: var(--card-shadow);
  border: 1px solid var(--card-border);
  position: relative;
  transition: transform 0.2s ease, box-shadow 0.25s ease;
  z-index: 1;
}

.grid-product-card.grid-col-span-2 {
  grid-column: span 2;
  aspect-ratio: 2 / 1;
}

.grid-product-card[class*="tier-card-"] {
  border: 2px solid transparent !important; /* Base for tiered items */
}

.grid-product-card:hover {
  box-shadow: var(--card-shadow-hover);
}

.grid-product-card:active {
  transform: scale(0.95);
}

.grid-card-image {
  width: 100%;
  height: 100%;
  position: relative;
  background: var(--ion-background-color-step-100, #f8fafc);
}

.grid-card-image img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.grid-tier-badge {
  position: absolute;
  top: 8px;
  left: 8px;
  height: 24px;
  padding: 0 8px;
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  color: #fff;
  box-shadow: 0 2px 8px rgba(0,0,0,0.2);
  backdrop-filter: blur(4px);
  border: 1px solid rgba(255,255,255,0.3);
  z-index: 2;
  font-size: 0.65rem;
  font-weight: 900;
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

.grid-tier-badge.gold {
  background: linear-gradient(135deg, #facc15 0%, #ca8a04 100%);
  color: #422006;
}

.grid-tier-badge.silver {
  background: linear-gradient(135deg, #cbd5e1 0%, #64748b 100%);
  color: #0f172a;
}

.grid-tier-badge.bronze {
  background: linear-gradient(135deg, #d97706 0%, #78350f 100%);
  color: #fff;
}

.grid-status-label {
  position: absolute;
  bottom: 8px;
  right: 8px;
  height: 24px;
  padding: 0 8px;
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  color: #fff;
  box-shadow: 0 2px 8px rgba(0,0,0,0.2);
  backdrop-filter: blur(4px);
  border: 1px solid rgba(255,255,255,0.3);
  z-index: 2;
  font-size: 0.65rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.02em;
}

.grid-status-label ion-icon {
  font-size: 16px;
}

.grid-status-label.halal { background: var(--hf-success-fill); }
.grid-status-label.muslim-friendly { background: var(--hf-primary-fill); }
.grid-status-label.syubhah { background: rgba(var(--ion-color-warning-rgb), 0.95); color: var(--ion-color-warning-contrast); }
.grid-status-label.haram { background: var(--hf-danger-fill); }

/* =========================================================
   Featured Gold Carousel Styles
   ========================================================= */

.featured-partners-container {
  padding: 4px 0 0 0;
  background: var(--ion-background-color);
  overflow: hidden;
}

@media (min-width: 768px) {
  .featured-partners-container {
    max-width: 100%;
    margin: 0;
  }
}

.featured-header {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 16px 8px;
}

.featured-header h2 {
  margin: 0;
  font-size: 0.8rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--ion-color-carrot);
}

.horizontal-scroller {
  display: flex;
  overflow-x: auto;
  scroll-behavior: smooth;
  -webkit-overflow-scrolling: touch;
  scroll-snap-type: x mandatory;
  gap: 12px;
  margin-bottom: 10px;
}

.featured-gold-wrapper {
  flex: 0 0 100%; /* Matches exactly the list card width (Container - 32px) */
  scroll-snap-align: center;
  padding: 0;
}

.featured-inner-card {  
  border: 1px solid rgba(202, 138, 4, 0.2) !important;
  background: var(--ion-card-background) !important;
}

.featured-grid-card {
  margin: 8px;
  width: calc(100% - 16px);
  aspect-ratio: 2 / 1;
}

/* Featured split inner grid layout */
.featured-grid-inner {
  display: flex;
  width: 100%;
  height: 100%;
  position: relative;
}

.featured-image-section {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background-color: #000;
}

.featured-bg-blur {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  filter: blur(12px) brightness(0.4);
  transform: scale(1.15); /* Prevents transparent blur margins */
  z-index: 1;
}

.featured-fg-image {
  position: relative;
  width: 100%;
  height: 100%;
  object-fit: cover;
  z-index: 2;
}

.featured-details-section {
  display: none; /* Hidden on mobile */
}

/* Badges for mobile view, placed over image */
.featured-image-section .grid-tier-badge,
.featured-image-section .grid-status-label {
  z-index: 3;
}

@media (min-width: 768px) {
  .featured-grid-card {
    width: calc(100% - 16px) !important;
    margin: 12px 8px !important;
    aspect-ratio: auto !important;
    height: 280px !important;
  }

  .featured-image-section {
    width: 42%;
    height: 100%;
  }

  .featured-fg-image {
    object-fit: contain; /* Contained on desktop to prevent packaging crop */
    padding: 12px;
  }

  .featured-details-section {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    width: 58%;
    height: 100%;
    padding: 24px;
    background: var(--ion-card-background, #1e1e1e);
    color: var(--ion-text-color, #ffffff);
    text-align: left;
    box-sizing: border-box;
    border-left: 1px solid rgba(var(--ion-color-dark-rgb), 0.08);
  }

  .mobile-only {
    display: none !important;
  }
}

/* Details Section Styling */
.details-header {
  display: flex;
  align-items: center;
  gap: 10px;
}

.status-badge-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 10px;
  border-radius: 20px;
  font-size: 0.7rem;
  font-weight: 700;
  text-transform: uppercase;
  color: #fff;
  box-shadow: 0 2px 4px rgba(0,0,0,0.1);
}

.status-badge-pill.halal { background: var(--hf-success-fill); }
.status-badge-pill.muslim-friendly { background: var(--hf-primary-fill); }
.status-badge-pill.syubhah { background: rgba(var(--ion-color-warning-rgb), 0.95); color: var(--ion-color-warning-contrast); }
.status-badge-pill.haram { background: var(--hf-danger-fill); }

.product-title {
  margin: 12px 0 6px 0;
  font-size: 1.25rem;
  font-weight: 800;
  color: var(--ion-text-color, #ffffff);
  line-height: 1.3;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.product-category {
  font-size: 0.85rem;
  color: var(--ion-color-carrot);
  font-weight: 600;
}

.product-meta {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-top: auto;
  padding-top: 12px;
  border-top: 1px solid rgba(var(--ion-color-dark-rgb), 0.08);
}

.meta-item {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 0.75rem;
  color: var(--ion-color-medium, #8e8e93);
}

.details-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 16px;
}

.official-partner-label {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 0.75rem;
  font-weight: 600;
  color: #ca8a04;
}

.action-link-btn {
  font-size: 0.8rem;
  font-weight: 700;
  color: var(--ion-color-carrot);
  text-transform: uppercase;
  letter-spacing: 0.05em;
  transition: transform 0.2s ease;
}

.featured-grid-card:hover .action-link-btn {
  transform: translateX(4px);
}

.no-scrollbar::-webkit-scrollbar {
  display: none;
}
.no-scrollbar {
  -ms-overflow-style: none;
  scrollbar-width: none;
}

.honeypot-card {
  position: absolute !important;
  width: 0px !important;
  height: 0px !important;
  opacity: 0 !important;
  pointer-events: none !important;
  z-index: -999 !important;
  overflow: hidden !important;
}

.honeypot-link {
  display: block;
  width: 1px;
  height: 1px;
  opacity: 0;
  pointer-events: none;
}
.category-emoji { margin-right: 6px; font-size: 1.1rem; }
</style>

<style>
/* Force readable text colors for tiered cards in dark mode */
.ion-palette-dark .modern-product-card[class*="tier-card-"] .name {
  color: #ffffff !important;
}

.ion-palette-dark .meta,
.ion-palette-dark .meta-dot {
  color: #d1d5db !important;
}

.discover-wrap { padding-top: 66px; }
.search-mode-switch { flex: 1; min-width: 0; display: flex; height: 44px; padding: 4px; box-sizing: border-box; border-radius: 22px; background: var(--ion-card-background, #fff); border: 1px solid rgba(0, 0, 0, 0.07); }
.search-mode-switch button { flex: 1; min-width: 0; border: 0; border-radius: 18px; background: transparent; color: var(--ion-color-medium); font: inherit; font-size: 14px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; cursor: pointer; }
.search-mode-switch { position: relative; }
.search-mode-switch button { position: relative; z-index: 1; }
.search-mode-switch button.active { background: transparent; color: #000; font-weight: 700; }
/* The orange highlight is its own element, so it glides between the two halves instead of jumping. */
.mode-pill { position: absolute; top: 4px; bottom: 4px; left: 4px; width: calc(50% - 4px); border-radius: 18px; background: var(--ion-color-carrot); transition: transform 0.28s cubic-bezier(0.4, 0, 0.2, 1), opacity 0.2s ease; will-change: transform; }
.mode-pill.right { transform: translateX(100%); }
.browse-page .header-main-actions .mode-pill { top: 0; bottom: 0; left: 0; width: 50%; border-radius: 999px; }
/* Discover shows underlined labels, not a pill: the pill waits there, invisible, and fades in sliding across when Browse opens. */
.discover-page .mode-pill { opacity: 0; }
/* Discover and Browse slide a little sideways while they cross-fade; the leaving one sits on top so nothing jumps. */
.mode-stage { position: relative; }
.mode-left-enter-active, .mode-left-leave-active, .mode-right-enter-active, .mode-right-leave-active { transition: opacity 0.26s ease, transform 0.26s cubic-bezier(0.4, 0, 0.2, 1); }
.mode-left-leave-active, .mode-right-leave-active { position: absolute; top: 0; left: 0; right: 0; pointer-events: none; }
.mode-left-enter-from, .mode-left-leave-to { opacity: 0; transform: translateX(-24px); }
.mode-right-enter-from, .mode-right-leave-to { opacity: 0; transform: translateX(24px); }
@media (prefers-reduced-motion: reduce) {
  .mode-pill, .mode-left-enter-active, .mode-left-leave-active, .mode-right-enter-active, .mode-right-leave-active { transition: none; }
}
/* Browse matches the Store header: round buttons and a pill of the same height. */
.browse-page .header-main-actions .classic-action-btn { height: 46px !important; min-height: 46px !important; max-height: 46px !important; width: 46px !important; min-width: 46px !important; max-width: 46px !important; --mode-radius: 50%; --box-shadow: 0 2px 10px rgba(0, 0, 0, 0.18); --padding-start: 0 !important; --padding-end: 0 !important; border-radius: 50%; }
.browse-page .header-main-actions .classic-action-btn ion-icon { font-size: 22px; color: var(--ion-color-dark); }
.browse-page .header-main-actions .search-mode-switch { height: 46px; padding: 0; border: 0; border-radius: 999px; box-shadow: 0 2px 10px rgba(0, 0, 0, 0.18); }
/* Same see-through background and blur as the round buttons beside it. */
.browse-page .header-main-actions .search-mode-switch { background: rgba(255, 255, 255, 0.65); border: 1px solid var(--card-border); backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px); }
.ion-palette-dark .browse-page .header-main-actions .search-mode-switch { background: rgba(20, 20, 22, 0.65); }
.browse-page .header-main-actions .search-mode-switch button { border-radius: 999px; font-size: 0.85rem; font-weight: 700; }
</style>

<!-- Not scoped on purpose: these reach into the Discover cards. While Discover is on screen the feed runs edge to edge under
     the controls, like TikTok: the title bar is gone, the Discover | Browse switch sits on the photo, the cards are square. -->
<style>
.discover-page ion-header .premium-header { display: none; }
/* Pro (no ad on top): the header floats over the photo, so the card runs under the status bar. With an ad strip the header keeps its place on black. */
.discover-page.discover-flush ion-header { position: absolute; top: 0; left: 0; right: 0; z-index: 5; background: transparent; --background: transparent; pointer-events: none; }
.discover-page:not(.discover-flush) ion-header { background: #000; --background: #000; }
.discover-page.discover-flush .header-main-actions { top: calc(var(--ion-safe-area-top, 0px) + 10px); }
.discover-page.discover-flush .post-head, .discover-page.discover-flush .ad-reel-head { top: calc(64px + var(--ion-safe-area-top, 0px)); }
.discover-page ion-header:not(:has(.house-ad-card, #ad-space-search)) { padding-top: var(--ion-safe-area-top, 0px); }
.discover-page ion-content { --padding-bottom: 0px !important; }
.discover-page .discover-shell { height: calc(100% - 56px - env(safe-area-inset-bottom, 0px)); }
.discover-page .discover-shell .discover-wrap { padding-top: 0; height: 100%; }
.discover-page .discover-shell .discover-feed { height: 100%; min-height: 0; padding: 0; }
.discover-page .feed-cell, .discover-page .feed-ad { padding-bottom: 0; }
.discover-page .post-card, .discover-page .ad-reel, .discover-page .feed-cell .reel-card, .discover-page .feed-cell .event-slide { border-radius: 0; }
.discover-page .post-head, .discover-page .ad-reel-head { top: 64px; }
/* Same row as Browse, mirrored: search on the left, Add on the right, and the Discover | Browse labels in the same two halves, so nothing jumps. */

.discover-page .search-mode-switch { flex: 1; min-width: 0; margin: 0; height: 44px; padding: 4px; background: transparent; border: 0; border-radius: 0; }
.discover-page .search-mode-switch button { flex: 1; padding: 0; border-radius: 0; background: transparent; color: rgba(255, 255, 255, 0.68); font-size: 17px; font-weight: 700; text-decoration: underline transparent 2px; text-underline-offset: 9px; }
.discover-page .search-mode-switch button.active { background: transparent; color: #fff; text-decoration-color: #fff; }
.discover-page .header-main-actions .classic-action-btn { --mode-bg: transparent; --background-hover: transparent; --background-activated: transparent; --color: #fff; border: 0; box-shadow: none; backdrop-filter: none; -webkit-backdrop-filter: none; }
.discover-page .header-main-actions .classic-action-btn ion-icon { color: #fff; font-size: 30px; width: 30px; height: 30px; min-width: 30px; filter: drop-shadow(0 1px 4px rgba(0, 0, 0, 0.7)); }
</style>

<!-- Browse wears the same top bar as Discover (no title bar; the pill and the round buttons stay as they were) so switching
     between the two does not jump. The page is light or dark here, so the colour follows the theme. -->
<style>
.discover-page { --imm-fg: #fff; }
.browse-page ion-header .premium-header { display: none; }
.browse-page ion-header:not(:has(.house-ad-card, #ad-space-search)) { padding-top: var(--ion-safe-area-top, 0px); }
</style>

<!-- The rectangle you saw is the browser's focus ring on the tab you last tapped. Hide it for touch and mouse; keyboard users still get one. -->
<style>
.search-mode-switch button:focus:not(:focus-visible),
.header-main-actions ion-button:focus:not(:focus-visible) { outline: none; }
.search-mode-switch button:focus-visible { outline-offset: 2px; border-radius: 6px; }
</style>

<style scoped>
.search-empty { text-align: center; padding: 16px 0; }
.search-empty ion-icon { display: block; margin: 0 auto 8px; font-size: 32px; opacity: 0.6; }
</style>
