<template>
  <ion-page :class="{ 'explore-nav': navActive }">
    <ion-header ref="exploreHeaderRef" class="explore-header" :class="{ 'is-native': isNative && !isAdFree, 'solid-bg': viewMode === 'list', 'house-ad-top': houseAdAtTop }">
      <!-- Native AdMob banner. When it fails and the house ad takes over,
           shrink the reserved 65px slot to just the status-bar inset so the
           house ad isn't pushed down by an empty gap. -->
      <div v-if="isNative && !isAdFree" id="ad-space-explore" :style="{ height: houseAdAtTop ? 'var(--ion-safe-area-top, 0px)' : '65px' }"></div>
      <ad-remove-line space-id="ad-space-explore" />
      <!-- Floating fallback banner in map mode; a flush banner-style one in
           list mode so the reserved ad slot never sits empty when the real
           banner fails to fill or drops out mid-session — list mode also
           gets recurring native cards woven into the feed (see the
           list-mode v-for below), but that doesn't cover this top slot. -->
      <HouseAdCard v-if="!isAdFree && viewMode === 'map' && (!isNative || failedAdSpaceId === 'ad-space-explore')" variant="floating" />
      <HouseAdCard v-if="!isAdFree && viewMode === 'list' && (!isNative || failedAdSpaceId === 'ad-space-explore')" variant="banner" />

      <ion-toolbar class="header-search-toolbar">
        <!-- Search & Add Row -->
        <!-- One row: search, Places | Events, filter, map/list. Each acts on the view that is showing. -->
        <div class="search-row-container" ref="searchRowRef">
          <div class="search-bar-wrapper" data-tour="explore-search" :class="{ 'nav-collapsed': navSearchCollapsed, 'with-switch': !navActive }">
            <!-- Navigation mode: the search bar becomes a round search button, like the two beside it -->
            <button
                v-if="navSearchCollapsed"
                type="button"
                class="nav-search-btn"
                :aria-label="$t('explore.placeholder')"
                @click="openNavSearch"
            >
              <ion-icon :icon="searchOutline" />
            </button>
            <ion-searchbar
                v-if="eventsMode"
                class="compact-searchbar"
                v-model="eventQuery"
                :debounce="200"
                :placeholder="$t('events.member.searchPlaceholder')"
                @ionBlur="onSearchBlur"
            />
            <ion-searchbar
                v-else
                class="compact-searchbar"
                v-model="searchQuery"
                @ionInput="onSearchInput"
                @ionFocus="isSearchFocused = true; preloadRecaptcha()"
                @ionBlur="onSearchBlur"
                @ionSearch="onSearchCommit"
                @keyup.enter.capture="onSearchCommit"
                :placeholder="$t('explore.placeholder')"
                :disabled="isGeocoding"
                show-clear-button="never"
                :style="isSearchBusy ? { '--icon-color': 'transparent' } : undefined"
            />
            <ion-spinner
                v-if="!eventsMode && isSearchBusy"
                name="crescent"
                color="carrot"
                class="search-spinner"
            />
            <div v-if="!eventsMode && !isSearchBusy" class="search-right-actions">
              <button
                  v-if="showGoButton"
                  type="button"
                  class="search-go-btn"
                  :aria-label="$t('explore.go')"
                  @click="onSearchCommit"
              >
                {{ $t('explore.go') }}
              </button>
              <button
                  v-if="searchQuery"
                  type="button"
                  class="search-clear-btn"
                  :aria-label="$t('common.clear')"
                  @click="clearSearch"
              >
                <ion-icon :icon="closeCircleOutline" />
              </button>
            </div>
          </div>

          <div v-if="!navActive && (navSearchCollapsed || !isSmallScreen)" class="explore-switch" role="tablist" :aria-label="$t('events.member.viewLabel')">
            <span class="mode-pill" :class="{ right: eventsMode }" aria-hidden="true"></span>
            <button type="button" role="tab" data-testid="switch-places" :aria-selected="!eventsMode" :class="{ active: !eventsMode }" @click="setEventsMode(false)">{{ $t('events.member.placesTab') }}</button>
            <button type="button" role="tab" data-testid="switch-events" :aria-selected="eventsMode" :class="{ active: eventsMode }" @click="setEventsMode(true)">{{ $t('events.member.chip') }}</button>
          </div>

          <div class="header-actions">
            <!-- Filter button: phones for places (desktop has them inline), every size for events -->
            <div v-if="isSmallScreen || eventsMode" class="filter-btn-wrapper">
              <ion-button
                  data-testid="explore-filter"
                  @click="eventsMode ? (eventFiltersOpen = true) : (isFilterModalOpen = true)"
                  class="header-btn filter-toggle-btn"
              >
                <ion-icon :icon="optionsOutline"/>
              </ion-button>
              <!-- Sibling of ion-button, not a child — ion-button clips its
                   own content to its rounded shape, which was cutting the
                   badge off instead of letting it float above the corner. -->
              <div v-if="filterBadge > 0" class="badge-count">{{ filterBadge }}</div>
            </div>

            <ion-button
                @click="viewMode = viewMode === 'map' ? 'list' : 'map'"
                class="header-btn"
                data-tour="explore-view"
            >
              <ion-icon :icon="viewMode === 'map' ? listOutline : mapOutline"/>
            </ion-button>

          </div>

          <!-- Autocomplete suggestions — purely local (search_locations RPC
               against our own DB), no Google Places involved. Selecting one
               fills the exact name and runs the normal committed search.
               Teleported to <body>: ion-toolbar applies `contain: content`
               (a Stencil/Ionic rendering-perf optimization), which hard-clips
               painting at the toolbar's own box edge regardless of z-index,
               overflow, or any CSS override — confirmed by disabling every
               containment/overflow/clip property on the whole ancestor chain
               and even maxing z-index, none of which stopped rows past the
               first from being sliced off exactly at the toolbar's bottom
               edge. Rendering outside that subtree entirely is the only
               reliable fix (verified live in the browser). -->
          <Teleport to="body">
            <div
                v-if="showSuggestions && !eventsMode"
                class="search-suggestions"
                :style="{ top: suggestionsPos.top + 'px', left: suggestionsPos.left + 'px', width: suggestionsPos.width + 'px' }"
            >
              <button
                  v-for="s in enrichedSuggestions"
                  :key="s.id"
                  type="button"
                  class="suggestion-row"
                  @mousedown.prevent="selectSuggestion(s)"
              >
                <img
                    v-if="s.iconInfo.kind === 'image'"
                    :src="(s.iconInfo as any).src"
                    class="suggestion-icon suggestion-icon-img"
                    alt=""
                />
                <ion-icon v-else :icon="(s.iconInfo as any).icon" class="suggestion-icon" />
                <span class="suggestion-text">
                  <span class="suggestion-name">{{ s.name }}</span>
                  <span v-if="s.address" class="suggestion-address">{{ s.address }}</span>
                </span>
              </button>
            </div>
          </Teleport>
        </div>

        <div v-if="eventsMode" class="event-ranges mode-enter">
          <button v-for="r in eventRanges" :key="r.id" type="button" :data-testid="'range-' + r.id" :aria-pressed="eventRange === r.id" :class="{ active: eventRange === r.id }" @click="eventRange = r.id">{{ $t(r.label) }}</button>
        </div>

        <!-- Quick Filters Bar (Mobile Only) -->
        <div
          v-if="isSmallScreen && !eventsMode && !loadingCategories && visibleCategories.length > 0"
          class="quick-filters-bar mode-enter"
          :class="{ 'nav-collapsed': navActive }"
          :style="{ transformOrigin: quickBarOrigin }"
        >
          <div class="quick-filters-scroll">
            <ion-chip
              v-for="cat in visibleCategories.slice(0, 4)"
              :key="'quick-' + cat.id"
              class="quick-filter-chip"
              :class="{ active: activeCategoryIds.includes(cat.id) }"
              :style="{
                '--cat-color': cat.color || 'var(--ion-color-carrot)',
                '--cat-bg': activeCategoryIds.includes(cat.id) ? (cat.color || 'var(--ion-color-carrot)') : hexToRgba(cat.color || 'var(--ion-color-carrot)', 0.15)
              }"
              @click="toggleCategory(cat)"
            >
              <img v-if="categoryImageMap[cat.name]" :src="categoryImageMap[cat.name]" class="category-image" :alt="cat.name" />
              <ion-icon v-else-if="categoryIconMap[cat.name]" :icon="categoryIconMap[cat.name]" class="category-icon" />
              <ion-label>{{ placeTypeLabel(cat.name) }}</ion-label>
            </ion-chip>
            <ion-chip
              class="quick-filter-chip"
              :class="{ active: hasOfferFilter }"
              :style="{ '--cat-color': 'var(--ion-color-carrot)', '--cat-bg': hasOfferFilter ? 'var(--ion-color-carrot)' : 'rgba(255, 122, 0, 0.15)' }"
              @click="hasOfferFilter = !hasOfferFilter"
            >
              <ion-icon :icon="ticketOutline" class="category-icon" />
              <ion-label>{{ $t('explore.discountChip') }}</ion-label>
            </ion-chip>
            <ion-chip
              class="quick-filter-chip more-chip"
              @click="isFilterModalOpen = true"
            >
              <ion-label>{{ $t('explore.moreFilters') }}</ion-label>
            </ion-chip>
          </div>
        </div>

        <!-- Desktop Filters (Inline) -->
        <template v-if="!isSmallScreen && !eventsMode">
          <!-- Category bar row -->
          <div class="category-bar-row mode-enter">
            <div v-show="!loadingCategories" class="category-bar scrollable" ref="desktopCategoryBar">
              
              <ion-chip
                  v-if="activeTag && !isCampusTagSelected"
                  class="modern-category-chip active"
                  style="--cat-color: var(--ion-color-tertiary); --cat-bg: var(--ion-color-tertiary);"
                  @click="activeTag = null; focusedPlaceId = null"
              >
                <ion-icon :icon="pricetagOutline" class="category-icon" />
                <ion-label style="text-transform: capitalize">{{ activeTag }}</ion-label>
                <ion-icon :icon="closeCircleOutline" style="margin-left: 4px; font-size: 16px;" />
              </ion-chip>

              <ion-chip
                  v-for="cat in visibleCategories"
                  :key="cat.id"
                  class="modern-category-chip"
                  :class="{ active: activeCategoryIds.includes(cat.id) }"
                  :style="{ 
                    '--cat-color': cat.color || 'var(--ion-color-carrot)',
                    '--cat-bg': activeCategoryIds.includes(cat.id) ? (cat.color || 'var(--ion-color-carrot)') : 'transparent'
                  }"
                  @click="toggleCategory(cat)"
              >
                <img v-if="categoryImageMap[cat.name]" :src="categoryImageMap[cat.name]" class="category-image" :alt="cat.name" />
                <ion-icon v-else-if="categoryIconMap[cat.name]" :icon="categoryIconMap[cat.name]" class="category-icon" />
                <ion-label>{{ placeTypeLabel(cat.name) }}</ion-label>
              </ion-chip>

              <ion-chip
                  class="modern-category-chip"
                  :class="{ active: hasDeliveryFilter }"
                  :style="{
                    '--cat-color': 'var(--ion-color-carrot)',
                    '--cat-bg': hasDeliveryFilter ? 'var(--ion-color-carrot)' : 'transparent'
                  }"
                  @click="hasDeliveryFilter = !hasDeliveryFilter"
              >
                <ion-icon :icon="bicycleOutline" class="category-icon" />
                <ion-label>{{ $t('explore.deliveryFilter') }}</ion-label>
              </ion-chip>

              <ion-chip
                  class="modern-category-chip"
                  :class="{ active: hasOfferFilter }"
                  :style="{
                    '--cat-color': 'var(--ion-color-carrot)',
                    '--cat-bg': hasOfferFilter ? 'var(--ion-color-carrot)' : 'transparent'
                  }"
                  @click="hasOfferFilter = !hasOfferFilter"
              >
                <ion-icon :icon="ticketOutline" class="category-icon" />
                <ion-label>{{ $t('explore.discountFilter') }}</ion-label>
              </ion-chip>

            </div>

            <ion-chip
                v-if="activeCategoryIds.length || activeTag || hasDeliveryFilter || hasOfferFilter || hasPartnerFilter"
                class="clear-chip floating-clear"
                @click="activeCategoryIds = []; activeTag = null; hasDeliveryFilter = false; hasOfferFilter = false; hasPartnerFilter = false; focusedPlaceId = null"
            >
              <ion-icon :icon="closeCircleOutline" style="margin-right: 4px; font-size: 16px;" />
              {{ $t('common.clear') }}
            </ion-chip>

            <!-- Skeleton placeholder -->
            <div v-if="loadingCategories" class="category-skeletons" style="display: flex; gap: 10px;">
              <ion-skeleton-text animated style="width:110px; height:36px; border-radius:100px; margin: 0;"/>
              <ion-skeleton-text animated style="width:85px; height:36px; border-radius:100px; margin: 0;"/>
              <ion-skeleton-text animated style="width:120px; height:36px; border-radius:100px; margin: 0;"/>
              <ion-skeleton-text animated style="width:90px; height:36px; border-radius:100px; margin: 0;"/>
            </div>
          </div>

          <!-- Campus + government partner row -->
          <div v-if="campusPartners.length > 0 || govPartnerCategories.length > 0" class="campus-bar-row">
            <div class="category-bar">
              <!-- Campus Filter Buttons -->
              <div
                  v-for="campus in campusPartners"
                  :key="campus.id"
                  class="campus-filter-wrapper"
              >
                <div class="special-promo-tag">{{ $t('explore.specialPromo') }}</div>
                <ion-chip
                    class="modern-category-chip campus-chip"
                    :class="{ active: activeTag === campus.slug }"
                    style="--cat-color: var(--ion-color-tertiary); --cat-bg: var(--ion-color-tertiary);"
                    @click="activeTag = (activeTag === campus.slug ? null : campus.slug); focusedPlaceId = null"
                >
                  <ion-icon :icon="school" class="category-icon" />
                  <ion-label>{{ $t('explore.campusFilter', { name: campus.slug.toUpperCase() }) }}</ion-label>
                </ion-chip>
              </div>

              <!-- Government partner filters (in the filter sheet on small screens) -->
              <div
                  v-for="cat in govPartnerCategories"
                  :key="cat.id"
                  class="campus-filter-wrapper"
              >
                <ion-chip
                    class="modern-category-chip campus-chip"
                    :class="{ active: activeCategoryIds.includes(cat.id) }"
                    style="--cat-color: var(--ion-color-tertiary); --cat-bg: var(--ion-color-tertiary);"
                    @click="toggleCategory(cat)"
                >
                  <img v-if="categoryImageMap[cat.name]" :src="categoryImageMap[cat.name]" class="category-image" :alt="cat.name" />
                  <ion-icon v-else-if="categoryIconMap[cat.name]" :icon="categoryIconMap[cat.name]" class="category-icon" />
                  <ion-label>{{ placeTypeLabel(cat.name) }}</ion-label>
                </ion-chip>
              </div>
            </div>
          </div>
        </template>
      </ion-toolbar>
    </ion-header>

    <div
        style="position: fixed; inset: 0; z-index: 0;"
    >
      <div id="map" :class="{ 'map-dimmed': viewMode === 'list' }" style="height: 100%; width: 100%;"></div>

      <!-- Map is always present, hidden when loading -->
      <ion-skeleton-text
          v-show="loading"
          animated
          class="map-overlay"
      />

      <!-- Skeleton overlay -->
      <ion-skeleton-text
          v-show="loading"
          animated
          style="height:100%;width:100%;border-radius:0;position:absolute;top:0;left:0;z-index:0;"
      />
    </div>

    <!-- Map failed to load or timed out (map view only; list view has its own banner) -->
    <div v-if="mapLoadFailed && viewMode === 'map'" class="map-load-error" role="alert">
      <p>{{ $t('explore.mapLoadFailed') }}</p>
      <ion-button size="small" color="carrot" @click="retryMap">{{ $t('explore.mapRetry') }}</ion-button>
    </div>

    <!-- 4. List View Overlay -->
    <transition name="fade-slide">
      <div v-if="viewMode === 'list' && !eventsMode" class="list-view-overlay" :style="{ paddingTop: listPaddingTop }">
        <div class="list-container">
          <div v-if="mapLoadFailed" class="map-load-error inline" role="alert">
            <p>{{ $t('explore.mapLoadFailed') }}</p>
            <ion-button size="small" color="carrot" @click="retryMap">{{ $t('explore.mapRetry') }}</ion-button>
          </div>
          <div v-if="!isSmallScreen" class="list-header">
            <div class="list-sort-container">
              <ion-button
                  class="sort-btn-simple"
                  fill="clear"
                  id="sort-trigger-explore"
              >
                <ion-icon :icon="sortIcon" slot="start" />
                <ion-label>{{ sortLabel }}</ion-label>
                <ion-icon :icon="chevronDownOutline" slot="end" style="font-size: 12px; margin-left: 4px;" />
              </ion-button>
              
              <ion-popover trigger="sort-trigger-explore" trigger-action="click" :dismiss-on-select="true" class="width-190">
                <ion-list lines="none">
                  <ion-item button :detail="false" @click="sortBy = 'nearest'">
                    <ion-icon :icon="locationOutline" slot="start" />
                    <ion-label>{{ $t('search.sortNearest') }}</ion-label>
                    <ion-icon v-if="sortBy === 'nearest'" :icon="checkmarkCircle" slot="end" color="success" style="font-size: 14px;" />
                  </ion-item>
                  
                  <ion-item button :detail="false" @click="sortBy = 'recent'">
                    <ion-icon :icon="timeOutline" slot="start" />
                    <ion-label>{{ $t('search.sortRecent') }}</ion-label>
                    <ion-icon v-if="sortBy === 'recent'" :icon="checkmarkCircle" slot="end" color="success" style="font-size: 14px;" />
                  </ion-item>
                  
                  <ion-item button :detail="false" @click="sortBy = 'trending'">
                    <ion-icon :icon="trendingUpOutline" slot="start" />
                    <ion-label>{{ $t('search.sortTrending') }}</ion-label>
                    <ion-icon v-if="sortBy === 'trending'" :icon="checkmarkCircle" slot="end" color="success" style="font-size: 14px;" />
                  </ion-item>

                  <ion-item button :detail="false" @click="sortBy = 'popular'">
                    <ion-icon :icon="flameOutline" slot="start" />
                    <ion-label>{{ $t('search.sortViews') }}</ion-label>
                    <ion-icon v-if="sortBy === 'popular'" :icon="checkmarkCircle" slot="end" color="success" style="font-size: 14px;" />
                  </ion-item>

                  <ion-item v-if="canShowForYouSort" button :detail="false" @click="sortBy = 'for_you'">
                    <ion-icon :icon="sparklesOutline" slot="start" />
                    <ion-label>{{ $t('search.sortForYou') }}</ion-label>
                    <ion-icon v-if="sortBy === 'for_you'" :icon="checkmarkCircle" slot="end" color="success" style="font-size: 14px;" />
                  </ion-item>
                </ion-list>
              </ion-popover>
            </div>
          </div>
          
          <div class="vertical-cards-stack">
            <!-- 🔒 For You (Non-Pro Gate) -->
            <template v-if="showForYouGate && viewMode === 'list'">
              <ion-card class="for-you-info">
                <ion-card-content>
                  <div class="for-you-row">
                    <ion-icon :icon="sparklesOutline" size="large" color="carrot" class="for-you-icon" />
                    <div>
                      <strong>{{ $t('explore.forYou.title') }}</strong>
                      <p>{{ $t('explore.forYou.gateDesc') }}</p>
                    </div>
                  </div>
                  <ion-button color="carrot" size="small" expand="block">
                    {{ $t('explore.forYou.upgrade') }}
                  </ion-button>
                </ion-card-content>
              </ion-card>
            </template>

            <!-- ✨ For You Explanation (Pro Users) -->
            <ion-card
                v-if="showForYouInfo && !hideForYouInfo && viewMode === 'list'"
                class="for-you-info"
            >
              <ion-card-content>
                <div class="for-you-row">
                  <ion-icon :icon="sparklesOutline" size="large" color="carrot" class="for-you-icon" />
                  <div>
                    <strong>{{ $t('explore.forYou.title') }}</strong>
                    <p class="for-you-desc">
                      {{ $t('ui.explore.becauseYouLoveToFind') }}
                      <span v-if="forYouCategories.length > 0" class="factor-values">{{ forYouCategories.join(', ') }}</span>
                      <span v-else>{{ $t('ui.explore.placesBasedOnYourActivity') }}</span>
                    </p>

                    <!-- Learning message when no factors yet -->
                    <p
                        v-if="forYouCategories.length === 0 && forYouSearchTerms.length === 0 && forYouTags.length === 0"
                        style="margin-top:6px; font-size:12px; color:var(--ion-color-medium);"
                    >
                      {{ $t('explore.forYou.learningMsg') }}
                    </p>
                  </div>
                </div>
                <ion-button fill="clear" size="small" @click="dismissForYouInfo">
                  {{ $t('search.gotIt') }}
                </ion-button>
              </ion-card-content>
            </ion-card>

            <!-- Skeleton list while loading. See the map-mode skeleton above
                 for why every line here zeroes ion-skeleton-text's default
                 4px margins explicitly. -->
            <template v-if="loadingPlaces">
              <div v-for="n in 5" :key="'skeleton-list-' + n" class="modern-location-card list-mode-card place-card">
                <div class="card-inner">
                  <div class="card-image-section">
                    <ion-skeleton-text animated style="width:100%; height:100%; border-radius:10px; margin:0;" />
                  </div>
                  <div class="card-info-section">
                    <div class="info-top">
                      <ion-skeleton-text animated style="width:75%; height:18px; margin:0 0 8px;" />
                      <div class="metas">
                        <ion-skeleton-text animated style="width:36px; height:12px; margin:0;" />
                        <ion-skeleton-text animated style="width:44px; height:12px; margin:0;" />
                        <ion-skeleton-text animated style="width:40px; height:12px; margin:0;" />
                      </div>
                      <div class="card-tags-row" style="margin:8px 0 0;">
                        <ion-skeleton-text animated style="width:50px; height:18px; border-radius:6px; margin:0;" />
                        <ion-skeleton-text animated style="width:60px; height:18px; border-radius:6px; margin:0;" />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </template>

            <!-- Featured slot (index 0) gets its own subtle crossfade, keyed
                 by place id, so the periodic/tab-switch rotation swap
                 doesn't just snap to new content — the rest of the list
                 below renders plainly, unaffected. No `mode="out-in"`: that
                 fully faded the old card out (and briefly showed nothing)
                 before fading the new one in. Simultaneous fade instead —
                 the leaving card is pulled out of flow (position: absolute)
                 so it overlaps the incoming one instead of leaving a gap. -->
            <div v-reveal class="featured-fade-wrapper">
            <Transition name="featured-fade">
              <div
                v-if="listLocations[0]"
                :key="listLocations[0].id"
                class="modern-location-card list-mode-card place-card"
                :class="['tier-' + String(listLocations[0].partner_tier || 'basic').toLowerCase()]"
                @click="goToDetail(listLocations[0].id)"
              >
                <div class="card-inner">
                  <div class="card-image-section" :class="{ 'brand-image': listLocations[0].partner_tier && listLocations[0].image }" :style="brandImageStyle(listLocations[0])">
                    <img
                      loading="lazy"
                      decoding="async"
                      fetchpriority="low"
                      :src="getPlaceCardImage(listLocations[0].image) || PLACEHOLDER"
                      :alt="listLocations[0].name"
                      @error="onImageError"
                    />
                    <!-- Floating Open/Closed Status Pill -->
                    <div v-if="listLocations[0].opening_hours" :class="['floating-status-pill', 'bottom-left', isOpenNow(listLocations[0]) ? 'open' : 'closed']">
                      <ion-icon :icon="timeOutline" style="font-size: 14px;" />
                      <span>{{ isOpenNow(listLocations[0]) ? $t('ui.explore.open') : $t('ui.explore.closed') }}</span>
                    </div>
                    <div v-if="listLocations[0].partner_tier" class="floating-tier-badge">
                      <div :class="['tier-pill', listLocations[0].partner_tier.toLowerCase()]">
                        <ion-icon :icon="sparkles" />
                        <span>{{ listLocations[0].partner_tier.toUpperCase() }}</span>
                      </div>
                    </div>
                  </div>
                  <div class="card-info-section" :class="{ 'has-offer': hasOffer(listLocations[0].id) }">
                    <!-- Discount code tab: top-right corner, so it adds no line to the fixed-height card -->
                    <div v-if="hasOffer(listLocations[0].id)" class="corner-offer-tab"><ion-icon :icon="ticketOutline" /><span>{{ $t('explore.discountTag') }}</span></div>
                    <div class="info-top">
                      <h5 class="title-text">
                        {{ listLocations[0].name }}
                        <ion-icon v-if="listLocations[0].partner_tier" :icon="checkmarkCircle" class="verified-badge" />
                        <ion-icon v-else-if="listLocations[0].is_claimed" :icon="checkmarkCircle" class="claimed-badge" />
                      </h5>
                      <div class="metas">
                        <span class="meta type-badge">{{ listLocations[0].type }}</span>

                        <span class="meta"><ion-icon :icon="eyeOutline" style="font-size: 14px; vertical-align: middle;" /> {{ listLocations[0].view_count || 0 }}</span>

                        <span class="meta">
                          <ion-icon :icon="calendarOutline" style="font-size: 14px; vertical-align: middle;" />
                          {{ listLocations[0].createdFromNow }}
                        </span>

                        <span v-if="userLocation && (listLocations[0] as any).distance !== undefined" class="distance">
                        <ion-icon :icon="locationOutline" style="font-size: 0.85rem; vertical-align: middle; margin-top: -2px;" /> {{ formatKm((listLocations[0] as any).distance) }} {{ $t('ui.explore.km') }}
                        </span>
                      </div>


                      <!-- Tags section (capped so it fits the device width) -->
                      <div v-if="listLocations[0].tags && listLocations[0].tags.length > 0" class="card-tags-row">
                        <span
                          v-for="t in visibleTags(listLocations[0].tags)"
                          :key="t"
                          class="card-tag"
                          :class="{ highlight: t.toLowerCase() === activeTag?.toLowerCase() }"
                        >
                          #{{ t }}
                        </span>
                        <span v-if="extraTagsCount(listLocations[0].tags) > 0" class="card-tag more-tags">
                          +{{ extraTagsCount(listLocations[0].tags) }}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div v-if="['gold', 'silver'].includes(String(listLocations[0].partner_tier || '').toLowerCase())" class="premium-flare"></div>
                </div>
              </div>
            </Transition>
            </div>

            <template v-for="(place, placeIndex) in listLocations.slice(1)" :key="place.id">
            <div
              v-reveal
              class="modern-location-card list-mode-card place-card"
              :class="['tier-' + String(place.partner_tier || 'basic').toLowerCase()]"
              @click="goToDetail(place.id)"
            >
              <div class="card-inner">
                <div class="card-image-section" :class="{ 'brand-image': place.partner_tier && place.image }" :style="brandImageStyle(place)">
                  <img
                    loading="lazy"
                    decoding="async"
                    fetchpriority="low"
                    :src="getPlaceCardImage(place.image) || PLACEHOLDER"
                    :alt="place.name"
                    @error="onImageError"
                  />
                  <!-- Floating Open/Closed Status Pill -->
                  <div v-if="place.opening_hours" :class="['floating-status-pill', 'bottom-left', isOpenNow(place) ? 'open' : 'closed']">
                    <ion-icon :icon="timeOutline" style="font-size: 14px;" />
                    <span>{{ isOpenNow(place) ? $t('ui.explore.open') : $t('ui.explore.closed') }}</span>
                  </div>
                  <div v-if="place.partner_tier" class="floating-tier-badge">
                    <div :class="['tier-pill', place.partner_tier.toLowerCase()]">
                      <ion-icon :icon="sparkles" />
                      <span>{{ place.partner_tier.toUpperCase() }}</span>
                    </div>
                  </div>
                </div>
                <div class="card-info-section" :class="{ 'has-offer': hasOffer(place.id) }">
                  <!-- Discount code tab: top-right corner, so it adds no line to the fixed-height card -->
                  <div v-if="hasOffer(place.id)" class="corner-offer-tab"><ion-icon :icon="ticketOutline" /><span>{{ $t('explore.discountTag') }}</span></div>
                  <div class="info-top">
                    <h5 class="title-text">
                      {{ place.name }}
                      <ion-icon v-if="place.partner_tier" :icon="checkmarkCircle" class="verified-badge" />
                      <ion-icon v-else-if="place.is_claimed" :icon="checkmarkCircle" class="claimed-badge" />
                    </h5>
                    <div class="metas">
                      <span class="meta type-badge">{{ placeTypeLabel(place.type) }}</span>

                      <span class="meta"><ion-icon :icon="eyeOutline" style="font-size: 14px; vertical-align: middle;" /> {{ place.view_count || 0 }}</span>

                      <span class="meta">
                        <ion-icon :icon="calendarOutline" style="font-size: 14px; vertical-align: middle;" />
                        {{ place.createdFromNow }}
                      </span>

                      <span v-if="userLocation && (place as any).distance !== undefined" class="distance">
                      <ion-icon :icon="locationOutline" style="font-size: 0.85rem; vertical-align: middle; margin-top: -2px;" /> {{ formatKm((place as any).distance) }} {{ $t('ui.explore.km') }}
                      </span>
                    </div>


                    <!-- Tags section (capped so it fits the device width) -->
                    <div v-if="place.tags && place.tags.length > 0" class="card-tags-row">
                      <span
                        v-for="t in visibleTags(place.tags)"
                        :key="t"
                        class="card-tag"
                        :class="{ highlight: t.toLowerCase() === activeTag?.toLowerCase() }"
                      >
                        #{{ t }}
                      </span>
                      <span v-if="extraTagsCount(place.tags) > 0" class="card-tag more-tags">
                        +{{ extraTagsCount(place.tags) }}
                      </span>
                    </div>
                  </div>
                </div>
                <div v-if="['gold', 'silver'].includes(String(place.partner_tier || '').toLowerCase())" class="premium-flare"></div>
              </div>
            </div>

            <!-- Recurring native sponsored card, woven into the location
                 list every HOUSE_AD_NATIVE_INTERVAL places. -->
            <HouseAdNativeCard
                v-if="!isAdFree && (placeIndex + 1) % HOUSE_AD_NATIVE_INTERVAL === 0"
                mode="location"
                pro-turns
                :slot="Math.floor(placeIndex / HOUSE_AD_NATIVE_INTERVAL)"
            />
            </template>

            <div v-if="boundsFilteredLocations.length === 0 && !loading" class="empty-state">
              <ion-icon :icon="informationCircleOutline" />
              <p>{{ $t('explore.noResults') }}</p>
            </div>

            <!-- Infinite Scroll Sentinel -->
            <div 
              v-if="listLocations.length < boundsFilteredLocations.length" 
              ref="infiniteSentinel" 
              class="infinite-scroll-sentinel"
            >
              <ion-spinner name="bubbles" color="carrot" />
              <span class="loading-text">{{ $t('explore.loadingMoreLocations') || $t('ui.explore.loadingMoreLocations') }}</span>
            </div>
          </div>
        </div>
      </div>
    </transition>

    <!-- 5. Floating UI (Locate Me & Add) -->
    <div class="map-floating-actions" :class="{ 'list-mode': viewMode === 'list' }">
      <ion-button v-if="isLoggedIn && !eventsMode" class="floating-action-btn add-place-btn" color="carrot" @click="goToAddPlace">
        <ion-icon :icon="addOutline" />
      </ion-button>
      <!-- Events: managers of a verified community add an event from here -->
      <ion-button v-if="eventsMode && viewMode === 'map' && eventCommunities.length" class="floating-action-btn add-place-btn" color="carrot" data-testid="explore-add-event" :aria-label="$t('events.member.addEvent')" @click="addEvent">
        <ion-icon :icon="addOutline" />
      </ion-button>
      
      <!-- Navigation mode: pick the map icon -->
      <transition name="nav-avatar-pop">
        <div v-if="navActive" class="nav-avatar-picker-anchor">
          <transition name="nav-avatar-tray">
            <div v-if="showAvatarPicker" class="nav-avatar-tray" role="dialog" :aria-label="$t('explore.navIconTitle')">
              <div class="nav-avatar-tray-title">{{ $t('explore.navIconTitle') }}</div>
              <div class="nav-avatar-grid">
                <button
                  v-for="opt in navAvatarOptions"
                  :key="opt.id"
                  type="button"
                  class="nav-avatar-option"
                  :class="{ selected: nav.avatarId.value === opt.id }"
                  :aria-pressed="nav.avatarId.value === opt.id"
                  @click="chooseNavAvatar(opt.id)"
                >
                  <span class="nav-avatar-preview" v-html="opt.svg" />
                  <span class="nav-avatar-label">{{ $t(`explore.navIcon.${opt.id}`) }}</span>
                </button>
              </div>
            </div>
          </transition>
          <ion-button
            class="floating-action-btn nav-avatar-btn"
            :aria-label="$t('explore.navIconTitle')"
            :aria-expanded="showAvatarPicker"
            @click="showAvatarPicker = !showAvatarPicker"
          >
            <span class="nav-avatar-btn-icon" v-html="currentNavAvatarSvg" />
          </ion-button>
        </div>
      </transition>

      <ion-button
        v-if="viewMode === 'map' && eventsMode"
        class="floating-action-btn locate-me-btn"
        data-testid="explore-events-locate"
        color="carrot"
        :aria-label="$t('explore.userLocationTitle')"
        @click="locateInEvents"
      >
        <ion-icon :icon="navigateCircleOutline" />
      </ion-button>
      <ion-button
        v-if="viewMode === 'map' && !eventsMode"
        class="floating-action-btn locate-me-btn"
        data-tour="explore-locate"
        :class="{ following: followUser, navigating: navActive }"
        color="carrot"
        :aria-label="navActive ? $t('explore.navModeExit') : followUser ? $t('explore.navModeStart') : $t('explore.userLocationTitle')"
        @click="centerOnUser"
      >
        <ion-icon :icon="navActive ? navigate : followUser ? navigateCircle : navigateCircleOutline" />
      </ion-button>
    </div>

    <transition name="nav-mode-pill">
      <div v-if="navPillTop !== null" class="nav-mode-pill" :style="{ top: navPillTop + 'px', left: navPillLeft + 'px', maxWidth: navPillMaxW + 'px' }" role="status">
        <ion-icon :icon="navigate" />
        <span>{{ $t('explore.navModeSwitching') }}</span>
      </div>
    </transition>

    <!-- Events mode: day-grouped list over the map (pins are drawn by useExploreEvents) -->
    <ExploreEventsSheet
      v-if="eventsMode && !navActive"
      :key="viewMode"
      :events="exploreEvents"
      :loading="eventsLoading"
      :failed="eventsFailed"
      :filtered="eventRange !== 'all' || !!eventQuery || eventFilterCount > 0"
      :full="viewMode === 'list'"
      :focus="focusEventPin"
      :distance-to="eventDistanceKm"
      :style="viewMode === 'list' ? { paddingTop: listPaddingTop } : undefined"
      @all="resetEvents"
    />
    <EventFiltersModal
      :is-open="eventFiltersOpen" :filters="eventFilters" :count="exploreEvents.length" :categories="eventCategories"
      @change="eventFilters = $event" @reset="eventFilters = noEventFilters()" @dismiss="eventFiltersOpen = false"
    />

    <!-- 6. Bottom Results Slider (Map Only) -->
    <div 
      v-if="viewMode === 'map' && !eventsMode && (boundsFilteredLocations.length > 0 || !locationAttemptFinished || loadingPlaces || isSearchBusy)"
      class="floating-results-bar"
    >
      <!-- Locating Status Badge (Floating above cards) -->
      <div v-if="!locationAttemptFinished" class="locating-status-badge">
        <div class="pulse-dot"></div>
        <span>{{ $t('explore.locating') }}</span>
      </div>
      <div v-else-if="isSearchBusy" class="locating-status-badge">
        <div class="pulse-dot"></div>
        <span>{{ $t('explore.searching') }}</span>
      </div>

      <div 
        ref="contentRef" 
        class="horizontal-scroll-wrapper"
        @scroll.passive="onStripScroll"
        @touchstart="isUserScrollingList = true"
        @touchend="isUserScrollingList = false"
        @mousedown="isUserScrollingList = true"
        @mouseup="isUserScrollingList = false"
        @mouseleave="isUserScrollingList = false"
      >
        <div class="cards-track">
          <!-- Skeleton list while locating OR loading data. ion-skeleton-text
               has a default 4px top/bottom margin unless zeroed — left in
               place, the stacked lines silently added up to more than the
               fixed --explore-card-height (160px) and got clipped by this
               card's own overflow:hidden. Every line below sets margin:0
               explicitly and mirrors the real card's actual single-row
               metas layout instead of an extra fake line. -->
          <!-- Places already loaded are shown without waiting for the first GPS
               fix (which can take seconds on a fresh install); they re-sort
               when it arrives. -->
          <template v-if="loadingPlaces || (!locationAttemptFinished && !visibleMapLocations.length)">
            <div v-for="n in 5" :key="'skeleton-map-' + n" class="modern-location-card">
              <div class="card-inner">
                <div class="card-image-section">
                  <ion-skeleton-text
                      animated
                      style="width:100%; height:100%; margin:0;"
                  />
                </div>
                <div class="card-info-section">
                  <div class="info-top">
                    <ion-skeleton-text animated style="width:80%; height:18px; margin:0 0 8px;" />
                    <div class="metas">
                      <ion-skeleton-text animated style="width:36px; height:12px; margin:0;" />
                      <ion-skeleton-text animated style="width:52px; height:12px; margin:0;" />
                      <ion-skeleton-text animated style="width:44px; height:12px; margin:0;" />
                    </div>
                  </div>
                  <div class="info-actions">
                    <div class="action-row" style="margin:0;">
                      <ion-skeleton-text animated style="width:32px; height:32px; border-radius:50%; margin:0;" />
                      <ion-skeleton-text animated style="width:32px; height:32px; border-radius:50%; margin:0;" />
                      <ion-skeleton-text animated style="width:64px; height:30px; border-radius:16px; margin:0;" />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </template>

          <!-- Real data after loaded -->
          <template v-else>
            <!-- Featured slot (first card in the horizontal scroll) gets its
                 own crossfade wrapper, same as the list view — otherwise the
                 rotation (10s timer or tab-switch) just hard-cuts the
                 leftmost card's content, which is the default map view most
                 visits actually see. Wrapped in a sized, positioned slot
                 (.featured-map-slot) since it's no longer a direct flex
                 child of .cards-track, so it needs to hold that spot in the
                 horizontal scroll itself. -->
            <div v-reveal class="featured-fade-wrapper featured-map-slot">
            <Transition name="featured-fade">
              <div
                  v-if="visibleMapLocations[0]"
                  :key="visibleMapLocations[0].id"
                  :data-id="visibleMapLocations[0].id"
                  :ref="setCardRef(visibleMapLocations[0].id)"
                  :class="[
                    'modern-location-card',
                    'place-card',
                    'featured-map-card',
                    { 'active-card': selectedPlace?.id === visibleMapLocations[0].id },
                    visibleMapLocations[0].partner_tier ? 'tier-' + visibleMapLocations[0].partner_tier.toLowerCase() : ''
                  ]"
                  @click="selectPlace(visibleMapLocations[0])"
              >
                <div class="card-inner">
                  <div class="card-image-section" :class="{ 'brand-image': visibleMapLocations[0].partner_tier && visibleMapLocations[0].image }" :style="brandImageStyle(visibleMapLocations[0])">
                    <img
                        loading="lazy"
                        decoding="async"
                        fetchpriority="low"
                        :src="leadPhoto(getPlaceCardImage(visibleMapLocations[0].image) || PLACEHOLDER)"
                        :alt="visibleMapLocations[0].name"
                        @load="onLeadPhotoLoad"
                        @error="onImageError"
                    />
                    <!-- Floating Open/Closed Status Pill -->
                    <div v-if="visibleMapLocations[0].opening_hours" :class="['floating-status-pill', 'bottom-left', isOpenNow(visibleMapLocations[0]) ? 'open' : 'closed']">
                      <ion-icon :icon="timeOutline" style="font-size: 14px;" />
                      <span>{{ isOpenNow(visibleMapLocations[0]) ? $t('ui.explore.open') : $t('ui.explore.closed') }}</span>
                    </div>
                    <!-- Floating Tier Badge -->
                    <div v-if="visibleMapLocations[0].partner_tier" class="floating-tier-badge">
                      <div :class="['tier-pill', visibleMapLocations[0].partner_tier.toLowerCase()]">
                        <ion-icon :icon="sparkles" />
                        <span>{{ (visibleMapLocations[0].partner_tier || '').toUpperCase() }}</span>
                      </div>
                    </div>
                  </div>

                  <div class="card-info-section" :class="{ 'has-offer': hasOffer(visibleMapLocations[0].id) }">
                    <!-- Discount code tab: top-right corner, so it adds no line to the fixed-height card -->
                    <div v-if="hasOffer(visibleMapLocations[0].id)" class="corner-offer-tab"><ion-icon :icon="ticketOutline" /><span>{{ $t('explore.discountTag') }}</span></div>
                    <div class="info-top">
                      <h5 class="title-text">
                        {{ visibleMapLocations[0].name }}
                        <ion-icon v-if="visibleMapLocations[0].partner_tier" :icon="checkmarkCircle" class="verified-badge" />
                        <ion-icon v-else-if="visibleMapLocations[0].is_claimed" :icon="checkmarkCircle" class="claimed-badge" />
                      </h5>
                      <div class="metas">
                        <span class="meta"><ion-icon :icon="eyeOutline" style="font-size: 14px; vertical-align: middle;" /> {{ visibleMapLocations[0].view_count || 0 }}</span>

                        <span class="meta">
                          <ion-icon :icon="calendarOutline" style="font-size: 14px; vertical-align: middle;" />
                          {{ visibleMapLocations[0].createdFromNow }}
                        </span>

                        <span v-if="userLocation && (visibleMapLocations[0] as any).distance !== undefined" class="distance">
                        <ion-icon :icon="locationOutline" style="font-size: 0.85rem; vertical-align: middle; margin-top: -2px;" /> {{ formatKm((visibleMapLocations[0] as any).distance) }} {{ $t('ui.explore.km') }}
                        </span>
                      </div>

                    </div>
                    <div class="info-actions">
                      <div class="action-row">
                        <ion-button
                          v-if="isLoggedIn"
                          fill="clear"
                          size="small"
                          :color="isLocationSaved(visibleMapLocations[0].id) ? 'carrot' : 'medium'"
                          @click.stop="openSaveModal(visibleMapLocations[0])"
                          class="icon-btn"
                        >
                          <ion-icon :icon="isLocationSaved(visibleMapLocations[0].id) ? bookmark : bookmarkOutline" slot="icon-only" />
                        </ion-button>
                        <div class="action-icons">
                          <ion-button
                            fill="clear"
                            size="small"
                            color="carrot"
                            @click.stop="sharePlace({ name: visibleMapLocations[0].name, type: visibleMapLocations[0].type, imageUrl: visibleMapLocations[0].image || '/placeholders/place.svg', lat: visibleMapLocations[0].position.lat, lng: visibleMapLocations[0].position.lng, address: visibleMapLocations[0].address, google_maps_url: visibleMapLocations[0].google_maps_url })"
                            class="icon-btn"
                          >
                            <ion-icon :icon="shareSocialOutline" />
                          </ion-button>
                          <ion-button
                            fill="clear"
                            size="small"
                            color="carrot"
                            @click.stop="openNavigation(visibleMapLocations[0])"
                            class="icon-btn"
                          >
                            <ion-icon :icon="navigateOutline" />
                          </ion-button>
                          <ion-button fill="clear" size="small" color="carrot" @click.stop="goToDetail(visibleMapLocations[0].id)" class="detail-btn">
                            {{ $t('common.details') }}
                          </ion-button>
                        </div>
                      </div>
                    </div>
                  </div>
                  <div v-if="['gold', 'silver'].includes(String(visibleMapLocations[0].partner_tier || '').toLowerCase())" class="premium-flare"></div>
                </div>
              </div>
            </Transition>
            </div>

            <template v-for="(place, stripIndex) in visibleMapLocations.slice(1, stripRenderLimit)" :key="place.id">
            <div
                v-reveal
                :data-id="place.id"
                :ref="setCardRef(place.id)"
                :class="[
                  'modern-location-card',
                    'place-card',
                  { 'active-card': selectedPlace?.id === place.id },
                  place.partner_tier ? 'tier-' + place.partner_tier.toLowerCase() : ''
                ]"
                @click="selectPlace(place)"
            >
              <div class="card-inner">
                <div class="card-image-section" :class="{ 'brand-image': place.partner_tier && place.image }" :style="photosReady ? brandImageStyle(place) : undefined">
                  <img
                      v-if="photosReady"
                      loading="lazy"
                      decoding="async"
                      fetchpriority="low"
                      :src="getPlaceCardImage(place.image) || PLACEHOLDER"
                      :alt="place.name"
                      @error="onImageError"
                  />
                  <!-- Floating Open/Closed Status Pill -->
                  <div v-if="place.opening_hours" :class="['floating-status-pill', 'bottom-left', isOpenNow(place) ? 'open' : 'closed']">
                    <ion-icon :icon="isOpenNow(place) ? timeOutline : timeOutline" style="font-size: 14px;" />
                    <span>{{ isOpenNow(place) ? $t('ui.explore.open') : $t('ui.explore.closed') }}</span>
                  </div>
                  <!-- Floating Tier Badge -->
                  <div v-if="place.partner_tier" class="floating-tier-badge">
                    <div :class="['tier-pill', place.partner_tier.toLowerCase()]">
                      <ion-icon :icon="sparkles" />
                      <span>{{ (place.partner_tier || '').toUpperCase() }}</span>
                    </div>
                  </div>
                </div>

                <div class="card-info-section" :class="{ 'has-offer': hasOffer(place.id) }">
                  <!-- Discount code tab: top-right corner, so it adds no line to the fixed-height card -->
                  <div v-if="hasOffer(place.id)" class="corner-offer-tab"><ion-icon :icon="ticketOutline" /><span>{{ $t('explore.discountTag') }}</span></div>
                  <div class="info-top">
                    <h5 class="title-text">
                      {{ place.name }}
                      <ion-icon v-if="place.partner_tier" :icon="checkmarkCircle" class="verified-badge" />
                      <ion-icon v-else-if="place.is_claimed" :icon="checkmarkCircle" class="claimed-badge" />
                    </h5>
                    <div class="metas">
                      <span class="meta"><ion-icon :icon="eyeOutline" style="font-size: 14px; vertical-align: middle;" /> {{ place.view_count || 0 }}</span>
                      
                      <span class="meta">
                        <ion-icon :icon="calendarOutline" style="font-size: 14px; vertical-align: middle;" />
                        {{ place.createdFromNow }}
                      </span>

                      <span v-if="userLocation && (place as any).distance !== undefined" class="distance">
                      <ion-icon :icon="locationOutline" style="font-size: 0.85rem; vertical-align: middle; margin-top: -2px;" /> {{ formatKm((place as any).distance) }} {{ $t('ui.explore.km') }}
                      </span>
                    </div>
                    
                  </div>
                  <div class="info-actions">
                    <div class="action-row">
                      <ion-button 
                        v-if="isLoggedIn" 
                        fill="clear" 
                        size="small" 
                        :color="isLocationSaved(place.id) ? 'carrot' : 'medium'" 
                        @click.stop="openSaveModal(place)"
                          class="icon-btn"
                      >
                        <ion-icon :icon="isLocationSaved(place.id) ? bookmark : bookmarkOutline" slot="icon-only" />
                      </ion-button>
                      <div class="action-icons">
                        <ion-button 
                          fill="clear" 
                          size="small" 
                          color="carrot" 
                          @click.stop="sharePlace({ name: place.name, type: place.type, imageUrl: place.image || '/placeholders/place.svg', lat: place.position.lat, lng: place.position.lng, address: place.address, google_maps_url: place.google_maps_url })"
                          class="icon-btn"
                        >
                          <ion-icon :icon="shareSocialOutline" />
                        </ion-button>
                        <ion-button 
                          fill="clear" 
                          size="small" 
                          color="carrot" 
                          @click.stop="openNavigation(place)"
                          class="icon-btn"
                        >
                          <ion-icon :icon="navigateOutline" />
                        </ion-button>
                        <ion-button fill="clear" size="small" color="carrot" @click.stop="goToDetail(place.id)" class="detail-btn">
                          {{ $t('common.details') }}
                        </ion-button>
                      </div>
                    </div>
                  </div>
                </div>
                <div v-if="['gold', 'silver'].includes(String(place.partner_tier || '').toLowerCase())" class="premium-flare"></div>
              </div>
            </div>
            <!-- Not a .modern-location-card, so the map never treats it as a place. -->
            <div v-if="!isAdFree && stripIndex === 2" class="map-pro-card">
              <pro-invite-card variant="tile" source="pro_card_map" />
            </div>
            </template>

            <div v-if="mapShowsGoldOnly" class="map-empty-hint">
              <ion-icon :icon="locationOutline" />
              <span>{{ $t('explore.noPlacesInView') }}</span>
            </div>
          </template>
        </div>
      </div>
    </div>

    <!-- Save Location Modal -->
    <SaveLocationModal
      :is-open="showSaveLocationModal"
      :location-id="selectedLocationForSave?.id || 0"
      :location-name="selectedLocationForSave?.name || ''"
      @close="showSaveLocationModal = false"
      @saved="checkSavedState(selectedLocationForSave?.id || 0)"
    />

    <div v-if="viewMode === 'list' && !eventsMode" class="list-mode-footer-count">
      <small>
        {{ $t('explore.showingResults', {count: listLocations.length, total: boundsFilteredLocations.length}) }}
      </small>
    </div>

    <!-- Mobile Filters (Modal Bottom Sheet) -->
    <ion-modal
        :is-open="isFilterModalOpen"
        @didDismiss="isFilterModalOpen = false"
        :initial-breakpoint="0.5"
        :breakpoints="[0, 0.5, 0.8, 1]"
        handle-behavior="cycle"
        class="filter-modal"
    >
      <ion-header class="ion-no-border filter-modal-header">
        <ion-toolbar>
          <ion-title>{{ $t('common.filter') || $t('ui.explore.filter') }}</ion-title>
          <ion-buttons slot="end">
            <ion-button v-if="activeFiltersCount > 0" @click="() => { activeCategoryIds = []; activeTag = null; hasDeliveryFilter = false; hasOfferFilter = false; hasPartnerFilter = false; focusedPlaceId = null; }" color="carrot" class="modal-reset-btn">
              {{ $t('common.reset') || $t('ui.explore.reset') }}
            </ion-button>
          </ion-buttons>
        </ion-toolbar>
      </ion-header>
      <ion-content class="ion-padding filter-modal-content">
        <ExploreFilterContent
            :categories="categories"
            :activeCategoryIds="activeCategoryIds"
            :campusPartners="campusPartners"
            :activeTag="activeTag"
            :hasDeliveryFilter="hasDeliveryFilter"
            :hasOfferFilter="hasOfferFilter"
            :hasPartnerFilter="hasPartnerFilter"
            :loadingCategories="loadingCategories"
            :categoryIconMap="categoryIconMap"
            :categoryImageMap="categoryImageMap"
            :sortBy="sortBy"
            :canShowForYouSort="canShowForYouSort"
            :isDonor="isDonor"
            @toggleCategory="toggleCategory"
            @toggleTag="(slug) => { activeTag = (activeTag === slug ? null : slug); focusedPlaceId = null; }"
            @toggleDelivery="hasDeliveryFilter = !hasDeliveryFilter"
            @toggleOffer="hasOfferFilter = !hasOfferFilter"
            @togglePartner="togglePartnerFilter"
            @clearFilters="() => { activeCategoryIds = []; activeTag = null; hasDeliveryFilter = false; hasOfferFilter = false; hasPartnerFilter = false; focusedPlaceId = null; }"
            @update:sortBy="sortBy = $event"
        />
      </ion-content>
      <ion-footer class="ion-no-border filter-modal-footer">
        <ion-button expand="block" color="carrot" class="show-results-btn" @click="isFilterModalOpen = false">
          {{ $t('explore.showResults', { count: sortedLocations.length }) }}
        </ion-button>
      </ion-footer>
    </ion-modal>

    <!-- Tag Overflow Popover -->
    <ion-popover
      :is-open="isTagsPopoverOpen"
      :event="popoverEvent"
      @didDismiss="isTagsPopoverOpen = false"
      class="tags-popover"
    >
      <ion-content>
        <ion-list lines="none">
          <ion-item v-for="tag in currentPopoverTags" :key="tag" class="popover-tag-item">
            <ion-icon :icon="pricetagOutline" slot="start" color="carrot" />
            <ion-label>#{{ tag }}</ion-label>
          </ion-item>
        </ion-list>
      </ion-content>
    </ion-popover>



    <!-- First-open tutorial for this tab (new installs, and after Replay tutorial) -->
    <TabTour tab="explore" :steps="exploreTourSteps" :ready="exploreTourReady" />
  </ion-page>
</template>


<script setup lang="ts">
import { ISLAMTAIWAN } from '@/learn/partner'
import { placeTypeLabel } from '@/utils/dbLabels'
import AdRemoveLine from '@/components/ads/AdRemoveLine.vue'
import { vReveal } from '@/directives/reveal';
import { animateClusterChanges } from '@/utils/clusterBurst';
import { popIn } from '@/utils/popIn';
import { EventsService } from '@/services/EventsService';

import {
  IonPage, IonContent, IonToolbar, IonSearchbar, IonIcon, IonFab, IonFabButton,
  IonPopover, IonList, IonItem, IonFooter, IonModal, IonTitle, IonButtons, 
  IonHeader, IonLabel, IonChip, IonSkeletonText, IonCard, IonThumbnail, IonFabList,
  IonSpinner, IonCardContent,
  onIonViewWillEnter, onIonViewDidEnter, onIonViewWillLeave, IonButton,
  toastController, actionSheetController
} from '@ionic/vue'
import type { InfiniteScrollCustomEvent } from '@ionic/vue'
import { useI18n } from 'vue-i18n'
import { useExploreEvents, noEventFilters, type EventRange } from '@/composables/useExploreEvents'
import EventFiltersModal from '@/components/events/EventFiltersModal.vue'
import ExploreEventsSheet from '@/components/events/ExploreEventsSheet.vue'
import {
  navigateCircleOutline,
  navigateCircle,
  navigate,
  addOutline,
  restaurant, informationCircleOutline, chevronUpOutline, chevronDownOutline, restaurantOutline, leaf, home,
  layersOutline, listOutline, gridOutline, mapOutline, sparkles, shieldCheckmarkOutline, checkmarkCircle,
  trendingUpOutline, flameOutline, timeOutline, locationOutline, filterOutline,
  eyeOutline, shareSocialOutline, navigateOutline, closeCircleOutline, searchOutline,
  calendarOutline, pricetagOutline, school, optionsOutline,
  bookmarkOutline, bookmark,
  sparklesOutline, bicycleOutline, ticketOutline,
  moonOutline, compassOutline, fastFoodOutline, storefrontOutline, bagHandleOutline, basketOutline, nutritionOutline, cutOutline, bedOutline, leafOutline, giftOutline
} from 'ionicons/icons'
import { mosqueOutline } from '@/constants/outlineGlyphs'
import { ref, onMounted, onUnmounted, nextTick, watch, computed, defineAsyncComponent } from 'vue'
import type {ComponentPublicInstance, VNodeRef} from 'vue'
import {useRouter} from 'vue-router'
import ExploreFilterContent from '@/components/ExploreFilterContent.vue'
import mapsLoader from '@/plugins/googleMapsLoader'
import {Capacitor} from '@capacitor/core'
import HouseAdCard from '@/components/ads/HouseAdCard.vue'
import TabTour, { type TabTourStepDef } from '@/components/tour/TabTour.vue'
import { useTabTourReady } from '@/composables/useTabTourReady'
import HouseAdNativeCard from '@/components/ads/HouseAdNativeCard.vue'
import ProInviteCard from '@/components/ads/ProInviteCard.vue'
import { failedAdSpaceId } from '@/composables/useAdFallback'
import {Geolocation} from '@capacitor/geolocation'
import { StatusBar, Style } from '@capacitor/status-bar'
import {supabase} from '@/plugins/supabaseClient'
import { isMemberSession } from '@/utils/guestAwareness'
import {notifyFetchError, notifySlowConnection} from '@/utils/offlineFeedback'
import { placeMapsUrl } from '@/utils/mapsLink'
import { metersBetween } from '@/utils/navHeading'
import {withTimeoutRetry} from '@/utils/requestTimeout'
import {getPlaceCardImage, placeThumbFallbackUrl} from '@/utils/imageHelpers'
import { handOffPlace } from '@/services/detailHandoff'
import {loadExploreCache, saveExploreCache} from '@/utils/exploreCache'
import {
  type ExplorePlace, type MapBounds, EXPLORE_DEFAULT_CENTER, LOCATION_TYPES_CACHE_KEY,
  boundsContainBounds, boundsContainPoint, exploreStartBounds, exploreStartCenter, exploreStartZoom,
  loadCachedPlaces, markExploreOpened, padBounds, persistPlacesCache, placeFromRow, queryPlacesInBounds,
  takePrefetchedPlaces
} from '@/services/explorePlaces'
import { markOnce } from '@/utils/perfMarks'
import { useMapFirstPhotos } from '@/composables/useMapFirstPhotos'
markOnce('explore:setup')
markExploreOpened()
import { delayForHuman } from '@/utils/interactionShield'
import { useRecaptcha } from '@/composables/useRecaptcha'

import dayjs from 'dayjs'
import relativeTime from 'dayjs/plugin/relativeTime'
import utc from 'dayjs/plugin/utc'
import timezone from 'dayjs/plugin/timezone'
import {MarkerClusterer, SuperClusterAlgorithm} from "@googlemaps/markerclusterer"
import {Cluster, Renderer} from "@googlemaps/markerclusterer"

import { Motion } from '@capacitor/motion'

import useSharePlace from '@/composables/useSharePlace'
import { useLocation } from '@/composables/useLocation'
import { useNavigationMode } from '@/composables/useNavigationMode'
import { wantsDarkMap } from '@/composables/useMapColorScheme'
import { NAV_AVATAR_IDS, navAvatarPreview, type NavAvatarId } from '@/utils/navAvatars'
import {ActivityLogService} from "@/services/ActivityLogService";
import { OfferService } from "@/services/OfferService";

import { isDonor, isAdFree } from '@/composables/useSubscriptionStatus'
import { isDark } from "@/composables/useTheme";
import { useSavedLocations } from '@/composables/useSavedLocations';
// Async so the modal (and ion-input behind it) is not part of the startup bundle;
// it loads when Explore first renders, long before anyone taps "save".
const SaveLocationModal = defineAsyncComponent(() => import('@/components/SaveLocationModal.vue'));

const ionIconMap: Record<string, any> = {
  restaurant,
  restaurantOutline,
  leaf,
  home,
  listOutline,
  mapOutline
}

// Outline icons for the place categories, on the chips and the map pins. A new
// category falls back to its `icon` or a plain pin.
const placeTypeIcons: Record<string, string> = {
  'Mosque': mosqueOutline,
  'Prayer Room': compassOutline,
  'Halal Restaurant': restaurantOutline,
  'Halal Indonesian Restaurant': restaurantOutline,
  'Muslim-friendly Indonesian Restaurant': restaurantOutline,
  'Muslim-friendly Restaurant': fastFoodOutline,
  'Halal Kitchen': flameOutline,
  'Halal Stall': storefrontOutline,
  'Muslim-friendly Stall': bagHandleOutline,
  'Muslim-friendly Bakery': basketOutline,
  'Vegan Restaurant': nutritionOutline,
  'Butcher Shop': cutOutline,
  'Muslim-friendly Accomodation': bedOutline,
  'Muslim-friendly Environment': leafOutline,
  'Muslim-friendly Souvenirs': giftOutline
}
const placeTypeIcon = (t: { name: string; icon?: string | null }): string | undefined =>
  placeTypeIcons[t.name] ?? (t.icon ? ionIconMap[t.icon] : undefined)

/* ---------------- State ---------------- */
const { 
  userLocation, 
  locationAttemptFinished, 
  hasAutoCentered,
  startWatching,
  setHighAccuracy
} = useLocation()

const locations = ref<Place[]>([])
const selectedPlace = ref<Place | null>(null)
// The place the user picked by tapping its pin or card. Only that card is kept
// in the map strip when its place leaves the map view. A card merely scrolled
// into sight also becomes selectedPlace (the highlight), but must not be kept:
// while following the user the map keeps moving, and such a card kept jumping
// into the first slot and pushing out the featured partner.
const pinnedPlaceId = ref<number | null>(null)
const focusedPlaceId = ref<number | null>(null)
// Gold partner locations within PARTNER_RADIUS_KM of the user — kept separate
// from the viewport-bound `locations` fetch and re-merged into it on every
// fetch so panning the map never drops them.
const partnerRadiusLocations = ref<Place[]>([])

const viewMode = ref<'map' | 'list'>('map')
// How often a native sponsored card appears in the list-mode location feed
// (every Nth place), replacing the floating banner fallback used in map mode.
const HOUSE_AD_NATIVE_INTERVAL = 6
const activeTag = ref<string | null>(null)
const activeCategoryIds = ref<number[]>([])
const hasDeliveryFilter = ref(false)
// Places that currently have an active discount code (tag on cards + "Has discount code" filter).
const hasOfferFilter = ref(false)
// Only the places added by our community partner, IslamTaiwan.
const hasPartnerFilter = ref(false)
const partnerIds = ref(new Set<number>())
async function togglePartnerFilter() {
  if (!hasPartnerFilter.value) {
    const { data, error } = await supabase.from('locations').select('id').eq('created_by', ISLAMTAIWAN.userId)
    if (error) return
    partnerIds.value = new Set<number>(data.map(l => Number(l.id)))
  }
  hasPartnerFilter.value = !hasPartnerFilter.value
  focusedPlaceId.value = null
  if (!hasPartnerFilter.value) return
  // Load and frame all of Taiwan, not just the part on screen.
  const taiwan = { south: 21.8, west: 119.9, north: 25.4, east: 122.1 }
  mapInstance?.fitBounds(taiwan)
  await fetchLocations(taiwan)
}
const offerLocationIds = ref<Set<number>>(new Set())
const hasOffer = (id: number | string) => offerLocationIds.value.has(Number(id))
void OfferService.getLocationIdsWithActiveOffers().then(ids => { offerLocationIds.value = ids })
const searchQuery = ref('')
// The query actually filtered on — only updates when the user commits a
// search (presses "Go" / Enter), so typing alone never re-filters results.
const committedSearchQuery = ref('')
// Locate-me works like Google Maps: first tap centers and locks onto the user
// (the map follows GPS updates); tapping again, or dragging the map, releases it.
const followUser = ref(false)

const sortBy = ref<'nearest' | 'recent' | 'popular' | 'trending' | 'for_you'>('nearest')
const listLimit = ref(20)
// locations moved up
const loadingPlaces = ref(true)
const loadingCategories = ref(true)
const isFetching = ref(false)
const campusCircle = ref<google.maps.Circle | null>(null)
const campusLabel = ref<google.maps.marker.AdvancedMarkerElement | null>(null)
let campusOverlays: (google.maps.Circle | any)[] = []
const CAMPUS_COORDS: Record<string, { lat: number; lng: number }> = {
  'ntu': { lat: 25.01737, lng: 121.5398 },
  'pu': { lat: 24.2331, lng: 120.5638 }
}

/* ---------------- Types ---------------- */
type LatLng = { lat: number; lng: number }
type LocationType = {
  id: number
  name: string
  color: string | null
  emoji: string | null
  icon: string | null
  icon_url: string | null
}


type Place = ExplorePlace


type LocationRow = {
  id: number
  name: string
  address: string
  lat: number
  lng: number
  image?: string | null
  type_id: number | null
  location_types: { name: string } | null
  view_count?: number
  partner_tier?: 'Gold' | 'Silver' | 'Bronze'
  created_at: string
  tags?: string[]
  description?: string | null
  foodpanda_url?: string | null
  ubereats_url?: string | null
  google_maps_url?: string | null
}

// Local type for ion-content (no external import needed)
type HTMLIonContentElement = HTMLElement & {
  getScrollElement: () => Promise<HTMLElement>
}

// No longer using viewMode switcher
const isPageActive = ref(false)


/* ---------------- Constants ---------------- */
const MAP_ID = 'a40f1ec0ad0afbbb12694f19'
// Vector, for everyone: navigation mode needs it to tilt and turn the map.
// See the renderingType note in initMap() before changing this.
const USE_VECTOR_MAP = true
const DEFAULT_CENTER: LatLng = EXPLORE_DEFAULT_CENTER
const PLACEHOLDER = '/placeholders/place.svg'

// Partner cards usually carry a wide banner/logo. Cropping it to the 100px
// thumbnail cuts the logo off, so those cards show the whole image on a
// blurred copy of itself instead (see .brand-image in the styles).
const brandImageStyle = (place: { partner_tier?: string | null; image?: string | null }) =>
  place.partner_tier && place.image
    ? { backgroundImage: `url("${String(place.image).replace(/"/g, '%22')}")` }
    : undefined
// Only Gold partner locations bypass the map viewport and stay visible
// city-wide — this is the radius used for that lookup. Silver/Bronze still
// only surface when they're actually inside the current viewport, though
// they're still eligible for the per-tier featured rotation within whatever
// is on screen (see withFeaturedTierRotation below).
const PARTNER_RADIUS_KM = 30

/* ---------------- State ---------------- */
const router = useRouter()
const { t } = useI18n()
// Loaded on first use (search focus), not on open: see useRecaptcha's preload.
const { execute: executeRecaptcha, isCaptchaEnabled, loadScript: loadRecaptcha } = useRecaptcha({ preload: false })
const preloadRecaptcha = () => { if (isCaptchaEnabled) loadRecaptcha().catch(() => {}) }


const isLoggedIn = ref(false)

// Use shared location logic
const cardRefs = ref<Record<number, Element | ComponentPublicInstance | null>>({})
const contentRef = ref<HTMLIonContentElement | null>(null)
const desktopCategoryBar = ref<HTMLElement | null>(null)

const isSmallScreen = ref(window.innerWidth < 768)
// listLimit moved up
const infiniteSentinel = ref<HTMLElement | null>(null)
let infiniteObserver: IntersectionObserver | null = null

const isNative = ref(Capacitor.isNativePlatform())
// True when the house-ad card is what's showing at the top (real banner
// failed to fill) rather than the native AdMob banner overlay.
const houseAdAtTop = computed(() => !isAdFree.value && isNative.value && failedAdSpaceId.value === 'ad-space-explore')
const loading = ref(true)
const campusPartners = ref<{ id: string; name: string; slug: string }[]>([])
const trendingPlaceIds = ref<number[]>([])
const isFilterModalOpen = ref(false)

// First-open tutorial. Locate-me comes before the map/list button because tapping map/list
// hides locate-me (it only exists on the map). Shown while the tab is on screen and the filter
// sheet is closed.
const exploreTourSteps: TabTourStepDef[] = [
  { selector: '[data-tour="explore-search"]', title: 'tabTour.explore.searchTitle', body: 'tabTour.explore.searchBody' },
  { selector: '[data-tour="explore-locate"]', title: 'tabTour.explore.locateTitle', body: 'tabTour.explore.locateBody' },
  { selector: '[data-tour="explore-view"]', title: 'tabTour.explore.viewTitle', body: 'tabTour.explore.viewBody' },
]
const exploreTourReady = useTabTourReady(computed(() => isFilterModalOpen.value))
const currentZoom = ref(14)
const forYouPlaceIds = ref<number[]>([])
const forYouReason = ref<string | null>(null)
const forYouCategories = ref<string[]>([])
const forYouSearchTerms = ref<string[]>([])
const forYouTags = ref<string[]>([])
const hideForYouInfo = ref(
  localStorage.getItem('hide_explore_for_you_info') === '1'
)
const visitedPlaceIds = ref<number[]>([])

// The header floats over the list (position:absolute), so the list needs top
// padding equal to the header's real height. That height varies with the
// status-bar inset, the ad slot (none for Pro/donor accounts, a house ad, or
// the real banner), the category chips and the campus bar, so measure it
// instead of summing guesses — summing under-counted for Pro accounts and
// hid the first (gold) card under the header.
const exploreHeaderRef = ref<any>(null)
const measuredHeaderHeight = ref(0)
let headerObserver: ResizeObserver | null = null

const fallbackListPaddingTop = computed(() => {
  let base = 90; // search row
  if (isNative.value && !isAdFree.value) base += 65; // Ad space
  if (!isSmallScreen.value) base += 60; // Categories
  if (campusPartners.value.length > 0) base += 50; // Campus bar
  return base;
});

const listPaddingTop = computed(() => {
  const h = measuredHeaderHeight.value
  return `${h > 0 ? Math.ceil(h) + 8 : fallbackListPaddingTop.value}px`
});

onMounted(() => {
  const el: HTMLElement | undefined = exploreHeaderRef.value?.$el
  if (!el) return
  const measure = () => { measuredHeaderHeight.value = el.getBoundingClientRect().height }
  measure()
  if (typeof ResizeObserver !== 'undefined') {
    headerObserver = new ResizeObserver(measure)
    headerObserver.observe(el)
  }
})
onUnmounted(() => {
  headerObserver?.disconnect()
  headerObserver = null
})

// Plain viewport boxes (MapBounds, padBounds, ... in services/explorePlaces)
// are deliberately free of the `google` global so place data can be fetched
// and listed before (or without) the Google Maps script.
function toPlainBounds(b: google.maps.LatLngBounds): MapBounds {
  const ne = b.getNorthEast()
  const sw = b.getSouthWest()
  return { south: sw.lat(), west: sw.lng(), north: ne.lat(), east: ne.lng() }
}

const boundsFilteredLocations = computed(() => {
  const bounds = currentMapBounds.value
  if (!bounds) {
    return displayedLocations.value
  }

  // Filter by map bounds (with a 10% buffer for smooth scrolling feel)
  const extendedBounds = padBounds(bounds, 0.10)

  // Gold partners bypass the viewport entirely (that's the whole point of
  // the city-wide radius fetch) — everything else still respects it so the
  // map and list stay in sync.
  return displayedLocations.value.filter(p =>
    p.partner_tier?.toLowerCase() === 'gold' || boundsContainPoint(extendedBounds, p.position)
  )
})

const listLocations = computed(() => {
  return boundsFilteredLocations.value.slice(0, listLimit.value)
})

// 📊 Impression tracking (powers the business dashboard funnel + "search terms you
// appear in"). Deduped per place per session; captures the active search query.
const impressedThisSession = new Set<number>()
let impressionTimer: ReturnType<typeof setTimeout> | null = null
function scheduleImpressionLog() {
  if (impressionTimer) clearTimeout(impressionTimer)
  impressionTimer = setTimeout(() => {
    const q = searchQuery.value?.trim() || null
    const burst: { id: number; q: string | null }[] = []
    for (const p of listLocations.value) {
      if (impressedThisSession.has(p.id)) continue
      impressedThisSession.add(p.id)
      burst.push({ id: p.id, q })
      if (burst.length >= 30) break // cap burst size
    }
    // One INSERT for the whole burst (was one HTTP request per place).
    if (burst.length) void ActivityLogService.logMany('explore_place_impression', burst)
  }, 1500)
}
// NOTE: watch(listLocations, ...) is registered in onMounted (see below), not here.
// Registering it during setup would eagerly evaluate listLocations ->
// boundsFilteredLocations -> currentMapBounds/displayedLocations, which are declared
// further down, triggering a temporal-dead-zone ReferenceError that crashes setup.
onMounted(() => watch(listLocations, scheduleImpressionLog))

const handleInfinite = () => {
  if (isFetching.value) return
  isFetching.value = true
  
  // Artificial delay to show loading animation like SearchView
  setTimeout(() => {
    listLimit.value += 20
    isFetching.value = false
  }, 800)
}

const initInfiniteObserver = () => {
  if (infiniteObserver) infiniteObserver.disconnect()
  
  infiniteObserver = new IntersectionObserver((entries) => {
    if (entries[0].isIntersecting) {
      handleInfinite()
    }
  }, { threshold: 0.1 })

  nextTick(() => {
    if (infiniteSentinel.value) {
      infiniteObserver?.observe(infiniteSentinel.value)
    }
  })
}

const handleResize = () => {
  isSmallScreen.value = window.innerWidth < 768
}

const activeFiltersCount = computed(() => {
  return activeCategoryIds.value.length + (activeTag.value ? 1 : 0) + (hasDeliveryFilter.value ? 1 : 0) + (hasOfferFilter.value ? 1 : 0) + (hasPartnerFilter.value ? 1 : 0)
})

// For You computed properties
const showForYouGate = computed(() => {
  return sortBy.value === 'for_you' && !isDonor.value
})

const showForYouInfo = computed(() => {
  return sortBy.value === 'for_you' && isDonor.value
})

const canShowForYouSort = computed(() => {
  return isLoggedIn.value
})

// Reset pagination when filters or sort change
watch([activeFiltersCount, sortBy, searchQuery], () => {
  listLimit.value = 20
})

// Load For You data when sort changes to for_you
watch(sortBy, (newSort) => {
  if (newSort === 'for_you') {
    loadForYouReason()
    // Reset hide flag when user re-selects For You
    hideForYouInfo.value = false
  }
})

// Tag Overflow Popover
const isTagsPopoverOpen = ref(false)
const currentPopoverTags = ref<string[]>([])
const popoverEvent = ref<Event | null>(null)

const openTagsPopover = (ev: Event, tags: string[]) => {
  popoverEvent.value = ev
  currentPopoverTags.value = tags
  isTagsPopoverOpen.value = true
}

let cardObserver: IntersectionObserver | null = null
let isProgrammaticScroll = false

/* Google Maps runtime objects */
let mapInstance: google.maps.Map | null = null
const mapReady = ref(false)
// Card photos give way to the map on slow connections
const { photosReady, releasePhotos, leadPhoto, onLeadPhotoLoad } = useMapFirstPhotos()
watch(mapReady, () => redrawEventPins())
/** The map was created dark ("Map color" setting; fixed for the map's lifetime). */
const mapIsDark = ref(false)
const mapLoadFailed = ref(false)
const MAP_LOAD_TIMEOUT_MS = 10000
let advancedMarkerLib: typeof google.maps.marker | null = null
const { locale: uiLocale } = useI18n()
const {
  eventsMode, range: eventRange, query: eventQuery, filters: eventFilters, categories: eventCategories, reset: resetEvents, events: exploreEvents, loading: eventsLoading, failed: eventsFailed, redraw: redrawEventPins, focus: focusEventPin,
} = useExploreEvents(() => mapInstance, () => advancedMarkerLib, () => uiLocale.value,
  () => ({ live: t('events.member.liveBadge'), today: t('events.member.rangeToday'), weekly: t('events.manage.weekly'), category: c => t(`events.category.${c}`) }))
const eventFiltersOpen = ref(false)
const eventFilterCount = computed(() => Object.values(eventFilters.value).reduce((n, v) => n + v.length, 0))
const eventRanges: { id: EventRange; label: string }[] = [
  { id: 'all', label: 'events.member.all' },
  { id: 'week', label: 'events.member.rangeWeek' },
  { id: 'today', label: 'events.member.rangeToday' },
]
function setEventsMode(on: boolean) {
  if (eventsMode.value === on) return
  if (on) {
    followUser.value = false // or the next location fix pulls the map off the events
    viewMode.value = 'map'
    infoWindow?.close()
  }
  eventsMode.value = on
}
// Events view shows event pins only: take the place pins off, and put them back afterwards.
watch(eventsMode, () => {
  // A short flag so the place pins pop in when they come back (see .map-swap in the styles)
  document.body.classList.add('map-swap')
  setTimeout(() => document.body.classList.remove('map-swap'), 1200)
  navSearchOpen.value = false // each view has its own search text
  initMarkers()
})
let infoWindow: google.maps.InfoWindow | null = null
let geocoder: google.maps.Geocoder | null = null
const markerMap = new Map<number, google.maps.marker.AdvancedMarkerElement>()
const userMarker = ref<google.maps.marker.AdvancedMarkerElement | null>(null)

/* ---------------- Navigation mode ----------------
 * Locate-me locked on = navigation mode: tilted, heading-up camera with the
 * user's chosen map icon low on the screen (see useNavigationMode). */
// Locate-me: first tap follows you (flat, north-up); a second tap turns that
// into navigation mode; a third tap, or dragging the map, ends both.
const navMode = ref(false)
watch(followUser, (on) => {
  if (!on) navMode.value = false
  else pinnedPlaceId.value = null // following the user: the strip follows them, not an earlier tap
})
const navActive = computed(() => navMode.value && followUser.value && isPageActive.value && viewMode.value === 'map' && mapReady.value)
// "Switching to navigation mode" label, shown briefly under the header
const navPillTop = ref<number | null>(null)
const navPillLeft = ref(16)
const navPillMaxW = ref(200)
let navPillTimer: ReturnType<typeof setTimeout> | null = null
const flashNavPill = () => {
  if (navPillTimer) clearTimeout(navPillTimer)
  // Where the search bar was: left of the round search, filter and list buttons, level with them
  const row = searchRowRef.value
  const actions = row?.querySelector<HTMLElement>('.header-actions')?.getBoundingClientRect()
  const rowRect = row?.getBoundingClientRect()
  const left = Math.round((rowRect?.left ?? 0) + 16)
  navPillLeft.value = left
  // The round search button (46px + two 10px gaps) sits between the label and the other buttons
  navPillMaxW.value = Math.max(120, Math.round((actions?.left ?? 280) - 46 - 20 - left))
  navPillTop.value = Math.round(actions ? actions.top + actions.height / 2 : (rowRect?.bottom ?? 110) - 27)
  navPillTimer = setTimeout(() => { navPillTop.value = null }, 1800)
}
watch(navActive, (on) => { if (!on) navPillTop.value = null })
const showAvatarPicker = ref(false)
watch(navActive, (on) => { if (!on) showAvatarPicker.value = false })

// Navigation mode clears the screen for the road: the quick filters fold into the filter button and the
// tab bar slides down. Both come back when navigation ends.
const quickBarOrigin = ref('100% 0%')
watch(navActive, (on) => {
  if (on) {
    // Shrink toward the filter button: aim the scale origin at its centre
    const header = exploreHeaderRef.value?.$el as HTMLElement | undefined
    const bar = header?.querySelector<HTMLElement>('.quick-filters-bar')
    const btn = header?.querySelector<HTMLElement>('.filter-toggle-btn')
    if (bar && btn) {
      const b = bar.getBoundingClientRect()
      const f = btn.getBoundingClientRect()
      quickBarOrigin.value = `${Math.round(f.left + f.width / 2 - b.left)}px ${Math.round(f.top + f.height / 2 - b.top)}px`
    }
  }
  document.body.classList.toggle('explore-nav-active', on)
  // A pin's card must not pan the map away from the user
  infoWindow?.setOptions({ disableAutoPan: on })
})
onUnmounted(() => document.body.classList.remove('explore-nav-active'))

// The search bar folds into a round button too; tapping it opens the bar again until it is left.
const navSearchOpen = ref(false)
// On phones search is a round button until it is used, so the Places | Events switch fits beside it
const navSearchCollapsed = computed(() => navActive.value
  ? !navSearchOpen.value
  : isSmallScreen.value && !navSearchOpen.value && !(eventsMode.value ? eventQuery.value : searchQuery.value))
const filterBadge = computed(() => (eventsMode.value ? eventFilterCount.value : activeFiltersCount.value))
watch(navActive, () => { navSearchOpen.value = false })
const openNavSearch = () => {
  navSearchOpen.value = true
  void nextTick(() => {
    searchRowRef.value?.querySelector<HTMLIonSearchbarElement>('ion-searchbar')?.setFocus()
  })
}

// In navigation mode the card strip lists only places really near the user (tiered partners still show)
const NAV_NEAR_M = 500

// Where the icon sits: three quarters of the way down the part of the map
// that is not covered by the header or the place cards.
const navAvatarY = (): number | null => {
  const mapEl = mapInstance?.getDiv()
  if (!mapEl) return null
  const m = mapEl.getBoundingClientRect()
  const headerEl = exploreHeaderRef.value?.$el as HTMLElement | undefined
  const top = Math.max(m.top, headerEl?.getBoundingClientRect().bottom ?? m.top)
  const bar = document.querySelector<HTMLElement>('.floating-results-bar')
  const barTop = bar?.getBoundingClientRect().top
  const bottom = Math.min(m.bottom, barTop && barTop > top + 120 ? barTop : m.bottom - 90)
  return top + (bottom - top) * 0.75 - m.top
}

const nav = useNavigationMode({
  active: navActive,
  getMap: () => mapInstance,
  getMarker: () => userMarker.value,
  avatarY: navAvatarY,
  onMovingTick: () => onMapSettled(),
  onStopped: (p) => { if (p) lastStableLoc.value = p },
})

const navAvatarOptions = NAV_AVATAR_IDS.map((id) => ({ id, svg: navAvatarPreview(id) }))
const currentNavAvatarSvg = computed(() => navAvatarPreview(nav.avatarId.value))
const chooseNavAvatar = (id: NavAvatarId) => {
  nav.setAvatar(id)
  showAvatarPicker.value = false
  void ActivityLogService.log('explore_nav_avatar', { avatar: id })
}
const userArrowEl = ref<HTMLElement | null>(null)
const {sharePlace} = useSharePlace()
const locationTypes = ref<LocationType[]>([])
const pendingInfoWindowPlaceId = ref<number | null>(null)
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const hasAutoSelected = ref(false)
let clusterer: MarkerClusterer | null = null
const currentMapBounds = ref<MapBounds | null>(null)

// Saved Locations State
const { isLocationSaved, checkSavedState } = useSavedLocations()
const showSaveLocationModal = ref(false)
const selectedLocationForSave = ref<{ id: number; name: string } | null>(null)

const lastStableLoc = ref<LatLng | null>(null)
const lastCalcLocation = ref<LatLng | null>(null)
// Without a GPS fix the "nearest" order is measured from the middle of the map
const mapCenter = ref<LatLng | null>(null)

// Interaction States for Map/List Sync
const isUserPanningMap = ref(false)
const nearbyCardId = ref<number | null>(null)
const isUserScrollingList = ref(false)
let lastPannedId: number | null = null

const distanceInMeters = (a: LatLng, b: LatLng) => {
  const R = 6371000
  const dLat = (b.lat - a.lat) * Math.PI / 180
  const dLng = (b.lng - a.lng) * Math.PI / 180

  const x =
      dLng * Math.cos((a.lat + b.lat) * Math.PI / 360)
  const y = dLat

  return Math.sqrt(x * x + y * y) * R
}

watch(userLocation, (newLoc) => {
  if (newLoc && newLoc.lat !== undefined && newLoc.lng !== undefined) {
    const loc: LatLng = { lat: Number(newLoc.lat), lng: Number(newLoc.lng) }
    if (isNaN(loc.lat) || isNaN(loc.lng)) return
    if (!lastCalcLocation.value) {
      lastCalcLocation.value = loc
    } else {
      const dist = distanceInMeters(lastCalcLocation.value, loc)
      if (dist > 20) {
        lastCalcLocation.value = loc
      }
    }
  }
}, { immediate: true })

// Taiwan is UTC+8 all year (no daylight saving), so Taipei wall-clock time is
// plain arithmetic. dayjs().tz() goes through toLocaleString and cost about a
// millisecond per place on mid-range phones, run for every place on every load.
const TAIPEI_OFFSET_MS = 8 * 60 * 60 * 1000
const taipeiClock = () => {
  const d = new Date(Date.now() + TAIPEI_OFFSET_MS)
  const hh = String(d.getUTCHours()).padStart(2, '0')
  const mm = String(d.getUTCMinutes()).padStart(2, '0')
  return { day: d.getUTCDay(), hhmm: hh + mm, hhColonMm: `${hh}:${mm}` }
}

// Check if a place is currently open based on opening hours
const calculateIsOpenStatus = (place: Place): boolean => {
  if (!place.opening_hours) return false
  
  const now = taipeiClock()
  const currentDay = now.day // 0 = Sunday, 1 = Monday, etc.
  const currentTime = now.hhmm
  
  // Google Places format (periods array)
  if (place.opening_hours.periods && Array.isArray(place.opening_hours.periods)) {
    for (const period of place.opening_hours.periods) {
      // Skip malformed periods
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
  
  // Original format (day keys like mon, tue, etc.)
  const dayMap = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"]
  const currentDayKey = dayMap[currentDay] as 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun'
  const todayHours = place.opening_hours[currentDayKey]
  
  if (!todayHours || !todayHours.active) return false
  
  const currentTimeFormatted = now.hhColonMm
  return currentTimeFormatted >= todayHours.open && currentTimeFormatted <= todayHours.close
}

const isOpenNow = (place: Place): boolean => {
  return place.isOpen ?? false
}

// ---- Nearby place pop-up ----
// While the user is on the map, pop the place's own info bubble open at its
// marker when they pass within NEARBY_RADIUS_M of it. The map is not moved.
// Each place is announced once per session; the bubble closes by itself.
const NEARBY_RADIUS_M = 80
const NEARBY_MIN_HOLD_MS = 4000 // a bubble can't be swapped out before this
let nearbyShownAt = 0
const NEARBY_AUTO_HIDE_MS = 9000
const nearbyAnnounced = new Set<number>()
let nearbyActiveId: number | null = null
let nearbyTimer: ReturnType<typeof setTimeout> | null = null

// Pop animation: Google owns the info window's own transform for positioning,
// so we animate the individual `scale` property on the card and its tail.
const NEARBY_POP_OUT_MS = 200
let nearbyCloseToken = 0
const infoWindowPopEls = () =>
  Array.from(document.querySelectorAll<HTMLElement>('.gm-style-iw-c, .gm-style-iw-tc'))

// The CSS animation plays by itself when Google creates the window; this
// replays it when the same window is reused (switching place, reopening).
const popInfoWindowIn = () => {
  setTimeout(() => {
    infoWindowPopEls().forEach(el => {
      el.classList.remove('iw-pop-out')
      el.style.animation = 'none'
      void el.offsetWidth // restart the animation
      el.style.animation = ''
    })
  }, 30)
}

const dismissNearbyBubble = () => {
  if (nearbyTimer) { clearTimeout(nearbyTimer); nearbyTimer = null }
  if (nearbyActiveId === null || !infoWindow) { nearbyActiveId = null; return }
  nearbyActiveId = null
  const token = ++nearbyCloseToken
  const els = infoWindowPopEls()
  els.forEach(el => { el.classList.add('iw-pop-out') })
  setTimeout(() => {
    els.forEach(el => el.classList.remove('iw-pop-out'))
    // a newer open / a user selection took over the window: don't close it
    if (token === nearbyCloseToken) infoWindow?.close()
  }, NEARBY_POP_OUT_MS)
}

watch(viewMode, (m) => {
  if (isPageActive.value) void setHighAccuracy(m === 'map')
})

watch(userLocation, (loc) => {
  if (!loc || !isPageActive.value || viewMode.value !== 'map') return
  if (!mapInstance || !infoWindow) return

  // Distance to the place currently shown (if any), so a closer one can replace it
  let activeDist = Infinity
  if (nearbyActiveId !== null) {
    const ap = locations.value.find(p => p.id === nearbyActiveId)
    activeDist = ap ? distanceInMeters(loc, ap.position) : Infinity
    if (activeDist > NEARBY_RADIUS_M) dismissNearbyBubble() // already passed it
  }
  if (eventsMode.value) return // no place bubbles over the event pins
  if (isUserPanningMap.value) return // don't open new bubbles while the user drags the map

  let best: { place: Place; meters: number } | null = null
  for (const p of locations.value) {
    if (nearbyAnnounced.has(p.id) || !markerMap.get(p.id)) continue
    const d = distanceInMeters(loc, p.position)
    if (d <= NEARBY_RADIUS_M && (!best || d < best.meters)) best = { place: p, meters: d }
  }
  if (!best) return
  if (nearbyActiveId !== null) {
    if (best.meters >= activeDist) return // current one is still closest
    if (Date.now() - nearbyShownAt < NEARBY_MIN_HOLD_MS) return // let it be read first
  }

  const place = best.place
  nearbyAnnounced.add(place.id)
  nearbyActiveId = place.id
  nearbyShownAt = Date.now()
  if (nearbyTimer) clearTimeout(nearbyTimer)
  infoWindow.setContent(buildInfoHtml(place))
  resetCardFlip()
  infoWindow.open(mapInstance, markerMap.get(place.id))
  nearbyCloseToken++ // cancels any pending pop-out close
  setTimeout(applyInfoWindowDarkClass, 50)
  popInfoWindowIn()
  // While following the user, the card strip tracks the bubble too
  if (followUser.value) {
    nearbyCardId.value = place.id
    void scrollCardIntoView(place.id)
    // The map pan re-filters the strip a moment later and can shift the
    // cards; re-center once the list has settled
    setTimeout(() => {
      if (followUser.value && nearbyActiveId === place.id) void scrollCardIntoView(place.id)
    }, 1100)
  }
  nearbyTimer = setTimeout(() => {
    if (nearbyActiveId === place.id) dismissNearbyBubble()
  }, NEARBY_AUTO_HIDE_MS)
})

// Re-run the partner-radius lookup once real GPS resolves, since the very
// first call (at map init) may have used DEFAULT_CENTER as a fallback.
let partnerRadiusRefetchedForGps = false
watch(userLocation, (loc) => {
  if (loc && !partnerRadiusRefetchedForGps) {
    partnerRadiusRefetchedForGps = true
    fetchPartnerLocationsInRadius()
  }
})

let sortChosenByUser = false
let settingSortAutomatically = false

// Sorting logic: if GPS succeeded, default to 'nearest'
watch(locationAttemptFinished, (finished) => {
  settingSortAutomatically = true
  if (finished && userLocation.value) {
    sortBy.value = 'nearest'
  } else if (finished) {
    sortBy.value = 'nearest' // no GPS: nearest to the map center
  }
  void nextTick(() => { settingSortAutomatically = false })
}, { immediate: true })

// A fix that arrives after the first attempt already gave up (fell back to
// 'recent') must still make the default order tier-first-then-nearest, unless
// the user chose a sort themselves.
watch(sortBy,() => { if (!settingSortAutomatically) sortChosenByUser = true })
watch(() => !!userLocation.value, (hasLoc) => {
  if (hasLoc && !sortChosenByUser && sortBy.value !== 'nearest') {
    settingSortAutomatically = true
    sortBy.value = 'nearest'
    void nextTick(() => { settingSortAutomatically = false })
  }
})

// Center map & Update User Marker (Blue Dot) Reactively
watch([userLocation, mapReady], ([newLoc, isReady]) => {
  if (!newLoc || !isReady || !mapInstance || !advancedMarkerLib) return

  const userLoc = { lat: newLoc.lat, lng: newLoc.lng }

  // In navigation mode (vector map) the navigation loop moves both the camera
  // and the icon every frame; this watcher only creates the marker then.
  const navOwnsMarker = nav.drivesCamera.value
  if (followUser.value && !navOwnsMarker) mapInstance.panTo(userLoc)

  // 1. 🔥 CENTER MAP ON FIRST FIX — this is the initial focus: the user's
  // own location, at a wider zoom so their surroundings are visible before
  // anything else (a sponsored partner, a search result) pulls it anywhere.
  // Not in the events view: the map is framed on the events there.
  if (!hasAutoCentered.value) {
    if (!eventsMode.value) {
      mapInstance.panTo(userLoc)
      mapInstance.setZoom(14)
    }
    hasAutoCentered.value = true
  }

  // 2. 🟦 UPDATE OR CREATE MARKER
  if (userMarker.value) {
    if (navOwnsMarker) return
    // Smoothly interpolate position (lerp)
    const prevPos = userMarker.value.position
    if (!prevPos) return

    const prevLat = prevPos instanceof google.maps.LatLng ? prevPos.lat() : (prevPos as any).lat
    const prevLng = prevPos instanceof google.maps.LatLng ? prevPos.lng() : (prevPos as any).lng
    
    const prev: LatLng = lastStableLoc.value ?? { lat: prevLat, lng: prevLng }
    const d = distanceInMeters(prev, userLoc)
    if (d < 2) return // Ignore tiny jitters

    const t = d > 30 ? 0.7 : d > 10 ? 0.45 : 0.3
    const next: LatLng = {
      lat: lerp(prev.lat, userLoc.lat, t),
      lng: lerp(prev.lng, userLoc.lng, t),
    }

    userMarker.value.position = next
    lastStableLoc.value = next
  } else {
    // Create new dot (AdvancedMarkerElement)
    const dot = document.createElement('div')
    dot.className = 'user-location-dot'

    userMarker.value = new advancedMarkerLib.AdvancedMarkerElement({
      position: userLoc,
      map: mapInstance,
      content: dot,
      title: t('explore.userLocationTitle')
    })
  }

}, { immediate: true })


// Categories shown from the local cache are refreshed once from the network.
let typesFromCache = false

const fetchLocationTypes = async () => {
  if (locationTypes.value.length > 0 && !typesFromCache) return
  if (!typesFromCache) loadingCategories.value = true

  const {data, error} = await withTimeoutRetry<LocationType[]>((signal) =>
    supabase
      .from('location_types')
      .select('id, name, color, emoji, icon, icon_url')
      .eq('is_active', true)
      .order('sort_order', {ascending: true})
      .order('name', {ascending: true})
      .abortSignal(signal) as any,
    {onRetry: notifySlowConnection}
  )

  if (!error && data) {
    locationTypes.value = data
    typesFromCache = false
    saveExploreCache(LOCATION_TYPES_CACHE_KEY, data)
  }

  loadingCategories.value = false
}

const fetchCampusPartners = async () => {
  if (campusPartners.value.length > 0) return
  const { data, error } = await supabase
    .from('partners')
    .select('id, name, slug')
    .eq('partner_type', 'campus')
    .eq('is_active', true)

  if (!error && data) {
    campusPartners.value = data
  }
}

const addressMarker = ref<google.maps.marker.AdvancedMarkerElement | null>(null)

const isGeocoding = ref(false)
const lastGeocodeAt = ref(0)
const lastGeocodeQuery = ref<string | null>(null)

const GEOCODE_COOLDOWN_MS = 1500 // 1.5 seconds

// Drives the searchbar's loading spinner — true while a committed DB search
// or the geocode fallback is in flight.
const isSearchingLocations = ref(false)
const isSearchBusy = computed(() => isSearchingLocations.value || isGeocoding.value)
// "Go" replaces the search icon once there's typed text waiting to be
// committed — search never runs until the user presses it (or Enter).
const showGoButton = computed(() => !isSearchBusy.value && searchQuery.value.trim().length > 0)

// Autocomplete suggestions — lightweight, name-only lookups against our own
// DB (via the same search_locations RPC), separate from the "real" committed
// search. Intentionally skips the recaptcha/human-delay guard that the
// committed search has, since a short debounce is enough for a read-only
// 6-row lookup and adding that delay here would defeat the point of
// instant-feeling suggestions.
interface LocationSuggestion { id: number; name: string; address: string | null; typeId: number | null }
const suggestions = ref<LocationSuggestion[]>([])

// Reuses the same category icon/emoji/image data the category chips already
// load (locationTypes), so a suggestion shows its assigned category's icon
// instead of a generic pin.
type SuggestionIcon =
  | { kind: 'image'; src: string }
  | { kind: 'icon'; icon: any }

const resolveSuggestionIcon = (typeId: number | null): SuggestionIcon => {
  const t = typeId != null ? locationTypes.value.find(lt => lt.id === typeId) : undefined
  if (t?.icon_url) return { kind: 'image', src: t.icon_url }
  return { kind: 'icon', icon: (t && placeTypeIcon(t)) || locationOutline }
}

const enrichedSuggestions = computed(() =>
  suggestions.value.map(s => ({ ...s, iconInfo: resolveSuggestionIcon(s.typeId) }))
)
const isSearchFocused = ref(false)
let suggestionsTimeout: ReturnType<typeof setTimeout> | null = null

const showSuggestions = computed(() =>
  isSearchFocused.value &&
  !isSearchBusy.value &&
  searchQuery.value.trim().length >= 2 &&
  suggestions.value.length > 0
)

// The dropdown is teleported to <body> (see the template), so its position
// has to be computed in screen coordinates from the search row's own rect
// instead of being anchored via CSS to a relative ancestor.
const searchRowRef = ref<HTMLElement | null>(null)
const suggestionsPos = ref({ top: 0, left: 0, width: 0 })

const updateSuggestionsPosition = () => {
  const el = searchRowRef.value
  if (!el) return
  const rect = el.getBoundingClientRect()
  suggestionsPos.value = {
    top: rect.bottom + 6,
    left: rect.left + 16,
    width: rect.width - 32
  }
}

watch(showSuggestions, (visible) => {
  if (visible) nextTick(updateSuggestionsPosition)
})

onMounted(() => {
  window.addEventListener('resize', updateSuggestionsPosition)
})
onUnmounted(() => {
  window.removeEventListener('resize', updateSuggestionsPosition)
})

const onSearchBlur = () => {
  isSearchFocused.value = false
  // Back to the round button once the field is left empty, while navigating
  if (navSearchOpen.value && !(eventsMode.value ? eventQuery.value : searchQuery.value)) setTimeout(() => { navSearchOpen.value = false }, 250)
}

// Guards against out-of-order responses: if the user types fast enough that
// two fetchSuggestions calls are in flight at once (network latency > the
// debounce window), an older, slower request could resolve after a newer
// one and stomp its results with a stale/shorter-query result set. Only the
// most recently STARTED request is allowed to write to `suggestions`.
let suggestionsRequestId = 0

const fetchSuggestions = async (q: string) => {
  const requestId = ++suggestionsRequestId

  const { data: rankedIds, error: rankError } = await supabase
    .rpc('search_locations', { p_query: q, p_limit: 6 })

  if (requestId !== suggestionsRequestId) return // superseded by a newer keystroke

  if (rankError || !rankedIds || rankedIds.length === 0) {
    suggestions.value = []
    return
  }

  const ids = rankedIds.map((r: { id: number }) => r.id)
  const { data, error } = await supabase
    .from('locations')
    .select('id, name, address, type_id')
    .eq('approved', true)
    .eq('is_archived', false)
    .in('id', ids)

  if (requestId !== suggestionsRequestId) return // superseded by a newer keystroke

  if (error || !data) {
    suggestions.value = []
    return
  }

  // Preserve the RPC's relevance order — .in() does not.
  const mapped: LocationSuggestion[] = data.map((d: any) => ({
    id: d.id,
    name: d.name,
    address: d.address,
    typeId: d.type_id
  }))
  const byId = new Map(mapped.map(d => [d.id, d]))
  suggestions.value = ids
    .map((id: number) => byId.get(id))
    .filter((s: LocationSuggestion | undefined): s is LocationSuggestion => !!s)
}

watch(searchQuery, (q) => {
  if (suggestionsTimeout) clearTimeout(suggestionsTimeout)
  const trimmed = q.trim()
  if (trimmed.length < 2) {
    suggestions.value = []
    return
  }
  suggestionsTimeout = setTimeout(() => {
    fetchSuggestions(trimmed)
  }, 250)
})

const selectSuggestion = (s: LocationSuggestion) => {
  searchQuery.value = s.name
  suggestions.value = []
  isSearchFocused.value = false
  onSearchCommit()
}

const onSearchCommit = async () => {
  if (!mapInstance) return

  const q = searchQuery.value.trim()
  if (!q) return

  // Committing a search always dismisses the suggestions dropdown.
  isSearchFocused.value = false
  suggestions.value = []

  // Log the committed search query
  ActivityLogService.log("explore_search_query", {
    query: q,
    committed: true
  });

  // Search only runs on commit (Go / Enter) — typing alone never filters or
  // queries anything, so results don't jump around as the user types.
  committedSearchQuery.value = q

  // 1️⃣ Local DB match FIRST. Always (re)run the DB search so results
  // reflect the exact committed query rather than stale local state — and
  // await the real result instead of racing ahead to the paid geocode
  // fallback, which was showing an unrelated Google-geocoded pin for places
  // that actually exist in our own DB (e.g. "kuo zhang" vs "Kuo Zang").
  await runRemoteLocationSearch(q, false)

  const hasLocalMatch = sortedLocations.value.length > 0
  if (hasLocalMatch) {
    console.log('[SEARCH] Local DB match', {
      query: q,
      count: sortedLocations.value.length,
      firstId: sortedLocations.value[0]?.id
    })

    const first = sortedLocations.value[0]
    if (first) {
      selectPlace(first)
    }
    return
  }

  // 2️⃣ Same-query protection
  if (lastGeocodeQuery.value === q) {
    console.log('[SEARCH] Blocked — duplicate query', q)
    return
  }

  // 3️⃣ Spam / cooldown protection
  const now = Date.now()

  if (isGeocoding.value) {
    console.log('[SEARCH] Blocked — geocode in progress', q)
    return
  }

  if (now - lastGeocodeAt.value < GEOCODE_COOLDOWN_MS) {
    console.log('[SEARCH] Blocked — cooldown', {
      query: q,
      remainingMs: GEOCODE_COOLDOWN_MS - (now - lastGeocodeAt.value)
    })
    return
  }

  isGeocoding.value = true
  lastGeocodeAt.value = now
  lastGeocodeQuery.value = q

  try {
    // 4️⃣ Paid fallback
    console.log('[SEARCH] Geocode fallback', q)
    await geocodeAddress(q)
  } finally {
    isGeocoding.value = false
  }
}



const showSearchToast = async (message: string) => {
  const toast = await toastController.create({
    message,
    duration: 1500,
    position: 'top'
  })
  await toast.present()
}

const showAddressToast = async () => {
  await showSearchToast(
    isGeocoding.value ? t('explore.searchWait') : t('explore.searchMap')
  )
}


const geocodeAddress = async (query: string) => {
  await showAddressToast()
  try {
    const geocoderInstance = geocoder || new google.maps.Geocoder()

    const res = await geocoderInstance.geocode({
      address: query,
      region: 'TW',
      bounds: mapInstance?.getBounds() ?? undefined
    })

    const place = res.results?.[0]
    if (!place) {
      await showSearchToast(t('explore.searchNotFound', { query }))
      return
    }

    const loc = place.geometry.location
    const latLng = {lat: loc.lat(), lng: loc.lng()}

    // Move map
    followUser.value = false
    mapInstance!.panTo(latLng)
    mapInstance!.setZoom(17)

    // Drop / move temp marker
    if (advancedMarkerLib) {
      if (addressMarker.value) {
        addressMarker.value.position = latLng
        addressMarker.value.map = mapInstance
      } else {
        const dot = document.createElement('div')
        dot.className = 'user-location-dot' // reuse style

        addressMarker.value =
            new advancedMarkerLib.AdvancedMarkerElement({
              position: latLng,
              map: mapInstance!,
              content: dot,
              title: place.formatted_address
            })
      }
    }

    // Optional InfoWindow
    if (infoWindow) {
      infoWindow.setContent(`
        <strong>${place.formatted_address}</strong>
      `)
      resetCardFlip()
      infoWindow.open(mapInstance, addressMarker.value!)
    }

    ActivityLogService.log("explore_address_search", {
      query,
      address: place.formatted_address,
      lat: latLng.lat,
      lng: latLng.lng
    })
  } catch (err) {
    console.warn("Geocode failed", err)
  }

  // Reset DB filters after successful address search
  searchQuery.value = ''
  activeCategoryIds.value = []

  focusedPlaceId.value = null
}


const isCampusTagSelected = computed(() => {
  if (!activeTag.value) return false
  return campusPartners.value.some(c => c.slug === activeTag.value)
})

const categoryIconMap = computed<Record<string, any>>(() => {
  const map: Record<string, any> = {}

  for (const t of locationTypes.value) {
    map[t.name] = placeTypeIcon(t) || locationOutline
  }

  return map
})

// Custom image logo per category, takes priority over emoji/icon when set
const categoryImageMap = computed<Record<string, string>>(() => {
  const map: Record<string, string> = {}

  for (const t of locationTypes.value) {
    if (t.icon_url) {
      map[t.name] = t.icon_url
    }
  }

  return map
})

const topOffset = computed(() => {
  let offset = 12; // base padding

  if (isNative.value && !isAdFree.value) {
    offset += 120; // 👈 your AdMob height
  }

  return `${offset}px`;
});

const sortLabel = computed(() => {
  if (sortBy.value === 'nearest') return 'Nearest'
  if (sortBy.value === 'recent') return 'Recent'
  if (sortBy.value === 'trending') return 'Trending'
  if (sortBy.value === 'popular') return 'Hot'
  if (sortBy.value === 'for_you') return 'For You'
  return 'Sort'
})

const sortIcon = computed(() => {
  if (sortBy.value === 'nearest') return locationOutline
  if (sortBy.value === 'recent') return timeOutline
  if (sortBy.value === 'trending') return trendingUpOutline
  if (sortBy.value === 'popular') return flameOutline
  if (sortBy.value === 'for_you') return sparklesOutline
  return filterOutline
})

// For You functions
async function loadForYouReason() {
  const user = (await supabase.auth.getUser()).data.user
  if (!user) return

  const {data} = await supabase.rpc(
      'get_user_place_preferences',
      {p_user_id: user.id}
  )

  if (data && data.length > 0) {
    forYouReason.value = data[0].reason
    forYouCategories.value = data[0].categories || []
    forYouSearchTerms.value = data[0].search_terms || []
    forYouTags.value = data[0].tags || []
  } else {
    forYouReason.value = null
    forYouCategories.value = []
    forYouSearchTerms.value = []
    forYouTags.value = []
  }
}

function dismissForYouInfo() {
  hideForYouInfo.value = true
  localStorage.setItem('hide_explore_for_you_info', '1')
}

const markerStyles = computed<Record<string, {
  color: string
  icon?: string
  imageUrl?: string
}>>(() => {
  const map: Record<string, any> = {}

  for (const t of locationTypes.value) {
    map[t.name] = {
      color: t.color ?? 'var(--ion-color-carrot)',
      icon: placeTypeIcon(t),
      imageUrl: t.icon_url ?? undefined
    }
  }

  return map
})

// No viewMode logic needed

/* ---------------- Utilities ---------------- */

const getDomEl = (node: Element | ComponentPublicInstance | null | undefined) =>
    ((node as ComponentPublicInstance | null)?.$el ?? node) as HTMLElement | null

// Distances are only shown when measured from the user, not from the map center
const formatKm = (n: number) => (Number.isFinite(n) && lastCalcLocation.value ? n.toFixed(2) : '–')

const MAX_VISIBLE_TAGS = 2
const visibleTags = (tags: string[] | undefined | null) => (tags || []).slice(0, MAX_VISIBLE_TAGS)
const extraTagsCount = (tags: string[] | undefined | null) => Math.max(0, (tags || []).length - MAX_VISIBLE_TAGS)

/** For event cards: from where the person is, like the place cards. Unknown without a location. */
const eventDistanceKm = (e: { lat?: number | null; lng?: number | null }) => {
  if (!userLocation.value || e.lat == null || e.lng == null) return undefined
  const km = getDistanceInKm({ lat: e.lat, lng: e.lng })
  return Number.isFinite(km) ? km : undefined
}

const getDistanceInKm = (locPos: LatLng) => {
  const refLoc = lastCalcLocation.value ?? mapCenter.value
  if (!refLoc || refLoc.lat === undefined || refLoc.lng === undefined) return Number.POSITIVE_INFINITY
  const lat1 = Number(refLoc.lat)
  const lng1 = Number(refLoc.lng)
  const lat2 = Number(locPos.lat)
  const lng2 = Number(locPos.lng)
  
  if (isNaN(lat1) || isNaN(lng1) || isNaN(lat2) || isNaN(lng2)) return Number.POSITIVE_INFINITY

  const R = 6371
  const dLat = (lat2 - lat1) * Math.PI / 180
  const dLon = (lng2 - lng1) * Math.PI / 180
  const a = Math.sin(dLat / 2) ** 2 +
      Math.cos(lat1 * Math.PI / 180) *
      Math.cos(lat2 * Math.PI / 180) *
      Math.sin(dLon / 2) ** 2
  return R * (2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)))
}

// ✅ initialize dayjs
dayjs.extend(relativeTime)
dayjs.extend(utc)
dayjs.extend(timezone)

function fromNowToTaipei(dateString?: string) {
  if (!dateString) return ''
  // A relative time ("3 days ago") is the same in every time zone, so no .tz()
  // conversion (the slow part) is needed.
  return dayjs.utc(dateString).fromNow()
}

const displayedLocations = computed(() => {
  // if one place is focused → only show that
  if (focusedPlaceId.value !== null) {
    return sortedLocations.value.filter(l => l.id === focusedPlaceId.value)
  }
  return sortedLocations.value
})

// True when the map carousel holds only gold partners because the current
// viewport has no regular places.
const mapShowsGoldOnly = computed(() =>
  viewMode.value === 'map' &&
  mapReady.value &&
  !!currentMapBounds.value &&
  visibleMapLocations.value.length > 0 &&
  visibleMapLocations.value.every(p => p.partner_tier?.toLowerCase() === 'gold')
)

const MAP_STRIP_MAX_CARDS = 25

// Ionic shows an entering page only once every Ionic component inside it has
// initialized; 25 cards' worth of icons and buttons held the first open for
// about a second on mid-range phones. Only ~2 cards fit on screen, so the
// first frame renders a few and the rest follow once the page is in.
const STRIP_FIRST_PAINT_CARDS = 4
const stripRenderLimit = ref(STRIP_FIRST_PAINT_CARDS)
const renderFullStrip = () => { stripRenderLimit.value = MAP_STRIP_MAX_CARDS + 2 }

const visibleMapLocations = computed(() => {
  if (viewMode.value !== 'map') {
    return displayedLocations.value
  }
  // Before the map (or its first bounds) exists, show the first cards only.
  // This used to return every loaded place when the map wasn't there yet
  // (`mapInstance` isn't reactive), rendering 150-400 cards on open and
  // blocking the first paint for seconds on mid-range phones.
  const bounds = currentMapBounds.value
  if (!mapReady.value || !bounds) {
    return displayedLocations.value.slice(0, MAP_STRIP_MAX_CARDS)
  }

  const extendedBounds = padBounds(bounds, 0.15) // 15% buffer

  // Gold partners bypass the viewport here too (same rule as the list
  // view's boundsFilteredLocations) — otherwise whichever gold partner the
  // rotation timer picks next just vanishes from this carousel the moment
  // it's outside the current map view, and a random regular place leads
  // instead until rotation cycles back to a gold that happens to be visible.
  // The viewport decides what's listed. The only exception is ONE gold
  // partner from outside it (the first in sort order, i.e. the featured
  // one) so sponsorship still gets its slot without drowning out the
  // places actually on screen.
  let outOfViewGoldKept = false
  let filtered = displayedLocations.value.filter(p => {
    if (boundsContainPoint(extendedBounds, p.position)) return true
    if (p.partner_tier?.toLowerCase() !== 'gold' || outOfViewGoldKept) return false
    outOfViewGoldKept = true
    return true
  })

  // Navigation mode: only places really near the user, plus tiered partners
  const me = userLocation.value
  if (navActive.value && me) {
    filtered = filtered.filter(p => p.partner_tier || metersBetween(me, p.position) <= NAV_NEAR_M)
  }

  // Limit to max 25 cards to keep DOM lightweight
  const maxCards = MAP_STRIP_MAX_CARDS

  // Keep the card of a place the user tapped, so it doesn't disappear when its
  // place is outside the map view (not one only highlighted by scrolling)
  if (selectedPlace.value && selectedPlace.value.id === pinnedPlaceId.value) {
    const isSelectedVisible = filtered.some(p => p.id === selectedPlace.value!.id)
    if (!isSelectedVisible) {
      const selPlace = displayedLocations.value.find(p => p.id === selectedPlace.value!.id)
      if (selPlace) {
        // After the featured partner, never ahead of it: the strip scrolls to the picked card anyway
        const lead = filtered[0]?.partner_tier ? 1 : 0
        filtered = [...filtered.slice(0, lead), selPlace, ...filtered.slice(lead)]
      }
    }
  }

  filtered = filtered.slice(0, maxCards)

  // The place the follow-mode bubble is showing always gets a card, even when
  // it falls outside the 25-card cap, so the strip can scroll to it
  const nearbyId = nearbyCardId.value
  if (nearbyId !== null && !filtered.some(p => p.id === nearbyId)) {
    const np = displayedLocations.value.find(p => p.id === nearbyId)
    if (np) filtered = [np, ...filtered]
  }
  return filtered
})


const setCardRef = (id: number): VNodeRef =>
    ((el: Element | ComponentPublicInstance | null) => {
      cardRefs.value[id] = el
    }) as VNodeRef

const onImageError = (e: Event) => {
  const img = e.currentTarget as HTMLImageElement | null
  if (!img) return
  // A new-style place photo whose thumbnail is missing: retry once with the full image.
  const fullUrl = placeThumbFallbackUrl(img.src)
  if (fullUrl && img.dataset.thumbFallback !== '1') {
    img.dataset.thumbFallback = '1'
    img.src = fullUrl
    return
  }
  img.onerror = null
  img.src = PLACEHOLDER
}

const carrotRippleClusterRenderer: Renderer = {
  render: ({count, position}: Cluster) => {
    // Color based on count
    let bg = "rgba(255, 159, 64, 1)" // light orange
    if (count > 50) bg = "rgba(255, 87, 34, 1)" // carrot orange
    if (count > 100) bg = "rgba(220, 53, 69, 1)" // red

    const div = document.createElement("div")
    div.style.background = bg
    div.style.color = "white"
    div.style.borderRadius = "50%"
    div.style.display = "flex"
    div.style.alignItems = "center"
    div.style.justifyContent = "center"
    div.style.width = "40px"
    div.style.height = "40px"
    div.style.fontSize = "14px"
    div.style.fontWeight = "bold"
    div.style.boxShadow = "0 3px 6px rgba(0,0,0,0.2)"
    div.style.transition = "transform 0.3s ease"
    div.textContent = String(count)

    // After a Places / Events switch the number bubbles pop in too
    if (document.body.classList.contains('map-swap')) popIn(div)

    return new google.maps.marker.AdvancedMarkerElement({
      position,
      content: div
    })
  },
}

const darkenColor = (color: string, amount = 0.35) => {
  // HEX format
  if (color.startsWith('#')) {
    const hex = color.replace('#', '')
    if (hex.length !== 6) return color

    const r = parseInt(hex.substring(0, 2), 16)
    const g = parseInt(hex.substring(2, 4), 16)
    const b = parseInt(hex.substring(4, 6), 16)

    const dark = (v: number) => Math.max(0, Math.floor(v * (1 - amount)))

    return `rgb(${dark(r)}, ${dark(g)}, ${dark(b)})`
  }

  // rgb / rgba format
  const match = color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/)
  if (match) {
    const r = Number(match[1])
    const g = Number(match[2])
    const b = Number(match[3])

    const dark = (v: number) => Math.max(0, Math.floor(v * (1 - amount)))

    return `rgb(${dark(r)}, ${dark(g)}, ${dark(b)})`
  }

  // fallback (CSS var etc.)
  return color
}


const hexToRgba = (hex: string, alpha: number) => {
  // Handle CSS variables
  if (hex.startsWith('var(')) {
    return `rgba(var(--ion-color-carrot-rgb), ${alpha})`
  }
  // Handle hex colors
  let c = hex.replace('#', '')
  if (c.length === 3) {
    c = c[0] + c[0] + c[1] + c[1] + c[2] + c[2]
  }
  if (c.length !== 6) return `rgba(255, 159, 64, ${alpha})`
  const r = parseInt(c.substring(0, 2), 16)
  const g = parseInt(c.substring(2, 4), 16)
  const b = parseInt(c.substring(4, 6), 16)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

const buildInfoHtml = (p: Place) => {
  const baseColor =
      markerStyles.value[p.type]?.color ?? 'var(--ion-color-carrot)'

  const textColor = darkenColor(baseColor, 0.45)
  const imageUrl = markerStyles.value[p.type]?.imageUrl
  const typeMark = imageUrl
      ? `<img src="${imageUrl}" style="width:12px;height:12px;border-radius:50%;object-fit:cover;vertical-align:-1px;" alt="" />`
      : `<ion-icon icon="${markerStyles.value[p.type]?.icon ?? locationOutline}" aria-hidden="true" style="font-size:12px;vertical-align:-2px;"></ion-icon>`

  // Check dark mode
  const isDark = document.documentElement.classList.contains('ion-palette-dark')
  const textColorStyle = isDark ? 'color: var(--ion-color-light);' : 'color: var(--ion-color-dark);'
  const subTextColor = isDark ? '#a0a0a0' : '#6b7280'

  // Compact info window with small image
  return `
    <div style="max-width: 200px; padding: 4px; ${textColorStyle}">
      <img
        src="${p.image || '/placeholders/place.svg'}"
        alt="${p.name}"
        style="
          width: 100%;
          height: 80px;
          object-fit: cover;
          border-radius: 6px;
          margin-bottom: 6px;
        "
        onerror="this.src='/placeholders/place.svg';"
      />

      <strong style="display:block; font-size:14px; margin-bottom:4px; line-height: 1.3; ${textColorStyle}">
        ${p.name}
      </strong>

      <!-- Category badge -->
      <span
        style="
          display: inline-block;
          padding: 2px 8px;
          border-radius: 999px;
          font-size: 11px;
          font-weight: 500;
          color: ${textColor};
          border-width: 1px;
          border-style: solid;
          border-color: ${textColor};
          background: rgba(0,0,0,0.03);
        "
      >
        ${typeMark}&nbsp;${p.type}
      </span>
    </div>
  `
}
const createPinElement = (place: Place) => {
  const style: { color: string; icon?: string; imageUrl?: string } =
      markerStyles.value[place.type] ?? {
        color: "var(--ion-color-carrot)"
      }

  const wrapper = document.createElement("div")
  wrapper.className = "pin-wrapper"

  const pinHeadContent = style.imageUrl
      ? `<img src="${style.imageUrl}" class="pin-head-image" alt="" />`
      : `<ion-icon icon="${style.icon ?? locationOutline}" aria-hidden="true"></ion-icon>`

  wrapper.innerHTML = `
    <div class="pin">
      <div class="pin-head">
        ${pinHeadContent}
      </div>
      <div class="pin-body" style="background:${style.color}"></div>
    </div>
  `

  return wrapper
}


const applyInfoWindowDarkClass = () => {
  const isDark = document.documentElement.classList.contains('ion-palette-dark')
  const iw = document.querySelector('.gm-style-iw-c')
  if (iw) iw.classList.toggle('dark-infowindow', isDark)
}

// Resolve the actual host element from a ref that may be a component or an element
const asEl = (node: unknown): HTMLElement | null => {
  if (!node) return null
  const maybeCmp = node as { $el?: Element }
  return ((maybeCmp && '$el' in maybeCmp && (maybeCmp.$el as unknown)) ? maybeCmp.$el : (node as Element)) as HTMLElement
}

// While following the user (or navigating), the strip drifts to a card far from the front when the "you're
// near" bubble or a swipe moves it. After a few quiet seconds it slides back to the first, nearest card.
// A card the user picked (tapped pin, search result) is left alone.
const STRIP_IDLE_RETURN_MS = 5000
let stripIdleTimer: ReturnType<typeof setTimeout> | null = null
// Scrolls the strip to the nearest regular place: the strip is sorted by distance, but tiered
// partners are pinned in front of it. Falls back to the very first card when every card is a
// partner's. `smooth` false jumps there at once.
const scrollStripToNearest = (smooth = true) => {
  const el = contentRef.value as HTMLElement | null
  if (!el) return
  const nearest = visibleMapLocations.value.find(p => !p.partner_tier) ?? visibleMapLocations.value[0]
  const cardEl = nearest ? getDomEl(cardRefs.value[nearest.id]) as HTMLElement | null : null
  let target = 0
  if (cardEl) {
    const left = el.getBoundingClientRect().left
    // line the card up with the strip's own left padding (where the first card normally sits)
    const pad = parseFloat(getComputedStyle(el).paddingLeft) || 0
    target = Math.max(0, el.scrollLeft + (cardEl.getBoundingClientRect().left - left) - pad)
  }
  if (Math.abs(el.scrollLeft - target) < 8) return
  isProgrammaticScroll = true
  el.scrollTo({ left: target, behavior: smooth ? 'smooth' : 'auto' })
  setTimeout(() => { isProgrammaticScroll = false }, 800)
}
const returnStripToStart = () => {
  stripIdleTimer = null
  const el = contentRef.value as HTMLElement | null
  if (!el || !followUser.value || pinnedPlaceId.value !== null) return
  if (isUserScrollingList.value) { onStripScroll(); return } // still touching: wait again
  scrollStripToNearest()
}
const onStripScroll = () => {
  if (!followUser.value) return
  if (stripIdleTimer) clearTimeout(stripIdleTimer)
  stripIdleTimer = setTimeout(returnStripToStart, STRIP_IDLE_RETURN_MS)
}
onUnmounted(() => { if (stripIdleTimer) clearTimeout(stripIdleTimer) })

const scrollCardIntoView = async (id: number) => {
  await nextTick()

  const cardRef = cardRefs.value[id]
  const cardEl = getDomEl(cardRef)
  if (!cardEl || !contentRef.value) return

  const containerEl = contentRef.value as HTMLElement
  
  // For horizontal slider, we use scrollLeft
  const containerRect = containerEl.getBoundingClientRect()
  const cardRect = cardEl.getBoundingClientRect()
  
  const scrollOffset = containerEl.scrollLeft + (cardRect.left - containerRect.left) - (containerRect.width / 2) + (cardRect.width / 2)
  
  isProgrammaticScroll = true
  containerEl.scrollTo({
    left: scrollOffset,
    behavior: 'smooth'
  })

  // Reset after scroll likely finishes
  setTimeout(() => {
    isProgrammaticScroll = false
  }, 800)
}

/* ---------------- Roles ---------------- */
// Only "is someone signed in" is needed here (the save button), so read the
// local session instead of getUser(), which is a network round trip to the auth
// server on every Explore open. (A user_roles lookup that used to follow fed an
// isContributor flag nothing reads.)
const loadRole = async () => {
  const { data: { session } } = await supabase.auth.getSession()
  isLoggedIn.value = isMemberSession(session) // a guest is treated like a visitor
}

/* ---------------- Data ---------------- */
const lastFetchedBounds = ref<MapBounds | null>(null)
const wasLocationsCacheHit = ref(false)
let locationsFetchSeq = 0   // id of the latest fetch started
let appliedFetchSeq = 0     // id of the latest fetch whose response was applied

// The box the map will show when it opens, known before the map exists (see
// exploreStartBounds), so the places query starts right away.
const initialDataBounds = (): MapBounds => exploreStartBounds(userLocation.value)

// ---- Local cache of the user's home-area places (stale-while-revalidate) ----
const showingCachedPlaces = ref(false)

const homeCenter = () => exploreStartCenter(userLocation.value)

/** Render last session's places/categories immediately; fresh fetches replace them. */
function hydrateFromCache() {
  const cachedPlaces = loadCachedPlaces(homeCenter())
  if (cachedPlaces?.length && !locations.value.length) {
    locations.value = cachedPlaces.map(p => ({
      ...p,
      isOpen: calculateIsOpenStatus(p),
      createdFromNow: fromNowToTaipei(p.created_at)
    }))
    showingCachedPlaces.value = true
    loadingPlaces.value = false
    markOnce('explore:data')
    markOnce('explore:data-cache')
  }
  const cachedTypes = loadExploreCache<LocationType[]>(LOCATION_TYPES_CACHE_KEY)
  if (cachedTypes?.length && !locationTypes.value.length) {
    locationTypes.value = cachedTypes
    typesFromCache = true
    loadingCategories.value = false
  }
}

const fetchLocations = async (mapBounds?: MapBounds | null, force = false) => {
  const boundsToUse = mapBounds || (mapInstance?.getBounds() ? toPlainBounds(mapInstance.getBounds()!) : null)
  if (!boundsToUse) {
    loadingPlaces.value = false
    return
  }

  const paddedBounds = padBounds(boundsToUse, 0.50) // 50% buffer

  // Cache check: if not forcing, and new bounds are fully contained within lastFetchedBounds
  if (!force && lastFetchedBounds.value && boundsContainBounds(lastFetchedBounds.value, boundsToUse)) {
    wasLocationsCacheHit.value = true
    return
  }
  wasLocationsCacheHit.value = false
  // Cached places are already on screen: refresh them quietly, no skeleton.
  loadingPlaces.value = !showingCachedPlaces.value
  const seq = ++locationsFetchSeq

  // The warm-up (started while the user was on another tab) may already hold
  // these places: use them instead of downloading the same rows again.
  const warmed = force ? null : await takePrefetchedPlaces(boundsToUse)
  const { data, error } = warmed
    ? { data: warmed.rows, error: null }
    : await queryPlacesInBounds(paddedBounds, notifySlowConnection)
  const coveredBounds = warmed ? warmed.covered : paddedBounds

  // Out-of-order guard: drop this response only if a NEWER fetch's response has
  // already been applied. A merely newer fetch still in flight must not discard
  // it — the early pre-map fetch usually returns before the map's own first
  // fetch does, and showing its places immediately is the whole point.
  if (seq < appliedFetchSeq) return

  if (!error && data) {
    appliedFetchSeq = seq
    const typedData = data as unknown as LocationRow[]

    const mapped = typedData.map((loc: any) => {
      const p: Place = placeFromRow(loc)
      p.isOpen = calculateIsOpenStatus(p)
      p.createdFromNow = fromNowToTaipei(loc.created_at)
      return p
    })

    // If selectedPlace is not in the new results, preserve it in locations.value
    if (selectedPlace.value) {
      const isSelectedPresent = mapped.some(p => p.id === selectedPlace.value!.id)
      if (!isSelectedPresent) {
        const existingSelected = locations.value.find(p => p.id === selectedPlace.value!.id)
        if (existingSelected) {
          mapped.push(existingSelected)
        }
      }
    }

    // Partner locations bypass the viewport entirely (city-wide radius), so
    // re-merge them here on every fetch — otherwise panning the map would
    // wipe them out the moment this bounds-only query re-runs.
    if (partnerRadiusLocations.value.length) {
      const presentIds = new Set(mapped.map(p => p.id))
      for (const pl of partnerRadiusLocations.value) {
        if (!presentIds.has(pl.id)) {
          mapped.push(pl)
          presentIds.add(pl.id)
        }
      }
    }

    locations.value = mapped
    lastFetchedBounds.value = coveredBounds
    showingCachedPlaces.value = false
    markOnce('explore:data')
    markOnce('explore:data-network')
    persistPlacesCache(mapped, coveredBounds, homeCenter())
  } else if (error) {
    // Keep whatever markers are already on the map (e.g. offline) instead of
    // clearing them — just let the user know the refresh didn't go through.
    notifyFetchError(error)
  }

  initMarkers() // no-op until the map exists; initMap() builds them on ready
  loadingPlaces.value = false
}

async function fetchPartnerLocationsInRadius() {
  const center = userLocation.value
      ? { lat: userLocation.value.lat, lng: userLocation.value.lng }
      : (mapInstance?.getCenter() ? { lat: mapInstance.getCenter()!.lat(), lng: mapInstance.getCenter()!.lng() } : DEFAULT_CENTER)

  const { data, error } = await withTimeoutRetry<any[]>((signal) =>
    supabase.rpc('nearby_partner_locations', {
      center_lat: center.lat,
      center_lng: center.lng,
      radius_km: PARTNER_RADIUS_KM
    }).abortSignal(signal) as any,
    {onRetry: notifySlowConnection}
  )

  if (error || !data) return

  const mapped: Place[] = data.map((loc: any) => {
    const p: Place = {
      id: loc.id,
      name: loc.name,
      address: loc.address ?? null,
      position: {lat: loc.lat, lng: loc.lng},
      image: loc.image,
      typeId: loc.type_id,
      type: loc.location_type_name ?? '',
      view_count: loc.view_count ?? 0,
      partner_tier: loc.partner_tier,
      is_claimed: loc.is_claimed ?? false,
      created_at: loc.created_at,
      tags: loc.tags || [],
      opening_hours: loc.opening_hours,
      foodpanda_url: loc.foodpanda_url ?? null,
      ubereats_url: loc.ubereats_url ?? null,
      google_maps_url: loc.google_maps_url ?? null
    }
    p.isOpen = calculateIsOpenStatus(p)
    p.createdFromNow = fromNowToTaipei(loc.created_at)
    return p
  })

  partnerRadiusLocations.value = mapped

  // Merge immediately into whatever is already on screen so partners show up
  // without waiting for the next viewport fetch/pan.
  const presentIds = new Set(locations.value.map(p => p.id))
  const toAdd = mapped.filter(p => !presentIds.has(p.id))
  if (toAdd.length) {
    locations.value = [...locations.value, ...toAdd]
    initMarkers()
  }
}

// Work the first paint doesn't need waits until the places and the map are up
// (or 2.5 s at most), so on a slow connection it doesn't compete with them.
let deferredWorkStarted = false
function scheduleDeferredWork() {
  const run = () => {
    if (deferredWorkStarted) return
    deferredWorkStarted = true
    stopWatchingReady()
    clearTimeout(fallbackTimer)
    void fetchCampusPartners()
  }
  const fallbackTimer = setTimeout(run, 2500)
  const stopWatchingReady = watch(
    () => mapReady.value && !loadingPlaces.value,
    (ready) => { if (ready) setTimeout(run, 300) }
  )
}

// Trending order is only needed once someone picks the Trending sort.
let trendingFetched = false
const fetchTrendingPlaces = async () => {
  trendingFetched = true
  const oneDayAgo = Date.now() - (24 * 60 * 60 * 1000);
  const yesterday = new Date(oneDayAgo).toISOString();
  
  const { data, error } = await supabase
    .from('activity_log')
    .select('entity_id')
    .eq('entity_type', 'place')
    .in('activity_type', ['explore_place_detail_open', 'explore_place_card_click', 'explore_marker_click'])
    .gte('created_at', yesterday)

  if (!error && data) {
    const counts: Record<string, number> = {}
    data.forEach(log => {
      if (log.entity_id) {
        counts[log.entity_id] = (counts[log.entity_id] || 0) + 1
      }
    })
    
    trendingPlaceIds.value = Object.keys(counts)
      .sort((a, b) => counts[b] - counts[a])
      .map(id => parseInt(id))
  }
}
watch(sortBy, (sort) => {
  if (sort === 'trending' && !trendingFetched) void fetchTrendingPlaces()
}, { immediate: true })

const categories = computed(() => locationTypes.value)

// Government-partner-only categories (e.g. Indonesian Restaurant types) are
// surfaced solely under the "Government Partners" section of the filter
// modal, not in the regular Categories chip rows.
const GOV_PARTNER_CATEGORY_NAMES = ['Halal Indonesian Restaurant', 'Muslim-friendly Indonesian Restaurant']
const visibleCategories = computed(() => categories.value.filter(c => !GOV_PARTNER_CATEGORY_NAMES.includes(c.name)))
const govPartnerCategories = computed(() => categories.value.filter(c => GOV_PARTNER_CATEGORY_NAMES.includes(c.name)))

// Halal Restaurant (3) -> Halal Indonesian Restaurant (16)
// Muslim-friendly Restaurant (6) -> Muslim-friendly Indonesian Restaurant (17)
const CATEGORY_PARENT_TO_CHILD: Record<number, number> = { 3: 16, 6: 17 }

const toggleCategory = (cat: LocationType) => {
  const index = activeCategoryIds.value.indexOf(cat.id)

  if (index > -1) {
    // remove
    activeCategoryIds.value.splice(index, 1)
  } else {
    // add
    activeCategoryIds.value.push(cat.id)
  }

  ActivityLogService.log("explore_filter_category", {
    category_id: cat.id,
    category_ids: activeCategoryIds.value,
    category_name: cat.name
  })

  focusedPlaceId.value = null
  if (infoWindow) infoWindow.close()
}


/* ---------------- Map ---------------- */
/** Run `fn` once the browser has painted a frame (two rAFs, then a task). */
function afterNextPaint(fn: () => void) {
  let done = false
  const run = () => { if (!done) { done = true; fn() } }
  requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(run, 0)))
  setTimeout(run, 250) // rAF doesn't fire in a hidden/background page
}

let mapStartRequested = false
function startMapOnce() {
  if (mapStartRequested) return
  mapStartRequested = true
  afterNextPaint(initMap)
}

// The map stopped moving (its debounced idle event), or navigation mode has
// been gliding for a while: refresh the viewport bounds and load its places.
function onMapSettled() {
  if (mapInstance) {
    const gBounds = mapInstance.getBounds()
    const bounds = gBounds ? toPlainBounds(gBounds) : null
    currentMapBounds.value = bounds
    // Only re-anchor on the user's own pans/zooms (and the first idle), so
    // the strip doesn't re-sort while it drives programmatic map pans
    const c = mapInstance.getCenter()
    if (c && (isUserPanningMap.value || !mapCenter.value)) {
      mapCenter.value = { lat: c.lat(), lng: c.lng() }
    }
    if (bounds) {
      fetchLocations(bounds)
    }
    showLonePinCard()
  }
  isUserPanningMap.value = false // User finished manual interaction
}

const initMap = async () => {
  if (mapInstance) return   // guard

  await nextTick()          // wait for Vue render

  const el = document.getElementById('map')
  if (!el) {
    console.warn('[Map] #map not ready yet, retrying...')
    requestAnimationFrame(initMap)
    return
  }

  loading.value = true
  mapLoadFailed.value = false

  let Map: typeof google.maps.Map
  let marker: google.maps.MarkerLibrary
  let timeoutId: ReturnType<typeof setTimeout> | undefined
  try {
    // A dead or very slow connection must not leave the skeleton up forever.
    const timeout = new Promise<never>((_, reject) => {
      timeoutId = setTimeout(() => reject(new Error('Google Maps load timed out')), MAP_LOAD_TIMEOUT_MS)
    })
    const libs = await Promise.race([
      Promise.all([mapsLoader.importLibrary('maps'), mapsLoader.importLibrary('marker')]),
      timeout
    ])
    Map = libs[0].Map
    marker = libs[1]
  } catch (err) {
    console.warn('[Map] Google Maps failed to load:', err)
    loading.value = false
    mapLoadFailed.value = true
    releasePhotos()
    viewMode.value = 'list' // places still load without the map
    if (!locations.value.length) fetchLocations(initialDataBounds())
    return
  } finally {
    clearTimeout(timeoutId)
  }
  advancedMarkerLib = marker

  // Check for pre-existing fix to provide an "instant" map center
  const initialCenter = exploreStartCenter(userLocation.value)
  const initialZoom = exploreStartZoom(userLocation.value)

  // Light or dark map: Google only allows choosing this when the map is created
  // (see useMapColorScheme), so it is decided once, here.
  mapIsDark.value = wantsDarkMap(initialCenter, isDark.value)

  mapInstance = new Map(el, {
    center: initialCenter,
    zoom: initialZoom,
    // Keeps a fast pinch from flinging the map out to a repeating world view
    // it's hard to get back from. 6 still shows all of Taiwan and its islands.
    minZoom: 6,
    disableDefaultUI: true,
    mapId: MAP_ID,
    // Vector map (owner's choice, 2026-12-04): navigation mode tilts and turns
    // the map, which only the vector map can do. Raster tiles would arrive
    // 25-35% sooner (benchmarked 2026-12-03 with scripts/bench-explore.mjs:
    // 12.2 s -> 9.0 s on a first open over slow 4G), but then navigation mode
    // stays flat. Switching map type later means creating a second map, which
    // Google bills as an extra map load, so the type is chosen once, here.
    // Both types cost the same per load.
    ...(USE_VECTOR_MAP ? {} : { renderingType: google.maps.RenderingType.RASTER }),
    colorScheme: mapIsDark.value ? 'DARK' : 'LIGHT', // google.maps.ColorScheme values
    clickableIcons: false,
    gestureHandling: 'greedy'
  })
  if (mapIsDark.value) applyExploreStatusBar()

  // 🟦 IMMEDIATELY create user marker if loc is ready
  if (userLocation.value) {
    const dot = document.createElement('div')
    dot.className = 'user-location-dot'
    userMarker.value = new marker.AdvancedMarkerElement({
      position: initialCenter,
      map: mapInstance,
      content: dot,
      title: t('explore.userLocationTitle')
    })
    
    hasAutoCentered.value = true
  }

  infoWindow = new google.maps.InfoWindow()
  geocoder = new google.maps.Geocoder()

  // Create MarkerClusterer once
  clusterer = new MarkerClusterer({
    map: mapInstance,
    markers: [],
    renderer: carrotRippleClusterRenderer,
    algorithm: new SuperClusterAlgorithm({ radius: 80, maxZoom: 15 })
  })
  animateClusterChanges(mapInstance, clusterer)

  window.addEventListener('resize', handleResize)
  
  onUnmounted(() => {
    window.removeEventListener('resize', handleResize)
  })
  // ✅ Interaction Tracking: Stop list-to-map sync if user is touching map
  mapInstance.addListener('dragstart', () => {
    followUser.value = false // like Google Maps: dragging releases the lock
    isUserPanningMap.value = true
  })
  mapInstance.addListener('zoom_changed', () => {
    isUserPanningMap.value = true
    currentZoom.value = mapInstance?.getZoom() || 14
  })

  // ✅ Debounced idle listener (200ms) to update map viewport bounds reactive ref and trigger bounds-based fetching
  let idleTimeout: any = null;
  mapInstance.addListener('idle', () => {
    if (idleTimeout) clearTimeout(idleTimeout);
    idleTimeout = setTimeout(onMapSettled, 200);
  });

  loading.value = false
  mapReady.value = true
  markOnce('explore:map-ready')
  google.maps.event.addListenerOnce(mapInstance, 'tilesloaded', () => {
    markOnce('explore:tiles')
    releasePhotos()
  })

  // Data may already be in `locations` from the early pre-map fetch: build
  // its markers now, then fetch for the real viewport (a cache hit if the
  // early box already covers it).
  initMarkers()
  // (Skip if bounds aren't ready yet: the first idle event fetches instead,
  // and calling now would clear the loading state of an in-flight early fetch.)
  if (mapInstance.getBounds()) fetchLocations(null)
  fetchPartnerLocationsInRadius()
}

const retryMap = () => {
  mapLoadFailed.value = false
  loading.value = true
  initMap()
}

/**
 * Atomic cleanup for all campus-specific map overlays to prevent "zombie" elements
 */
function clearCampusOverlays() {
  campusOverlays.forEach(obj => {
    try {
      if (obj.setMap) obj.setMap(null)
      else if (obj.map !== undefined) obj.map = null
    } catch (e) {
      console.warn('[Map Cleanup] Failed to clear overlay', e)
    }
  })
  campusOverlays = []
  
  if (campusCircle.value) {
    campusCircle.value.setMap(null)
    campusCircle.value = null
  }
  if (campusLabel.value) {
    campusLabel.value.map = null
    campusLabel.value = null
  }
}

/**
 * Draws or removes a radius circle for campus partners
 */
function updateCampusCircle() {
  if (!mapInstance) return

  // 1. Force clear EVERYTHING before drawing anything new
  clearCampusOverlays()

  // 2. Draw ONLY if a campus tag is active
  if (activeTag.value === 'ntu' || activeTag.value === 'pu') {
    const coords = CAMPUS_COORDS[activeTag.value]
    
    const circle = new google.maps.Circle({
      strokeColor: '#FF0000',
      strokeOpacity: 0.25,
      strokeWeight: 2,
      fillColor: '#FF0000',
      fillOpacity: 0.05,
      map: mapInstance,
      center: coords,
      radius: 3000, 
      clickable: false
    })
    
    campusCircle.value = circle
    campusOverlays.push(circle)

    if (advancedMarkerLib) {
      const labelDiv = document.createElement('div')
      labelDiv.className = 'campus-radius-label'
      const campusName = activeTag.value === 'ntu' ? 'NTU' : 'PU'
      labelDiv.innerHTML = `
        <div class="walk-label-content">
          <div class="campus-title-small">${t('explore.campusRadiusTitle', { name: campusName.toUpperCase() })}</div>
          <div class="walk-info-row">
            <span class="walk-text">${t('explore.walkingRadius')}</span>
          </div>
        </div>
      `

      const label = new advancedMarkerLib.AdvancedMarkerElement({
        position: coords,
        content: labelDiv,
        map: mapInstance,
        zIndex: 5
      })
      
      campusLabel.value = label
      campusOverlays.push(label)
    }
  }
}


const markerCache = new Map<number, google.maps.marker.AdvancedMarkerElement>()

const initMarkers = (places: Place[] = sortedLocations.value) => {
  if (!mapInstance || !advancedMarkerLib) return

  // 1. Clear out markers no longer present in the updated places list
  const placesIds = new Set(places.map(p => p.id))
  const idsToRemove: number[] = []
  
  markerMap.forEach((_, id) => {
    if (!placesIds.has(id)) {
      idsToRemove.push(id)
    }
  })

  idsToRemove.forEach(id => {
    const marker = markerMap.get(id)
    if (marker) {
      marker.map = null
    }
    markerMap.delete(id)
  })

  // 2. Add or reuse markers for the updated places list
  const markersToCluster: google.maps.marker.AdvancedMarkerElement[] = []

  places.forEach((loc) => {
    let marker = markerCache.get(loc.id)

    if (!marker) {
      const iconHTML = createPinElement(loc)
      marker = new advancedMarkerLib!.AdvancedMarkerElement({
        position: loc.position,
        content: iconHTML,
        title: `${placeTypeLabel(loc.type)}: ${loc.name}`
      })

      marker.addListener('click', () => {
        ActivityLogService.log("explore_marker_click", {
          id: loc.id,
          name: loc.name,
          type: loc.type,
          lat: loc.position.lat,
          lng: loc.position.lng
        })
        if (searchQuery.value && !loc.name.toLowerCase().includes(searchQuery.value.toLowerCase())) {
          searchQuery.value = ''
        }
        selectPlace(loc)
      })

      markerCache.set(loc.id, marker)
    }

    markerMap.set(loc.id, marker)
    markersToCluster.push(marker)

    // Check for pending info window (reliability fix)
    if (loc.id === pendingInfoWindowPlaceId.value && infoWindow && mapInstance) {
      infoWindow.setContent(buildInfoHtml(loc))
      resetCardFlip()
      infoWindow.open(mapInstance, marker)
      popInfoWindowIn()
      setTimeout(applyInfoWindowDarkClass, 50)
      pendingInfoWindowPlaceId.value = null
    }
  })

  // 3. Update the clusterer's markers natively
  if (clusterer) {
    // One redraw, not two: clearing with a redraw drew an empty map in between,
    // so every pin looked newly arrived and popped up again on each data
    // refresh (3-4 times while Explore opened).
    clusterer.clearMarkers(true)
    if (!eventsMode.value) clusterer.addMarkers(markersToCluster)
    else clusterer.render()
  }
  if (markersToCluster.length) markOnce('explore:pins')

  // 4. Fit bounds ONLY for a text search
  // Category/tag pills only filter what is in the current view; they never move the map.
  // A text search may still re-frame it.
  const isFiltered = !!searchQuery.value.trim()
  // Only re-frame when the user changed the filter, and only if nothing that matches
  // is already on screen. Otherwise every pan/zoom loads more matches, which re-fit
  // the map wider, which loads more... until the whole island is in view.
  const viewBounds = mapInstance?.getBounds()
  const alreadyVisible = !!viewBounds && places.some(p => viewBounds.contains(p.position))
  if (isFiltered && places.length > 0 && !hasCenteredInitiallyVisible && alreadyVisible) {
    hasCenteredInitiallyVisible = true
  }
  if (isFiltered && places.length > 0 && !hasCenteredInitiallyVisible) {
    const fitBounds = new google.maps.LatLngBounds()
    places.forEach(p => fitBounds.extend(p.position))
    if (fitBounds && mapInstance) {
      mapInstance.fitBounds(fitBounds)
    }

    google.maps.event.addListenerOnce(mapInstance, 'idle', () => {
      if (mapInstance!.getZoom()! > 17) mapInstance!.setZoom(17)
    })
    hasCenteredInitiallyVisible = true
  }
}

let hasCenteredInitiallyVisible = false;

// Final centerOnUser trigger or modal resize logic
// viewMode was removed, so we only need resize logic if general state change occurs, 
// usually IonModal handles its own viewport.

watch(searchQuery, q => {
  if (!q && addressMarker.value) {
    addressMarker.value.map = null
    addressMarker.value = null
  }
})

/* ---------------- Interactions ---------------- */
// Is the card already up on this pin? Reopening it would replay the pop-in.
const isCardShowingOn = (marker: google.maps.marker.AdvancedMarkerElement) =>
  infoWindow?.get('anchor') === marker &&
  infoWindowPopEls().some(el => el.isConnected && !el.classList.contains('iw-pop-out'))

const bindInfoWindowActions = (place: Place) => {
  applyInfoWindowDarkClass()

  // Bind once per rendered card, so a second tap doesn't double the handlers
  const shareBtn = document.querySelector<HTMLElement>('.share-btn')
  const navigateBtn = document.querySelector<HTMLElement>('.navigate-btn')
  if (shareBtn?.dataset.bound || navigateBtn?.dataset.bound) return
  if (shareBtn) shareBtn.dataset.bound = '1'
  if (navigateBtn) navigateBtn.dataset.bound = '1'

  shareBtn?.addEventListener('click', () => {
    ActivityLogService.log("explore_share_place", { id: place.id, name: place.name });
    sharePlace({
      name: place.name,
      type: place.type,
      imageUrl: place.image || '/placeholders/place.svg',
      lat: place.position.lat,
      lng: place.position.lng,
      address: place.address,
      google_maps_url: place.google_maps_url
    })
  })

  navigateBtn?.addEventListener('click', () => {
    ActivityLogService.log("explore_navigate_click", { id: place.id, name: place.name });
  })
}

// When a single pin is left on screen, open its card without a tap. The id is
// remembered so a card the user closed doesn't keep coming back.
let lonePinId: number | null = null
let lonePinCardOpen = false // false once the user picks a place themselves
const showLonePinCard = () => {
  // The place pins are off the map in Events, but still known: no place card there
  if (!mapInstance || !infoWindow || viewMode.value !== 'map' || eventsMode.value) return
  const bounds = mapInstance.getBounds()
  if (!bounds) return

  const inView: number[] = []
  markerMap.forEach((marker, id) => {
    if (marker.position && bounds.contains(marker.position)) inView.push(id)
  })
  const id = inView.length === 1 ? inView[0] : null
  if (id === lonePinId) return

  // Close the card we opened, unless something else has taken over the window
  const previous = lonePinId === null ? undefined : markerMap.get(lonePinId)
  if (lonePinCardOpen && previous && infoWindow.get('anchor') === previous) {
    infoWindow.close()
  }
  lonePinId = id
  lonePinCardOpen = false

  const place = id === null ? undefined : locations.value.find(p => p.id === id)
  const marker = id === null ? undefined : markerMap.get(id)
  // The "you're near" bubble has priority over this
  if (!place || !marker || nearbyActiveId !== null || isCardShowingOn(marker)) return

  selectedPlace.value = place
  lastPannedId = place.id
  void scrollCardIntoView(place.id)
  infoWindow.setContent(buildInfoHtml(place))
  resetCardFlip()
  infoWindow.open(mapInstance, marker)
  lonePinCardOpen = true
  popInfoWindowIn()
  setTimeout(() => bindInfoWindowActions(place), 50)
}

// In navigation mode the camera stays on the user, so a pin near the top of the screen would open
// its card above the visible area (under the top bar, or off screen). Put the card just below the
// pin instead (no tail, which only points the right way when the card is above).
const resetCardFlip = () => {
  document.body.classList.remove('iw-flipped')
  document.body.style.setProperty('--iw-flip-shift', '0px')
}
const flipCardBelowIfCut = (marker: google.maps.marker.AdvancedMarkerElement) => {
  if (!navActive.value) return
  setTimeout(() => { // after Google has laid the card out
    const card = document.querySelector<HTMLElement>('.gm-style-iw-c')
    const pinEl = (marker.content as HTMLElement | null)?.querySelector?.('.pin') as HTMLElement | null
    if (!card || !pinEl || !infoWindow) return
    const pin = pinEl.getBoundingClientRect()
    const barBottom = (searchRowRef.value as HTMLElement | null)?.getBoundingClientRect().bottom ?? 120
    // The card normally sits ~11px above the pin's top; the pin is 46px tall. (The pin's bottom
    // edge stays put while the tap bump scales it, so measure from there.)
    const cardTop = pin.bottom - 46 - 11 - card.offsetHeight
    if (cardTop >= barBottom + 8) return
    // slide the card (CSS only, Google's own positioning is not touched) to just below the pin
    document.body.style.setProperty('--iw-flip-shift', `${46 + 22 + card.offsetHeight}px`)
    document.body.classList.add('iw-flipped')
  }, 120)
}
// A small burst of four-point sparkles around the tapped pin (carrot and gold only, brand palette).
// Skipped when the device asks for reduced motion. They remove themselves after the animation.
const SPARKLE_COLORS = ['#E67E22', '#EA9550', '#FACC15', '#F59E0B']
const burstSparkles = (marker: google.maps.marker.AdvancedMarkerElement) => {
  const wrap = marker.content as HTMLElement | null
  if (!wrap || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
  wrap.classList.add('pin-sparkling') // lifts the pin's paint clipping while the sparkles fly
  const count = 8
  const made: HTMLElement[] = []
  for (let i = 0; i < count; i++) {
    const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5
    const dist = 26 + Math.random() * 16
    const el = document.createElement('span')
    el.className = 'pin-spark'
    el.style.setProperty('--dx', `${Math.round(Math.cos(angle) * dist)}px`)
    el.style.setProperty('--dy', `${Math.round(Math.sin(angle) * dist)}px`)
    el.style.setProperty('--s', `${(0.7 + Math.random() * 0.7).toFixed(2)}`)
    el.style.setProperty('--c', SPARKLE_COLORS[i % SPARKLE_COLORS.length])
    el.style.animationDelay = `${Math.round(Math.random() * 60)}ms`
    wrap.appendChild(el)
    made.push(el)
  }
  setTimeout(() => { made.forEach(e => e.remove()); wrap.classList.remove('pin-sparkling') }, 900)
}

const CARD_MOVE_MAX_MS = 450 // longest the card waits for the map to settle after a pin tap
const selectPlace = (place: Place) => {
  eventsMode.value = false // opening a place (a tap or a link) returns to Places
  nearbyActiveId = null // user took over the info window
  nearbyCloseToken++
  if (nearbyTimer) { clearTimeout(nearbyTimer); nearbyTimer = null }
  lonePinCardOpen = false
  selectedPlace.value = place
  pinnedPlaceId.value = place.id
  lastPannedId = place.id
  
  // Track this place as visited for For You recommendations
  if (!visitedPlaceIds.value.includes(place.id)) {
    visitedPlaceIds.value.push(place.id)
  }
  
  scrollCardIntoView(place.id)

  if (!mapInstance) return

  const currentZoom = mapInstance.getZoom() || 14
  const targetZoom = currentZoom < 16 ? 17 : currentZoom
  
  // Calculate offset to center info card (~100px North)
  const latOffset = 100 * 360 / (256 * Math.pow(2, targetZoom))
  
  const m = markerMap.get(place.id)
  // Does the camera have to move? Only when the map is zoomed far out, or the pin sits where its
  // card would not fit (too near the top bars / bottom cards / a side). Otherwise the card opens
  // straight away on the pin and the map stays put (the window's own auto-pan covers any slack).
  let needMove = false
  if (!navActive.value) {
    followUser.value = false
    const bounds = mapInstance.getBounds()
    if (targetZoom !== currentZoom || !bounds) {
      needMove = true
    } else {
      const ne = bounds.getNorthEast(), sw = bounds.getSouthWest()
      const ny = (ne.lat() - place.position.lat) / (ne.lat() - sw.lat()) // 0 = top edge, 1 = bottom edge
      const nx = (place.position.lng - sw.lng()) / (ne.lng() - sw.lng())
      needMove = ny < 0.3 || ny > 0.78 || nx < 0.12 || nx > 0.88
    }
  }
  const moveMap = () => {
    if (!mapInstance) return
    mapInstance.panTo({ lat: place.position.lat + latOffset, lng: place.position.lng })
    mapInstance.setZoom(targetZoom)
  }
  const openCard = () => {
    if (selectedPlace.value?.id !== place.id || !infoWindow || !mapInstance || !m) return
    if (!isCardShowingOn(m)) {
      infoWindow.setOptions({ disableAutoPan: needMove }) // when we moved the map it is already framed
      resetCardFlip()
      infoWindow.setContent(buildInfoHtml(place))
      infoWindow.open(mapInstance, m)
      flipCardBelowIfCut(m)
      popInfoWindowIn()
      if (!navActive.value) setTimeout(() => infoWindow?.setOptions({ disableAutoPan: false }), 600)
    }
    // Wait for DOM to render to attach button listeners
    setTimeout(() => {
      if (selectedPlace.value?.id === place.id) bindInfoWindowActions(place)
    }, 50)
  }

  if (m && infoWindow && mapInstance) {
    // The pin answers the tap at once. When the map has to move, the card waits until it has
    // settled, so it springs out of the pin standing still (a card opened mid-move trails its
    // pin). When nothing has to move the card opens straight away.
    const pinEl = (m.content as HTMLElement | null)?.querySelector?.('.pin') as HTMLElement | null
    if (pinEl) { pinEl.classList.remove('pin-bump'); void pinEl.offsetWidth; pinEl.classList.add('pin-bump') }
    burstSparkles(m)
    if (needMove) {
      moveMap()
      let opened = false
      const go = () => { if (opened) return; opened = true; openCard() }
      // 'idle' fires when the move ends; the short wait skips an idle left over from before it
      setTimeout(() => { if (mapInstance) google.maps.event.addListenerOnce(mapInstance, 'idle', go) }, 120)
      setTimeout(go, CARD_MOVE_MAX_MS) // never wait longer than this, whatever the map does
    } else {
      openCard()
    }
  } else {
    if (!navActive.value) moveMap()
    if (infoWindow) {
      // Marker not in DOM yet (off-screen)? Set pending and let initMarkers pick it up after the pan
      pendingInfoWindowPlaceId.value = place.id
    }
  }
}

const initCardObserver = () => {
  if (!contentRef.value) {
    // Retry once if Ref is not defined yet (Vue rendering race)
    nextTick(() => {
      if (contentRef.value) initCardObserver()
    })
    return
  }
  
  const currentRoot = (contentRef.value as HTMLElement)
  
  // Proper cleanup if root changes or if we want a fresh start
  if (cardObserver && (cardObserver as any).root !== currentRoot) {
    cardObserver.disconnect()
    cardObserver = null
  }

  if (!cardObserver) {
    cardObserver = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting && entry.intersectionRatio >= 0.4) {
          const id = Number(entry.target.getAttribute('data-id'))
          const p = locations.value.find(l => l.id === id)
          
          if (p) {
            // 1. Always update the UI highlight (orange border)
            if (selectedPlace.value?.id !== id) {
              selectedPlace.value = p
            }
            
            // 2. SMART CAMERA CONTROL: Only pan map once per highlighted card
            // - Only if user is manually swiping (isUserScrollingList)
            // - AND not currently dragging the map (isUserPanningMap)
            // - AND we haven't already panned to this specific ID
            if (isUserScrollingList.value && !isUserPanningMap.value && lastPannedId !== p.id) {
              lastPannedId = p.id
              
              requestAnimationFrame(() => {
                if (mapInstance && isUserScrollingList.value) {
                   const currentZoom = mapInstance.getZoom() || 14
                   const latOffset = 100 * 360 / (256 * Math.pow(2, currentZoom))
                   if (!navActive.value) {
                     followUser.value = false
                     mapInstance.panTo({ lat: p.position.lat + latOffset, lng: p.position.lng });
                   }
                   
                   const m = markerMap.get(p.id)
                   if (m && infoWindow && mapInstance) {
                     setTimeout(() => {
                       // Final check: only open if this card is still the selected one
                       if (selectedPlace.value?.id === p.id && infoWindow && mapInstance) {
                         infoWindow.setContent(buildInfoHtml(p))
                         resetCardFlip()
                         infoWindow.open(mapInstance, m)
                         popInfoWindowIn()
                         setTimeout(applyInfoWindowDarkClass, 50)
                       }
                     }, 350)
                   }
                }
              });
            }
          }
        }
      });
    }, {
      root: currentRoot,
      threshold: [0.4] // 40% visibility is enough to trigger highlight
    })
  }

  // Re-observe cards
  nextTick(() => {
    const cards = (contentRef.value as HTMLElement)?.querySelectorAll('.modern-location-card')
    cards?.forEach(c => cardObserver?.observe(c))
  })
}

// After a locate-me tap the strip goes back to the nearest card. The list is rebuilt as the map
// moves to the user, so scroll once now and again when it has settled.
const backToNearestCard = () => {
  void nextTick(() => scrollStripToNearest())
  setTimeout(() => { if (followUser.value) scrollStripToNearest() }, 900)
}

const centerOnUser = () => {
  void ActivityLogService.log("explore_center_user")

  // Third tap: leave navigation mode and stop following
  if (navMode.value) {
    followUser.value = false
    return
  }

  // Second tap: following -> navigation mode
  if (followUser.value) {
    // Navigation mode turns the map with the compass when standing still; iOS
    // only lets us ask for compass access inside this tap.
    nav.primeCompass()
    navMode.value = true
    showAvatarPicker.value = false
    flashNavPill()
    void ActivityLogService.log('explore_nav_mode')
    backToNearestCard()
    return
  }

  if (!userLocation.value || !mapInstance) return

  backToNearestCard()
  // First tap: find me and follow, flat and north-up
  followUser.value = true
  mapInstance.panTo(userLocation.value)

  // Optional: gentle zoom only if far
  const zoom = mapInstance.getZoom() ?? 14
  if (zoom < 16) {
    mapInstance.setZoom(16)
  }
}


const onSearchInput = (event: CustomEvent) => {
  searchQuery.value = (event.detail?.value ?? '') as string
}

const clearSearch = () => {
  searchQuery.value = ''
}

/* ---------------- Derived ---------------- */
const remoteSearchIds = ref<number[] | null>(null)

// Runs the DB search (full-text + trigram fuzzy fallback) for `q`, merging
// any matches into `locations.value` and updating `remoteSearchIds`.
// Returns true if at least one match was found. Shared by the debounced
// live-typing search and onSearchCommit, so a committed search (Enter) can
// await the real result instead of racing ahead to the paid geocode
// fallback (and showing an unrelated pin) while a debounced search for the
// same query is still in flight.
const runRemoteLocationSearch = async (q: string, logQuery = true): Promise<boolean> => {
  isSearchingLocations.value = true
  try {
    return await runRemoteLocationSearchInner(q, logQuery)
  } finally {
    isSearchingLocations.value = false
  }
}

const runRemoteLocationSearchInner = async (q: string, logQuery: boolean): Promise<boolean> => {
  if (logQuery) {
    ActivityLogService.log("explore_search_query", {
      query: q
    });
  }

  // Execute reCAPTCHA invisibly. A failed token is never proof of a bot
  // (network blips, SDK hiccups), so fall through and let the server decide.
  let captchaToken = 'disabled';
  if (isCaptchaEnabled) {
    try {
      await loadRecaptcha();
      captchaToken = await executeRecaptcha('explore');
    } catch (e) {
      console.warn('reCAPTCHA token unavailable in explore:', e);
      captchaToken = 'none';
    }
  }
  (window as any)._recaptchaToken = captchaToken;

  // Organic randomized human delay
  await delayForHuman();

  // RPC combines full-text search with trigram fuzzy matching, so
  // near-miss spellings (e.g. "Zhang" vs "Zang") still resolve.
  const { data: rankedIds, error: rankError } = await supabase
    .rpc('search_locations', { p_query: q })

  if (rankError || !rankedIds || rankedIds.length === 0) {
    remoteSearchIds.value = rankError ? null : []
    return false
  }

  const ids = rankedIds.map((r: { id: number }) => r.id)

  const { data, error } = await supabase
    .from('locations')
    .select(`
      id,
      name,
      lat,
      lng,
      image,
      type_id,
      address,
      view_count,
      created_at,
      tags,
      opening_hours,
      foodpanda_url,
      ubereats_url,
      google_maps_url,
      location_types(name),
      partner:partners(partner_tier)
    `)
    .eq('approved', true)
    .eq('is_archived', false)
    .in('id', ids)

  if (!error && data && data.length > 0) {
    const existingIds = new Set(locations.value.map(l => l.id))
    //@ts-expect-error LocationRow
    const typedData = data as LocationRow[]
    const mapped = typedData.map((loc: any) => {
      const p: Place = {
        id: loc.id,
        name: loc.name,
        address: loc.address ?? null,
        position: {lat: loc.lat, lng: loc.lng},
        image: loc.image,
        typeId: loc.type_id,
        type: loc.location_types?.name ?? '',
        view_count: loc.view_count ?? 0,
        partner_tier: Array.isArray(loc.partner) ? loc.partner[0]?.partner_tier : loc.partner?.partner_tier,
        created_at: loc.created_at,
        tags: loc.tags || [],
        opening_hours: loc.opening_hours,
        foodpanda_url: loc.foodpanda_url ?? null,
        ubereats_url: loc.ubereats_url ?? null,
        google_maps_url: loc.google_maps_url ?? null
      }
      p.isOpen = calculateIsOpenStatus(p)
      p.createdFromNow = fromNowToTaipei(loc.created_at)
      return p
    })

    locations.value = [
      ...locations.value,
      ...mapped.filter(m => !existingIds.has(m.id))
    ]
    // `.in('id', ids)` does NOT preserve the order of `ids` — Postgres
    // returns rows in its own order (roughly ascending id), which was
    // silently discarding the RPC's relevance ranking (e.g. a closer but
    // weaker match like "Chang's ..." outranking the actual best match).
    // Re-derive the order from `ids` (already ranked) instead of `data`.
    const returnedIds = new Set(typedData.map((d: any) => d.id))
    remoteSearchIds.value = ids.filter((id: number) => returnedIds.has(id))
    return true
  }

  remoteSearchIds.value = []
  return false
}

// Typing never searches on its own — clearing the box just resets back to
// the unfiltered view. Actual searching only happens in onSearchCommit.
watch(searchQuery, (q) => {
  if (!q) {
    remoteSearchIds.value = null
    committedSearchQuery.value = ''
  }
})

// Round-robin exposure for sponsored partners: at most ONE gold + ONE
// silver + ONE bronze store lead the "Nearest" list per visit, cycling
// independently through each tier's partners over successive visits
// instead of stacking every sponsored store at the top together. A "visit"
// is every time this tab is actually entered (onIonViewWillEnter below),
// not just the first cold mount — Ionic keeps this view alive in memory
// when you switch to another tab (e.g. Product) and back, so a plain
// setup-time constant would never re-roll on tab-switches. Reactive (ref)
// so sortedLocations recomputes the instant it bumps.
const PARTNER_ROTATION_KEY = 'hf_partner_rotation_index'
const partnerRotationIndex = ref(0)
// Defensive debounce: Ionic-Vue can occasionally fire onIonViewWillEnter
// twice in quick succession for the tab active on initial app load (once
// from registerIonPage, once from the transition completing). 500ms is far
// shorter than any legitimate gap between real bumps (10s timer, an actual
// tab switch) but covers a near-simultaneous double-fire.
let lastPartnerBumpAt = 0
function bumpPartnerRotation() {
  const now = Date.now()
  if (now - lastPartnerBumpAt < 500) return
  lastPartnerBumpAt = now
  try {
    const raw = Number(localStorage.getItem(PARTNER_ROTATION_KEY) || '0')
    const next = Number.isFinite(raw) && raw >= 0 ? raw + 1 : 1
    localStorage.setItem(PARTNER_ROTATION_KEY, String(next))
    partnerRotationIndex.value = next
  } catch {
    partnerRotationIndex.value++
  }
}

// Also keep rotating while the user just stays on Explore (not only on
// tab-switch) — same 10s cadence as Product's featured-gold carousel
// (SearchView.vue's goldRotationTimer), so a nearby gold/silver/bronze
// partner still gets its turn even on a long single visit.
const FEATURED_ROTATION_INTERVAL_MS = 10000
let featuredRotationTimer: ReturnType<typeof setInterval> | null = null
function startFeaturedRotationTimer() {
  if (featuredRotationTimer) clearInterval(featuredRotationTimer)
  featuredRotationTimer = setInterval(bumpPartnerRotation, FEATURED_ROTATION_INTERVAL_MS)
}
function stopFeaturedRotationTimer() {
  if (featuredRotationTimer) {
    clearInterval(featuredRotationTimer)
    featuredRotationTimer = null
  }
}

const FEATURED_TIER_ORDER = ['gold', 'silver', 'bronze'] as const

// Picks one partner per tier (gold, then silver, then bronze — whichever
// tiers actually have a match) to feature at the top this visit, each
// rotating independently through that tier's own locations by id order
// (stable regardless of the user's position, so "whose turn is next" is
// predictable) — every other place, including same-tier partners not
// featured this time, sorts purely by distance like a normal result.
function withFeaturedTierRotation<T extends { id: number; partner_tier?: string | null; distance: number }>(list: T[]): T[] {
  const byTier: Record<string, T[]> = { gold: [], silver: [], bronze: [] }
  const rest: T[] = []

  for (const p of list) {
    const tier = p.partner_tier?.toLowerCase()
    if (tier === 'gold' || tier === 'silver' || tier === 'bronze') {
      byTier[tier].push(p)
    } else {
      rest.push(p)
    }
  }

  const featured: T[] = []
  const leftovers: T[] = [...rest]

  for (const tier of FEATURED_TIER_ORDER) {
    const group = byTier[tier]
    if (!group.length) continue
    group.sort((a, b) => a.id - b.id)
    const featuredIndex = partnerRotationIndex.value % group.length
    featured.push(group[featuredIndex])
    leftovers.push(...group.filter((_, i) => i !== featuredIndex))
  }

  leftovers.sort((a, b) => a.distance - b.distance)
  return [...featured, ...leftovers]
}

const sortedLocations = computed(() => {
  let base = [...locations.value]

  // filter by strict tag
  if (activeTag.value) {
    const qTag = activeTag.value.toLowerCase()
    base = base.filter(l => l.tags && l.tags.some(t => t.toLowerCase() === qTag))
  }

  // filter by category (parent categories also include their Indonesian
  // government-partner sub-variants, e.g. "Halal Restaurant" -> "Halal
  // Indonesian Restaurant", even though those aren't separately selectable
  // in the regular Categories list)
  if (activeCategoryIds.value.length > 0) {
    const effectiveIds = new Set(activeCategoryIds.value)
    for (const [parentId, childId] of Object.entries(CATEGORY_PARENT_TO_CHILD)) {
      if (effectiveIds.has(Number(parentId))) effectiveIds.add(childId)
    }

    base = base.filter(l =>
        l.typeId && effectiveIds.has(l.typeId)
    )
  }

  // filter by delivery availability (Foodpanda or Uber Eats)
  if (hasDeliveryFilter.value) {
    base = base.filter(l => !!(l.foodpanda_url || l.ubereats_url))
  }

  // filter to places that have an active discount code
  if (hasOfferFilter.value) {
    base = base.filter(l => offerLocationIds.value.has(Number(l.id)))
  }

  if (hasPartnerFilter.value) {
    base = base.filter(l => partnerIds.value.has(Number(l.id)))
  }

  // search only reflects the committed query — typing alone doesn't filter
  const q = committedSearchQuery.value.toLowerCase().trim()

  if (q) {
    if (remoteSearchIds.value !== null) {
      base = base.filter(l => 
        remoteSearchIds.value!.includes(l.id) ||
        l.name.toLowerCase().includes(q) ||
        (l.address && l.address.toLowerCase().includes(q)) ||
        (l.tags && l.tags.some(t => t.toLowerCase().includes(q)))
      )
    } else {
      base = base.filter(l =>
          l.name.toLowerCase().includes(q) ||
          (l.address && l.address.toLowerCase().includes(q)) ||
          (l.tags && l.tags.some(t => t.toLowerCase().includes(q)))
      )
    }
  }


  // Hybrid Sorting Strategy
  const mapped = base.map(p => {
    const distance = getDistanceInKm(p.position);
    return { ...p, distance };
  });

  // While actively searching, relevance (from the search_locations RPC's
  // ranking) always wins over the sortBy dropdown — otherwise e.g. "nearest"
  // can push a closer, only loosely-related place (substring/address match)
  // above the actual best text match for the typed query.
  if (q && remoteSearchIds.value && remoteSearchIds.value.length > 0) {
    const rankIndex = new Map(remoteSearchIds.value.map((id, i) => [id, i]))
    mapped.sort((a, b) => {
      const ra = rankIndex.has(a.id) ? rankIndex.get(a.id)! : Number.POSITIVE_INFINITY
      const rb = rankIndex.has(b.id) ? rankIndex.get(b.id)! : Number.POSITIVE_INFINITY
      if (ra !== rb) return ra - rb
      return a.distance - b.distance
    })
    return mapped
  }

  if (sortBy.value === 'nearest') {
    // At most one gold + one silver + one bronze partner lead the default
    // nearby list (ranked in that tier order) — never a wall of same-tier
    // cards. withFeaturedTierRotation() rotates who's featured per tier on
    // each Explore visit; everyone else, including same-tier partners not
    // featured this time, sorts purely by distance.
    return withFeaturedTierRotation(mapped);
  } else if (sortBy.value === 'recent') {
    mapped.sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime());
  } else if (sortBy.value === 'popular') {
    mapped.sort((a, b) => (b.view_count || 0) - (a.view_count || 0));
  } else if (sortBy.value === 'trending') {
    mapped.sort((a, b) => {
      const aIndex = trendingPlaceIds.value.indexOf(a.id);
      const bIndex = trendingPlaceIds.value.indexOf(b.id);
      if (aIndex !== -1 && bIndex !== -1) return aIndex - bIndex;
      if (aIndex !== -1) return -1;
      if (bIndex !== -1) return 1;
      return (b.view_count || 0) - (a.view_count || 0);
    });
  } else if (sortBy.value === 'for_you') {
    // For You: Random discovery within user's interests (within 10km)
    const MAX_FOR_YOU_DISTANCE = 10; // km
    
    // Filter to only places within 10km
    const withinRange = mapped.filter(p => p.distance <= MAX_FOR_YOU_DISTANCE);
    const outsideRange = mapped.filter(p => p.distance > MAX_FOR_YOU_DISTANCE);
    
    // Shuffle seeded by session so order stays consistent during the session
    const sessionSeed = Date.now().toString().slice(0, -5); // Changes every ~3 hours
    const seededRandom = (id: number) => {
      const str = `${sessionSeed}-${id}`;
      let hash = 0;
      for (let i = 0; i < str.length; i++) {
        const char = str.charCodeAt(i);
        hash = ((hash << 5) - hash) + char;
        hash = hash & hash;
      }
      return Math.abs(hash) / 2147483647;
    };

    // Sort within-range places by For You criteria
    withinRange.sort((a, b) => {
      const aInForYou = forYouPlaceIds.value.includes(a.id);
      const bInForYou = forYouPlaceIds.value.includes(b.id);
      const aVisited = visitedPlaceIds.value.includes(a.id);
      const bVisited = visitedPlaceIds.value.includes(b.id);

      // Priority 1: In forYou list AND not visited → highest priority (random order)
      if (aInForYou && !aVisited && !(bInForYou && !bVisited)) return -1;
      if (bInForYou && !bVisited && !(aInForYou && !aVisited)) return 1;

      // Priority 2: Both are unvisited forYou places → random shuffle
      if (aInForYou && !aVisited && bInForYou && !bVisited) {
        return seededRandom(a.id) - seededRandom(b.id);
      }

      // Priority 3: In forYou list but visited
      if (aInForYou && !bInForYou) return -1;
      if (bInForYou && !aInForYou) return 1;

      // Priority 4: Both in forYou and visited → random shuffle
      if (aInForYou && bInForYou) {
        return seededRandom(a.id) - seededRandom(b.id);
      }

      // Priority 5: Neither in forYou → random discovery within range
      return seededRandom(a.id) - seededRandom(b.id);
    });

    // Sort outside-range by distance
    outsideRange.sort((a, b) => a.distance - b.distance);

    // Combine: within-range first, then outside-range
    return [...withinRange, ...outsideRange];
  }

  return mapped;
})

/* ... */
// Watch for actual changes in the FILTERED set of locations (ignoring simple re-ordering)
const filteredIdsHash = computed(() => {
  const ids = sortedLocations.value.map(l => l.id);
  ids.sort((a, b) => a - b);
  return ids.join(',');
});

// Re-framing is allowed only when the user changes the filter itself, not each time
// the visible set changes because the map moved.
watch([activeCategoryIds, activeTag, searchQuery], () => { hasCenteredInitiallyVisible = false }, { deep: true })

watch(filteredIdsHash, () => {
  initMarkers(sortedLocations.value)
})

// CONSOLIDATED AUTO-SELECT WATCHER
// The map's first focus is the user's own location (handled by the
// userLocation/mapReady watcher above, at a wider zoom) — not a specific
// place card. Auto-selecting sortedLocations[0] here used to yank the
// camera onto whatever led the list (often a sponsored partner, possibly
// far away) the instant Explore opened. This watcher is intentionally a
// no-op now beyond marking auto-select as "handled" so it can't fire later;
// selecting a place remains a deliberate user action (tap a card/pin).
watch([() => sortedLocations.value.length, userLocation, loading, locationAttemptFinished, sortBy], ([count, loc, isLoading, finished, currentSort]) => {
  if (count > 0 && loc && !isLoading && !hasAutoSelected.value && !selectedPlace.value && finished && currentSort === 'nearest') {
    hasAutoSelected.value = true;
  }
}, { immediate: true });

watch(activeTag, () => {
  updateCampusCircle()
})

// Only re-init observer if IDs change (ignoring simple re-ordering)
const displayedIdsSet = computed(() => {
  if (viewMode.value === 'map') {
    const ids = visibleMapLocations.value.map(l => l.id);
    ids.sort((a, b) => a - b);
    return ids.join(',');
  } else {
    const ids = listLocations.value.map(l => l.id);
    ids.sort((a, b) => a - b);
    return ids.join(',');
  }
});

watch([displayedIdsSet, viewMode], () => {
  if (viewMode.value === 'map') {
    if (infiniteObserver) {
      infiniteObserver.disconnect()
      infiniteObserver = null
    }
    initCardObserver()
  } else {
    if (cardObserver) {
      cardObserver.disconnect()
      cardObserver = null
    }
    if (infiniteObserver) infiniteObserver.disconnect()
    nextTick(() => initInfiniteObserver())
  }
})

/* ---------------- Drag Scroll Logic for Desktop Category Bar ---------------- */
let isDraggingCategoryBar = false
let categoryBarStartX = 0
let categoryBarScrollLeft = 0

const initCategoryBarDrag = () => {
  const bar = desktopCategoryBar.value
  if (!bar) return

  const onMouseDown = (e: MouseEvent) => {
    isDraggingCategoryBar = true
    bar.classList.add('dragging')
    categoryBarStartX = e.pageX - bar.offsetLeft
    categoryBarScrollLeft = bar.scrollLeft
  }

  const onMouseMove = (e: MouseEvent) => {
    if (!isDraggingCategoryBar) return
    e.preventDefault()
    const x = e.pageX - bar.offsetLeft
    const walk = (x - categoryBarStartX) * 1.5 // Scroll speed multiplier
    bar.scrollLeft = categoryBarScrollLeft - walk
  }

  const onMouseUp = () => {
    isDraggingCategoryBar = false
    bar.classList.remove('dragging')
  }

  const onMouseLeave = () => {
    isDraggingCategoryBar = false
    bar.classList.remove('dragging')
  }

  bar.addEventListener('mousedown', onMouseDown)
  bar.addEventListener('mousemove', onMouseMove)
  bar.addEventListener('mouseup', onMouseUp)
  bar.addEventListener('mouseleave', onMouseLeave)

  // Cleanup function
  return () => {
    bar.removeEventListener('mousedown', onMouseDown)
    bar.removeEventListener('mousemove', onMouseMove)
    bar.removeEventListener('mouseup', onMouseUp)
    bar.removeEventListener('mouseleave', onMouseLeave)
  }
}

/* ---------------- Lifecycle ---------------- */
// The strip re-sorts by distance as the user moves, which shifts cards under a
// finished scroll: keep the bubble's card centered whenever the order changes.
// Registered on mount because the computeds it reads are declared further down.
onMounted(() => watch(
  () => visibleMapLocations.value.map(p => p.id).join(','),
  () => {
    if (followUser.value && nearbyActiveId !== null) void scrollCardIntoView(nearbyActiveId)
  }
))

onMounted(async () => {
  markOnce('explore:mounted')
  setTimeout(renderFullStrip, 1500) // in case the enter event never comes (e.g. opened outside the tabs)

  isPageActive.value = true

  // START GPS WATCH IMMEDIATELY (Non-blocking)
  startWatching()

  // Fire-and-forget: analytics must never delay the map (log() never throws).
  void ActivityLogService.log("explore_page_open")

  // Show last session's places/categories instantly (refreshed below).
  hydrateFromCache()

  // Start the place query right away, in parallel with the (much heavier)
  // Google Maps script, instead of waiting for the map's first idle event.
  fetchLocations(initialDataBounds())

  // Paint the page (header, cached cards) first, then build the map. With the
  // Maps library already warmed up, initMap() would otherwise run its ~0.5 s
  // of map + pin setup before the page's first frame and hold the tab blank.
  // The map starts once Ionic has shown the page (onIonViewDidEnter) and a
  // frame is on screen; the timer covers an enter event that never comes.
  setTimeout(startMapOnce, 800)
  void loadRole()
  scheduleDeferredWork()
  await fetchLocationTypes()

  // Viewport bounds fetching will trigger automatically once map is initialized.
  // (No refreshViewCounts() here: the places query that is already running
  // returns fresh view counts.)

  if (viewMode.value === 'map') {
    nextTick(() => initCardObserver())
  } else {
    nextTick(() => initInfiniteObserver())
  }

  // Initialize drag scroll for desktop category bar
  nextTick(() => initCategoryBarDrag())

  processUrlParams()
  window.addEventListener('resize', handleResize)
})

const processUrlParams = () => {
  const consumed: string[] = []
  const focusId = Number(router.currentRoute.value.query.focus)
  if (focusId) {
    const p = locations.value.find(l => l.id === focusId)
    if (p) selectPlace(p)
    consumed.push('focus')
  }

  // Home's "View more" for events, and the old /events address
  if (router.currentRoute.value.query.events) {
    viewMode.value = 'map'
    resetEvents()
    setEventsMode(true)
    consumed.push('events')
  }

  const tagParam = router.currentRoute.value.query.tag as string
  if (tagParam) {
    activeTag.value = tagParam
    consumed.push('tag')
  }

  const typeParam = router.currentRoute.value.query.type as string
  if (typeParam) {
    const cat = categories.value.find(c => c.name === typeParam)
    if (cat) {
      activeCategoryIds.value = [cat.id]
    }
    consumed.push('type')
  }

  // Strip every consumed param in ONE replace. Back-to-back router.replace calls
  // during the enter transition leave Ionic's outlet looking up a route that has
  // already been superseded (TypeError on ionPageElement / pushedByRoute).
  if (consumed.length) {
    const query = { ...router.currentRoute.value.query }
    for (const key of consumed) delete query[key]
    router.replace({ query })
  }
}


onUnmounted(() => {
  window.removeEventListener('resize', handleResize)
  if (cardObserver) cardObserver.disconnect()
  if (infiniteObserver) infiniteObserver.disconnect()
  clearCampusOverlays()
  stopFeaturedRotationTimer()
})

let firstEnter = true

// 🔆 Status-bar contrast for Explore.
// The header floats transparently over the content, so the native status bar
// overlays the map/list instead of an opaque strip. The icons therefore need to
// contrast with whatever is actually behind them, not with the app theme.
// Capacitor Style semantics (as observed on device):
//   Style.Light => DARK icons  (for light backgrounds)
//   Style.Dark  => WHITE icons (for dark backgrounds)
async function applyExploreStatusBar() {
  if (!Capacitor.isNativePlatform()) return
  try {
    // Map mode: icons contrast with the map (light map -> dark icons; it can be
    // dark at night, see the "Map color" setting).
    // List mode: the overlay uses the app background -> follow the theme.
    const wantDarkIcons = viewMode.value === 'map' ? !mapIsDark.value : !isDark.value
    await StatusBar.setStyle({ style: wantDarkIcons ? Style.Light : Style.Dark })
  } catch (e) {
    console.warn('[Explore] status bar style failed', e)
  }
}

// Restore the app's global (theme-based) status-bar style when leaving Explore.
// Mirrors the choices in useTheme.ts: light theme -> Style.Light, dark -> Style.Dark.
async function restoreThemeStatusBar() {
  if (!Capacitor.isNativePlatform()) return
  try {
    await StatusBar.setStyle({ style: isDark.value ? Style.Dark : Style.Light })
  } catch (e) {
    console.warn('[Explore] status bar restore failed', e)
  }
}

// Re-evaluate whenever the user toggles map/list.
watch(viewMode, () => { if (isPageActive.value) applyExploreStatusBar() })

onIonViewWillEnter(async () => {
  isPageActive.value = true
  void setHighAccuracy(viewMode.value === 'map')
  applyExploreStatusBar()
  hasAutoSelected.value = false; // allow re-highlighting when returning
  hasCenteredInitiallyVisible = false;
  // Re-roll which sponsored partner is featured every time this tab is
  // actually entered — including switching back from Product/Home, where
  // Ionic keeps this view alive rather than remounting it.
  bumpPartnerRotation();
  startFeaturedRotationTimer();

  if (firstEnter) {
    firstEnter = false
    return
  }

  // With no map (failed to load), fall back to the initial box.
  fetchLocations(mapInstance ? null : initialDataBounds())
  await fetchLocationTypes()
  await fetchCampusPartners()
  await nextTick()

  if (mapInstance) {
    google.maps.event.trigger(mapInstance, 'resize')
  }

  processUrlParams()
})


let didEnterOnce = false
onIonViewDidEnter(async () => {
  // The first enter just fetched every place (view counts included).
  if (!didEnterOnce) {
    didEnterOnce = true
    startMapOnce()
    // The rest of the card strip once the map has had its turn.
    setTimeout(renderFullStrip, 400)
    return
  }
  await refreshViewCounts();  // refresh again when user returns
});

onIonViewWillLeave(() => {
  isPageActive.value = false
  void setHighAccuracy(false)
  dismissNearbyBubble()
  restoreThemeStatusBar()
  clearCampusOverlays()
  lastStableLoc.value = null   // REQUIRED
  stopFeaturedRotationTimer()
})


async function refreshViewCounts() {
  if (wasLocationsCacheHit.value) return;
  if (locations.value.length === 0) return;

  const ids = locations.value.map(l => l.id);

  const {data: updated, error} = await supabase
      .from("locations")
      .select("id, view_count")
      .in("id", ids);

  if (!error && updated) {
    for (const u of updated) {
      const loc = locations.value.find(l => l.id === u.id);
      if (loc) loc.view_count = u.view_count;
    }
  }
}


/* dark mode InfoWindow sync */
const observer = new MutationObserver(applyInfoWindowDarkClass)
observer.observe(document.documentElement, {attributes: true, attributeFilter: ['class']})

/* ---------------- Navigation ---------------- */
/** Events view: a plain pan to the person (no following, no navigation mode: those belong to Places). */
let locateWhenFound = false
const panToMe = () => {
  if (!userLocation.value || !mapInstance) return
  mapInstance.panTo(userLocation.value)
  if ((mapInstance.getZoom() ?? 14) < 14) mapInstance.setZoom(14)
}
const locateInEvents = () => {
  if (userLocation.value) { panToMe(); return }
  // No position yet (the first fix is still coming, or permission was not asked): ask again, then pan when it arrives
  locateWhenFound = true
  void startWatching()
}
watch(userLocation, (loc) => { if (loc && locateWhenFound) { locateWhenFound = false; panToMe() } })

/** Verified communities the person manages; filled when they first open Events. */
const eventCommunities = ref<{ slug: string; name: string }[]>([])
let eventCommunitiesLoaded = false
const loadEventCommunities = async () => {
  if (eventCommunitiesLoaded || !isLoggedIn.value) return
  eventCommunitiesLoaded = true
  try {
    eventCommunities.value = (await EventsService.myCommunities()).filter(c => c.status === 'verified').map(c => ({ slug: c.slug, name: c.name }))
  } catch (e) {
    eventCommunitiesLoaded = false
    console.warn('[events] my communities', e)
  }
}
watch(eventsMode, (on) => { if (on) void loadEventCommunities() })

const addEvent = async () => {
  const list = eventCommunities.value
  if (list.length === 1) { router.push(`/community/${list[0].slug}/events/new`); return }
  const sheet = await actionSheetController.create({
    header: t('events.member.addEventFor'),
    buttons: [
      ...list.map(c => ({ text: c.name, handler: () => { router.push(`/community/${c.slug}/events/new`) } })),
      { text: t('common.cancel'), role: 'cancel' },
    ],
  })
  await sheet.present()
}

const goToAddPlace = async () => {
  router.push('/explore/add')
}

const goToDetail = async (id: number) => {

  const place = locations.value.find(p => p.id === id)
  if (place) place.view_count = (place.view_count ?? 0) + 1
  
  // Track this place as visited for For You recommendations
  if (!visitedPlaceIds.value.includes(id)) {
    visitedPlaceIds.value.push(id)
  }

  ActivityLogService.log("explore_place_detail_open", {
    id,
    name: place?.name || null,
    type: place?.type || null
  });

  // Lets the detail page paint the name, photo and type at once.
  if (place) handOffPlace(place, getPlaceCardImage(place.image))
  router.push(`/place/${id}`);
};

const openNavigation = (place: Place) => {
  ActivityLogService.log("explore_navigate_click", { id: place.id, name: place.name });
  // By name and address, like Place details' Open button; bare coordinates can land on the wrong spot
  window.open(placeMapsUrl({ name: place.name, address: place.address, lat: place.position.lat, lng: place.position.lng, google_maps_url: place.google_maps_url }), '_blank');
};

const openSaveModal = (place: Place) => {
  if (!isLoggedIn.value) {
    router.push({
      path: '/login',
      query: { redirect: '/explore' }
    });
    return;
  }
  
  selectedLocationForSave.value = { id: place.id, name: place.name };
  showSaveLocationModal.value = true;
  
  ActivityLogService.log("location_save_click", {
    location_id: place.id,
    location_name: place.name,
    source: viewMode.value === 'map' ? 'explore_map' : 'explore_list'
  });
};

</script>


<style>
:root {
  --explore-top-offset: 0px;
  --explore-card-height: 160px;
}

/*********************************************
 * MAP SECTION
 *********************************************/
#map {
  margin: 0;
  width: 100%;
  height: 45vh;
  border-radius: 0;
  overflow: hidden;
  position: relative;
  z-index: 1;
}

.map-overlay {
  position: absolute;
  inset: 0;
  z-index: 5;
  pointer-events: none;
}

/* Shown when Google Maps fails to load / times out */
.map-load-error {
  position: fixed;
  left: 16px;
  right: 16px;
  top: 50%;
  transform: translateY(-50%);
  z-index: 6;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 16px;
  border-radius: 12px;
  text-align: center;
  background: var(--ion-background-color, #fff);
  color: var(--ion-text-color, #222);
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.18);
}
.map-load-error p { margin: 0; font-size: 14px; }
.map-load-error.inline {
  position: static;
  transform: none;
  margin: 8px 0 12px;
  box-shadow: none;
  border: 1px solid var(--ion-border-color, rgba(0, 0, 0, 0.12));
}


/*********************************************
 * GOOGLE MAPS UI OVERRIDES
 *********************************************/
.gm-style {
  font: var(--ion-font-family);
}

.gm-style .gm-style-iw-c {
  color: var(--ion-color-dark);
}

/* The info window lands out of its pin every time Google creates it: it rises and grows from
   the pin head, tilts a little and straightens, overshoots and settles, and sharpens from a
   soft blur (the motion-graphics feel). Individual transform properties are used so Google's
   own positioning transform on the wrapper is never touched. */
.gm-style .gm-style-iw-c,
.gm-style .gm-style-iw-tc {
  animation: iw-pop-in 0.42s cubic-bezier(0.22, 1, 0.36, 1) both;
}
.gm-style .gm-style-iw-c.iw-pop-out,
.gm-style .gm-style-iw-tc.iw-pop-out {
  animation: iw-pop-out 0.16s ease-in both;
}
/* scale from the middle of the pin head: the tail tip sits 12px below the card and the
   46px pin's head centre is a further ~18px below that tip. */
.gm-style .gm-style-iw-c { transform-origin: 50% calc(100% + 30px); }
.gm-style .gm-style-iw-tc { transform-origin: 50% calc(100% + 18px); }
@keyframes iw-pop-in {
  0%   { scale: 0.25; translate: 0 calc(14px + var(--iw-flip-shift, 0px)); rotate: -3deg; opacity: 0; filter: blur(7px); }
  18%  { opacity: 1; }
  45%  { scale: 1.05; translate: 0 calc(-3px + var(--iw-flip-shift, 0px)); rotate: 0.8deg; opacity: 1; filter: blur(1px); }
  75%  { scale: 0.99; translate: 0 calc(1px + var(--iw-flip-shift, 0px)); rotate: -0.2deg; filter: blur(0); }
  100% { scale: 1; translate: 0 var(--iw-flip-shift, 0px); rotate: 0deg; opacity: 1; filter: blur(0); }
}
@keyframes iw-pop-out {
  from { scale: 1; translate: 0 var(--iw-flip-shift, 0px); opacity: 1; filter: blur(0); }
  to { scale: 0.3; translate: 0 var(--iw-flip-shift, 0px); opacity: 0; filter: blur(4px); }
}

/* card placed below its pin (navigation mode, pin near the top): grow from the pin above it, no tail */
body.iw-flipped .gm-style .gm-style-iw-c { transform-origin: 50% -30px; }
body.iw-flipped .gm-style .gm-style-iw-tc { display: none; }
.gm-style .gm-style-iw-c.dark-infowindow {
  color: var(--ion-color-light);
}

button.gm-ui-hover-effect {
  width: 24px !important;
  height: 24px !important;
}

button.gm-ui-hover-effect > span {
  position: absolute;
  left: 1px;
  top: 1px;
  background: var(--ion-color-medium) !important;
  width: 24px !important;
  height: 24px !important;
  margin: 0 !important;
}

/*********************************************
 * QUICK FILTERS BAR (Map View Only)
 *********************************************/
.quick-filters-bar {
  padding: 6px 12px 8px;
  background: transparent;
  pointer-events: auto;
  z-index: 1001;
  position: relative;
  max-height: 80px;
  transition: transform 0.4s cubic-bezier(0.4, 0, 0.2, 1), opacity 0.3s ease,
    max-height 0.4s cubic-bezier(0.4, 0, 0.2, 1), padding 0.4s ease;
}

/* Navigation mode: the search bar is a round 46px button, same as the filter and list buttons */
.search-bar-wrapper {
  transition: flex-basis 0.35s ease, max-width 0.35s ease;
}
.search-bar-wrapper.nav-collapsed {
  flex: 0 0 46px;
  min-width: 46px;
  max-width: 46px;
  height: 46px;
  overflow: hidden;
  margin-left: auto;
}
.search-bar-wrapper.nav-collapsed .compact-searchbar {
  opacity: 0;
  pointer-events: none;
}
.search-bar-wrapper.nav-collapsed.with-switch { margin-left: 0; }

.nav-search-btn {
  position: absolute;
  inset: 0;
  z-index: 2;
  width: 46px;
  height: 46px;
  border: 0;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--ion-color-carrot);
  color: var(--ion-color-carrot-contrast); /* same as the filter and list buttons, in light and dark */
  font-size: 22px;
  box-shadow: var(--card-shadow-hover);
  cursor: pointer;
}

/* Navigation mode: fold into the filter button (the origin is set from its position) */
.quick-filters-bar.nav-collapsed {
  transform: scale(0.04);
  opacity: 0;
  max-height: 0;
  padding-top: 0;
  padding-bottom: 0;
  pointer-events: none;
}

/* Navigation mode: the tab bar slides away, so the cards and buttons drop to the bottom edge */
.explore-nav {
  --floating-tab-bar-offset: calc(12px + var(--safe-area-inset-bottom));
}

.quick-filters-scroll {
  display: flex;
  gap: 8px;
  overflow-x: auto;
  scrollbar-width: none;
  -ms-overflow-style: none;
  padding: 4px;
  width: fit-content;
  max-width: 100%;
  /* Fade the trailing edge so a cut-off chip reads as "more to scroll",
     not as a layout bug. */
  mask-image: linear-gradient(to right, black calc(100% - 24px), transparent 100%);
  -webkit-mask-image: linear-gradient(to right, black calc(100% - 24px), transparent 100%);
}

.quick-filters-scroll::-webkit-scrollbar {
  display: none;
}

.quick-filter-chip {
  background: var(--card-bg) !important;
  --color: var(--ion-color-medium);
  border: 1px solid var(--card-border);
  border-radius: 999px;
  box-shadow: var(--card-shadow);
  padding: 0 16px;
  margin: 0;
  height: 44px;
  font-size: 13px;
  font-weight: 600;
  flex-shrink: 0;
  transition: all 0.2s ease;
  pointer-events: auto;
  cursor: pointer;
}

.quick-filter-chip.active {
  background: var(--cat-bg, var(--ion-color-carrot)) !important;
  --background: var(--cat-bg, var(--ion-color-carrot));
  color: white !important;
  --color: white;
  border-color: transparent;
  box-shadow: 0 3px 8px rgba(var(--ion-color-carrot-rgb), 0.25);
}

.quick-filter-chip:not(.active) { color: var(--ion-text-color); }

.quick-filter-chip .category-icon {
  font-size: 20px;
  color: inherit;
  margin: 0 6px 0 0;
}

.quick-filter-chip .category-image {
  width: 20px;
  height: 20px;
  margin: 0 6px 0 0;
}

.quick-filter-chip ion-label {
  font-size: 13px;
}

/* Dark mode support for unselected quick filter chips */
.ion-palette-dark .quick-filter-chip:not(.active) {
  --background: rgba(var(--ion-color-carrot-rgb), 0.12) !important;
  opacity: 0.9;
}

.quick-filter-chip.more-chip {
  --background: rgba(var(--ion-color-medium-rgb), 0.15);
  color: var(--ion-color-medium);
  border-color: rgba(var(--ion-color-medium-rgb), 0.3);
  font-style: italic;
}

.quick-filter-chip.more-chip:hover {
  --background: rgba(var(--ion-color-medium-rgb), 0.25);
}

/* Dark mode for more chip */
.ion-palette-dark .quick-filter-chip.more-chip {
  --background: rgba(var(--ion-color-medium-rgb), 0.25);
  --color: var(--ion-color-light);
  border-color: rgba(var(--ion-color-light-rgb), 0.2);
}

/*********************************************
 * MAP PINS
 *********************************************/
.pin-wrapper {
  position: relative;
  width: 34px;
  height: 46px;
  cursor: pointer;
  will-change: transform;
  contain: layout paint;
}

.pin {
  position: relative;
  width: 34px;
  height: 46px;
  transform-origin: 50% 100%;
}
.pin-wrapper.pin-sparkling { contain: layout; overflow: visible; }
.pin-spark {
  position: absolute;
  left: 17px; top: 17px; /* the middle of the pin head */
  width: 10px; height: 10px;
  margin: -5px 0 0 -5px;
  background: var(--c);
  clip-path: polygon(50% 0, 62% 38%, 100% 50%, 62% 62%, 50% 100%, 38% 62%, 0 50%, 38% 38%);
  pointer-events: none;
  opacity: 0;
  animation: pin-spark 0.7s cubic-bezier(0.22, 1, 0.36, 1) both;
}
@keyframes pin-spark {
  0%   { opacity: 0; transform: translate(0, 0) scale(0) rotate(0deg); }
  20%  { opacity: 1; }
  100% { opacity: 0; transform: translate(var(--dx), var(--dy)) scale(var(--s)) rotate(90deg); }
}
.pin.pin-bump { animation: pin-bump 0.3s cubic-bezier(0.34, 1.56, 0.64, 1); }
@keyframes pin-bump {
  0% { transform: scale(1); }
  40% { transform: scale(1.22) translateY(-2px); }
  100% { transform: scale(1); }
}

.pin-head {
  width: 25px;
  height: 25px;
  background: rgba(255, 255, 255, 0.85); /* Slightly more opaque head */
  border-radius: 50%;
  position: absolute;
  top: 5px;
  left: 4.5px;

  display: flex;
  align-items: center;
  justify-content: center;

  font-size: 16px;
  color: #222;
  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.2);
  z-index: 2;
}

.pin-body {
  width: 35px;
  height: 35px;
  position: absolute;
  top: 1px;

  border-radius: 50% 50% 50% 0;
  transform: rotate(-45deg);

  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.3);
}

.ion-palette-dark .pin-head {
  background: rgba(40, 40, 40, 0.9);
  color: #fff;
}

.pin-head-image {
  width: 18px;
  height: 18px;
  border-radius: 50%;
  object-fit: cover;
}

/*********************************************
 * USER LOCATION DOT
 *********************************************/
.user-location-dot {
  position: relative;
  width: 18px;
  height: 18px;
  background: var(--ion-color-carrot);
  border-radius: 50%;
  border: 4px solid white;
  z-index: 10;
  will-change: transform;
}

.user-location-dot::after {
  content: '';
  position: absolute;
  inset: -4px;
  background: var(--ion-color-carrot);
  border-radius: 50%;
  z-index: -1;
  opacity: 0.4;
  animation: pulse-gpu 2s infinite ease-out;
  will-change: transform, opacity;
}

.user-heading-cone {
  position: absolute;
  bottom: 5px; /* Pinned to the center of the dot */
  left: 50%;
  width: 80px;
  height: 80px;
  margin-left: -40px; /* Center horizontally */
  
  /* Soft gradient beam */
  background: radial-gradient(
    circle at 50% 100%, 
    rgba(var(--ion-color-carrot-rgb), 0.6) 0%, 
    rgba(var(--ion-color-carrot-rgb), 0.2) 50%, 
    transparent 80%
  );
  
  /* Wide cone shape */
  clip-path: polygon(50% 100%, 15% 0%, 85% 0%);
  
  transform-origin: 50% 100%;
  transition: transform 0.2s cubic-bezier(0.1, 0, 0.3, 1);
  pointer-events: none;
  z-index: -1;
  opacity: 0.8;
}

.user-heading-cone::after {
  content: '';
  position: absolute;
  top: 0;
  left: -2px;
  width: 4px;
  height: 4px;
  background: white;
  border-radius: 50%;
  box-shadow: 0 0 6px white;
  display: none; /* Keep it clean for now */
}

/*********************************************
 * NAVIGATION MODE: map icon (marker content, built in utils/navAvatars.ts)
 *********************************************/
.nav-avatar {
  width: 42px;
  height: 42px;
  pointer-events: none;
}
.nav-avatar-inner {
  position: relative;
  width: 100%;
  height: 100%;
  transform-origin: 50% 50%;
  filter: drop-shadow(0 2px 3px rgba(0, 0, 0, 0.35));
  will-change: transform;
}
/* A soft disc under the arrow, so it stands out from roads and labels. It sits in the inner
   box, which is flattened with the map's tilt and scaled with its zoom. */
.nav-avatar-arrow .nav-avatar-inner::before {
  content: '';
  position: absolute;
  inset: -36%;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.72);
  border: 1px solid rgba(0, 0, 0, 0.08);
}
.nav-avatar-badge,
.nav-avatar-body {
  position: absolute;
  inset: 0;
}
.nav-avatar-body {
  transform-origin: 50% 50%;
  will-change: transform;
}
/* No heading yet (no GPS course, no compass): hide the direction cue of the dot */
.nav-avatar-dot.no-heading .nav-avatar-beam,
.nav-avatar.is-badge.no-heading .nav-avatar-body { opacity: 0; }

/* Picker: a round button above locate-me, opening a small card of icons */
.nav-avatar-picker-anchor {
  position: relative;
}
.nav-avatar-btn {
  --background: #ffffff;
}
.ion-palette-dark .nav-avatar-btn {
  --background: #18181a;
}
.nav-avatar-btn-icon {
  display: block;
  width: 38px;
  height: 38px;
}
.nav-avatar-tray {
  position: absolute;
  right: 60px;
  bottom: 0;
  width: 232px;
  padding: 12px;
  border-radius: 22px;
  /* Explicit colours, never the browser defaults: the page allows both colour
     schemes, so with the phone in dark mode and the app in light mode the
     default text colour is white. */
  --nav-tray-bg: #ffffff;
  --nav-tray-text: #111111;
  --nav-tray-border: rgba(0, 0, 0, 0.07);
  background: var(--nav-tray-bg);
  color: var(--nav-tray-text);
  border: 1px solid var(--nav-tray-border);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.14);
  transform-origin: 100% 100%;
}
.ion-palette-dark .nav-avatar-tray {
  --nav-tray-bg: #18181a;
  --nav-tray-text: #ffffff;
  --nav-tray-border: rgba(255, 255, 255, 0.07);
}
.nav-avatar-tray-title {
  font-size: 13px;
  font-weight: 700;
  margin: 0 4px 8px;
  color: var(--nav-tray-text);
}
.nav-avatar-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 6px;
}
.nav-avatar-option {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 8px 2px 6px;
  border-radius: 16px;
  border: 1.5px solid transparent;
  background: transparent;
  color: var(--nav-tray-text);
  font: inherit;
  cursor: pointer;
}
.nav-avatar-option.selected {
  border-color: var(--ion-color-carrot);
  background: rgba(var(--ion-color-carrot-rgb), 0.1);
}
.nav-avatar-option:active {
  transform: scale(0.95);
}
.nav-avatar-preview {
  display: block;
  width: 40px;
  height: 40px;
}
.nav-avatar-label {
  font-size: 11.5px;
  font-weight: 600;
  line-height: 1.15;
  text-align: center;
}
.nav-avatar-pop-enter-active,
.nav-avatar-pop-leave-active,
.nav-avatar-tray-enter-active,
.nav-avatar-tray-leave-active {
  transition: opacity 0.18s ease, transform 0.22s cubic-bezier(0.34, 1.4, 0.64, 1);
}
.nav-avatar-pop-enter-from,
.nav-avatar-pop-leave-to {
  opacity: 0;
  transform: scale(0.6);
}
.nav-avatar-tray-enter-from,
.nav-avatar-tray-leave-to {
  opacity: 0;
  transform: scale(0.85);
}

/* Locate-me while in navigation mode: solid carrot, black icon (brand pairing) */
.locate-me-btn.navigating {
  --background: var(--ion-color-carrot);
  --color: #000;
}

/* "Switching to navigation mode": brief label under the header */
.nav-mode-pill {
  position: absolute;
  transform: translateY(-50%);
  z-index: 1002;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 14px;
  border-radius: 999px;
  background: var(--ion-color-carrot);
  color: #000;
  font-size: 13px;
  font-weight: 700;
  line-height: 1.2;
  white-space: normal;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
  pointer-events: none;
}
.nav-mode-pill ion-icon {
  font-size: 16px;
}
.nav-mode-pill-enter-active,
.nav-mode-pill-leave-active {
  transition: opacity 0.2s ease, transform 0.25s cubic-bezier(0.34, 1.4, 0.64, 1);
}
.nav-mode-pill-enter-from,
.nav-mode-pill-leave-to {
  opacity: 0;
  transform: translateY(-50%) scale(0.9);
}

@keyframes pulse-gpu {
  0% {
    transform: scale(1);
    opacity: 0.6;
  }
  100% {
    transform: scale(2.5);
    opacity: 0;
  }
}

/* =========================
   EXPLORE HEADER & SEARCH
   (Floating Glassmorphism Design)
========================= */
.explore-header {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  z-index: 1000;
  pointer-events: none;
  background: transparent !important;
  box-shadow: none !important;
  transition: background 0.2s ease, border-bottom 0.2s ease;
}

.explore-header.solid-bg {
  background: var(--ion-background-color) !important;
  pointer-events: auto;
}

.header-search-toolbar {
  --background: transparent !important;
  --border-width: 0 !important;

  background: transparent !important;
  min-height: 70px;
  /* Status-bar clearance is already handled by Ionic's
     `ion-header ion-toolbar:first-of-type` safe-area padding.
     This just adds a small gap so the search bar sits a bit further below
     it — moved here (off .explore-header) so it no longer pushes the ad
     slot / HouseAdCard above it down from the true top of the screen. */
  margin-top: 8px;
}

/* House ad is already clear of the status bar (spacer above it), so don't
   apply the status-bar clearance a second time between the ad and search. */
.explore-header.house-ad-top .header-search-toolbar {
  --ion-safe-area-top: 0px;
  margin-top: 0;
  min-height: 0;
}

.explore-switch { display: flex; flex: 1; min-width: 0; height: 46px; padding: 4px; border-radius: 999px; background: var(--ion-background-color, #fff); box-shadow: 0 2px 10px rgba(0, 0, 0, 0.18); pointer-events: auto; }
.explore-switch button { flex: 1; min-width: 0; border: 0; border-radius: 999px; padding: 0 10px; background: transparent; color: var(--ion-color-medium); font: inherit; font-size: 0.85rem; font-weight: 700; cursor: pointer; }
.explore-switch { position: relative; }
.explore-switch button { position: relative; z-index: 1; }
.explore-switch button.active { background: transparent; color: #000; }
/* The orange highlight glides between Places and Events instead of jumping. */
.mode-pill { position: absolute; top: 4px; bottom: 4px; left: 4px; width: calc(50% - 4px); border-radius: 999px; background: var(--ion-color-carrot); transition: transform 0.28s cubic-bezier(0.4, 0, 0.2, 1); will-change: transform; }
.mode-pill.right { transform: translateX(100%); }
/* The filter rows (categories for Places, Today / This week for Events) ease in when the switch changes. */
@keyframes mode-enter-in { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
.mode-enter { animation: mode-enter-in 0.28s cubic-bezier(0.4, 0, 0.2, 1) both; }
/* Place pins pop in when they return after Events. */
@keyframes pin-swap-in { from { opacity: 0; transform: scale(0.6); } to { opacity: 1; transform: scale(1); } }
body.map-swap .pin-wrapper { animation: pin-swap-in 0.32s cubic-bezier(0.34, 1.4, 0.64, 1) both; }
.search-row-container .explore-switch .mode-pill { top: 0; bottom: 0; left: 0; width: 50%; }
@media (prefers-reduced-motion: reduce) { .mode-enter, body.map-swap .pin-wrapper { animation: none; } .mode-pill { transition: none; } }
/* Same size, place and look as the Places quick filters (.quick-filter-chip) */
.event-ranges { display: flex; gap: 8px; padding: 10px 16px 12px; pointer-events: auto; }
.event-ranges button {
  height: 44px; padding: 4px 16px; border-radius: 999px; border: 1px solid var(--card-border); background: var(--card-bg);
  color: var(--ion-color-medium); box-shadow: var(--card-shadow); font: inherit; font-size: 13px; font-weight: 600; cursor: pointer;
}
.event-ranges button.active { background: var(--ion-color-carrot); border-color: transparent; color: #000; box-shadow: 0 3px 8px rgba(var(--ion-color-carrot-rgb), 0.25); }

.search-row-container {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 16px 4px;
  pointer-events: auto;
  width: 100%;
}

.search-bar-wrapper {
  position: relative;
  flex: 1;
  min-width: 140px; /* Prevent search from disappearing */
  display: flex;
  align-items: center;
}

.search-spinner {
  position: absolute;
  left: 9px;
  top: 50%;
  transform: translateY(-50%);
  width: 16px;
  height: 16px;
  pointer-events: none;
}

.search-right-actions {
  position: absolute;
  right: 6px;
  top: 50%;
  transform: translateY(-50%);
  z-index: 1;
  display: flex;
  align-items: center;
  gap: 6px;
}

.search-go-btn {
  height: 22px;
  min-width: 30px;
  padding: 0 8px;
  border: none;
  border-radius: 999px;
  background: var(--ion-color-carrot, #f97316);
  color: #fff;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.02em;
  line-height: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}

.search-clear-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  padding: 0;
  border: none;
  background: transparent;
  color: var(--ion-color-medium, #92949c);
  font-size: 18px;
  cursor: pointer;
}

.search-suggestions {
  /* Teleported to <body> (see the template comment above), so it's
     positioned via fixed + inline top/left/width computed in JS from the
     search row's own screen position, rather than CSS anchored to a
     relative ancestor. */
  position: fixed;
  background: var(--card-bg);
  border: 1px solid var(--card-border);
  border-radius: var(--radius-lg);
  box-shadow: var(--card-shadow-hover);
  overflow-y: auto;
  overflow-x: hidden;
  max-height: 60vh;
  z-index: 2500;
}

.suggestion-row {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  width: 100%;
  padding: 10px 14px;
  border: none;
  background: transparent;
  text-align: left;
  cursor: pointer;
}

.suggestion-row + .suggestion-row {
  border-top: 1px solid var(--card-border);
}

.suggestion-row:active {
  background: var(--ion-background-color-step-100, rgba(0, 0, 0, 0.05));
}

.suggestion-icon {
  flex-shrink: 0;
  margin-top: 2px;
  font-size: 16px;
  color: var(--ion-color-carrot);
}

.suggestion-icon-img {
  width: 18px;
  height: 18px;
  object-fit: contain;
  border-radius: 4px;
}

.suggestion-icon-emoji {
  font-size: 16px;
  line-height: 1;
}

.suggestion-text {
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.suggestion-name {
  font-size: 0.82rem;
  font-weight: 600;
  color: var(--ion-color-dark);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.suggestion-address {
  font-size: 0.7rem;
  line-height: 1.35;
  color: var(--ion-color-medium, #92949c);
  /* No truncation — addresses just wrap to as many lines as they need.
     .search-suggestions scrolls (max-height: 60vh) as a safety net instead
     of clipping any individual row's text. */
  white-space: normal;
  word-break: break-word;
}

/* Scoped to .search-bar-wrapper (Explore's own container) rather than the
   bare .compact-searchbar class — this file's <style> isn't scoped, so an
   unscoped .compact-searchbar rule here was leaking into every other view
   that reuses that shared class (Search/Trip/Store/etc.), fighting their
   own frosted-glass styling with !important. */
.search-bar-wrapper .compact-searchbar {
  --border-radius: var(--radius-lg) !important;
  border-radius: var(--radius-lg) !important;
  --padding-start: 30px;
  --padding-end: 64px; /* room for the right-side Go / clear buttons */
  padding: 0;
  height: 46px !important;
  min-height: 46px !important;
  max-height: 46px !important;
  --height: 46px;
  margin: 0;
  border: none !important;
  box-shadow: none !important;
}

.search-bar-wrapper .compact-searchbar::part(container) {
  border-radius: var(--radius-lg) !important;
  height: 46px !important;
  min-height: 46px !important;
  max-height: 46px !important;
  width: 100% !important;
  border: none !important;
  box-shadow: none !important;
}

.search-bar-wrapper .compact-searchbar::part(input) {
  height: 100% !important;
  width: 100% !important;
  border-radius: var(--radius-lg) !important;
  padding-inline-start: 30px !important;
  padding-inline-end: 12px !important;
  font-size: 0.8rem !important;
  font-weight: 500;
}

.search-bar-wrapper .compact-searchbar::part(input)::placeholder {
  font-size: 0.78rem !important;
}

.compact-searchbar::part(input)::-webkit-input-placeholder {
  font-size: 0.78rem !important;
}

.header-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.filter-btn-wrapper {
  position: relative;
  display: inline-flex;
}

.header-btn {
  --border-radius: 50%;
  height: 46px !important;
  width: 46px !important;
  min-height: 46px !important;
  max-height: 46px !important;
  min-width: 46px !important;
  max-width: 46px !important;
  margin: 0;
  --padding-start: 0;
  --padding-end: 0;
  --color: #fff;
  --background: var(--ion-color-carrot);
  --box-shadow: var(--card-shadow-hover);
  flex-shrink: 0;
}

.campus-bar-row {
  display: flex;
  align-items: flex-end;
  gap: 12px;
  padding: 0px 16px 12px; /* Increased top padding for tags */
  pointer-events: auto;
}

.campus-filter-wrapper {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding-top: 14px; /* Space for the tag */
}

.special-promo-tag {
  position: absolute;
  top: 0;
  font-size: 0.55rem;
  font-weight: 900;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  background: linear-gradient(135deg, #facc15 0%, #ca8a04 100%);
  color: #422006;
  padding: 1px 6px;
  border-radius: 4px;
  box-shadow: 0 2px 6px rgba(250, 204, 21, 0.4);
  z-index: 10;
  white-space: nowrap;
  transform: translateY(8px);
}

.category-bar-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px 16px 8px;
  pointer-events: auto;
}

.category-bar {
  flex: 1;
  display: flex;
  gap: 10px;
  overflow-x: auto;
  padding-bottom: 2px;
  scrollbar-width: none;
  -ms-overflow-style: none;
}

.category-bar::-webkit-scrollbar {
  display: none;
}

/* Draggable scrollable category bar for desktop */
.category-bar.scrollable {
  cursor: grab;
  user-select: none;
  -webkit-user-select: none;
  scroll-behavior: auto;
}

.category-bar.scrollable:active {
  cursor: grabbing;
}

.category-bar.scrollable.dragging {
  scroll-behavior: auto;
}

.modern-category-chip {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--card-bg) !important;
  color: var(--cat-color);
  height: 36px;
  border-radius: 999px;
  padding: 0 14px;
  border: 1px solid var(--card-border);
  font-weight: 600;
  font-size: 0.8rem;
  transition: all 0.2s ease;
  flex-shrink: 0;
  box-shadow: var(--card-shadow);
}

.modern-category-chip ion-label {
  margin: 0;
}

.modern-category-chip.active {
  background: var(--cat-color) !important;
  color: #ffffff;
  border-color: transparent;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
}

.category-icon { margin-right: 6px; }
.category-image {
  width: 16px;
  height: 16px;
  margin-right: 6px;
  border-radius: 50%;
  object-fit: cover;
  flex-shrink: 0;
}



/* =========================
   PREMIUM LOCATION CARDS
========================= */
.modern-location-card {
  margin: 16px 0;
  background: var(--card-bg);
  border-radius: var(--radius-lg);
  overflow: hidden;
  box-shadow: var(--card-shadow);
  border: 1px solid var(--card-border);
  transition: all 0.25s ease;
  cursor: pointer;
  position: relative;
}

.modern-location-card.active-card {
  border: 2px solid var(--ion-color-carrot) !important;
  box-shadow: var(--card-shadow-hover);
}

.card-inner {
  display: flex;
  height: var(--explore-card-height);
}

.card-image-section {
  width: 100px;
  height: 100%;
  flex-shrink: 0;
  position: relative;
  background: var(--ion-background-color-step-100, #f0f0f0);
}

.card-image-section img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.card-info-section {
  flex: 1;
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  justify-content: flex-start;
  gap: 6px;
  min-width: 0;
}

.info-top .title-text {
  margin: 0 0 4px 0;
  font-size: 1rem;
  font-weight: 850;
  line-height: 1.25;
  color: var(--ion-color-dark);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.info-top .metas {
  display: flex;
  flex-direction: column;
  align-items: flex-start !important;
  gap: 2px;
  font-size: 0.7rem;
  font-weight: 600;
  color: var(--ion-color-medium);
  opacity: 0.8;
}

/* Map cards: views + distance in the first column, the added date in a second one */
.modern-location-card:not(.list-mode-card) .info-top .metas {
  display: grid;
  grid-template-columns: auto auto;
  grid-auto-rows: auto;
  justify-content: start;
  column-gap: 14px;
  row-gap: 2px;
}
.modern-location-card:not(.list-mode-card) .info-top .metas > :nth-child(1) { grid-column: 1; grid-row: 1; }
.modern-location-card:not(.list-mode-card) .info-top .metas > :nth-child(2) { grid-column: 2; grid-row: 1; }
.modern-location-card:not(.list-mode-card) .info-top .metas > :nth-child(3) { grid-column: 1; grid-row: 2; }

.metas {
  display: flex;
  flex-direction: column;
  align-items: flex-start !important;
  gap: 4px;
  font-size: 0.7rem;
  font-weight: 600;
  color: var(--ion-color-medium);
  opacity: 0.8;
}

.meta-dot { font-size: 1rem; opacity: 0.5; }

.info-bottom {
  margin-top: auto;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.distance {
  font-size: 0.75rem;
  font-weight: 800;
  color: var(--ion-color-medium);
}

.action-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  margin-left: -12px; /* Pull button to align text */
  margin-top: 4px;
}

/* =========================
   PARTNER TIERS (EXPLORE)
========================= */
/* Partner Tiers (Explore) */
.modern-location-card.tier-gold {
  --tier-bg: var(--tier-gold-bg);
  --tier-border: #facc15;
}

.modern-location-card.tier-silver {
  --tier-bg: var(--tier-silver-bg);
  --tier-border: #cbd5e1;
}

.modern-location-card.tier-bronze {
  --tier-bg: var(--tier-bronze-bg);
  --tier-border: #fed7aa;
}

/* Dark Mode Overrides */






/* Tier Badges (below) */

.tier-header { margin-bottom: 6px; display: flex; }

.tier-badge {
  padding: 3px 8px;
  border-radius: 6px;
  font-size: 0.55rem;
  font-weight: 900;
  letter-spacing: 0.05em;
  display: flex;
  align-items: center;
  gap: 3px;
  color: #fff;
}

.tier-badge.gold { background: linear-gradient(135deg, #facc15 0%, #ca8a04 100%); color: #422006; }
.tier-badge.silver { background: linear-gradient(135deg, #cbd5e1 0%, #64748b 100%); color: #0f172a; }
.tier-badge.bronze { background: linear-gradient(135deg, #d97706 0%, #78350f 100%); color: #fff; }

.premium-verified {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  font-size: 0.65rem;
  font-weight: 900;
  width: 130px; /* Fixed width for consistency */
  height: 30px;
  border-radius: 10px;
  letter-spacing: 0.02em;
  background: rgba(var(--ion-color-dark-rgb), 0.05);
  flex-shrink: 0;
}

.tier-gold .premium-verified { color: #ca8a04; background: rgba(202, 138, 4, 0.1); }
.tier-silver .premium-verified { color: #64748b; background: rgba(100, 116, 139, 0.1); }
.tier-bronze .premium-verified { color: #d97706; background: rgba(217, 119, 6, 0.1); }

/* Metallic Flare */
.premium-flare {
  position: absolute;
  top: 0;
  left: -100%;
  width: 100%;
  height: 100%;
  background: linear-gradient(
    110deg,
    transparent 30%,
    rgba(255, 255, 255, 0) 35%,
    rgba(255, 255, 255, 0.45) 50%,
    rgba(255, 255, 255, 0) 65%,
    transparent 70%
  );
  animation: shine-flare 5s infinite cubic-bezier(0.4, 0, 0.2, 1);
  pointer-events: none;
  z-index: 10;
}

@keyframes shine-flare {
  0% { transform: translateX(0); }
  25% { transform: translateX(300%); }
  100% { transform: translateX(300%); }
}

/* FLOATING RESULTS BAR (HORIZONTAL SLIDER) */
.floating-results-bar {
  position: absolute;
  transition: bottom 0.35s ease;
  bottom: var(--floating-tab-bar-offset);
  left: 0;
  right: 0;
  z-index: 1000;
  pointer-events: none;
}

.horizontal-scroll-wrapper {
  display: flex;
  overflow-x: auto;
  overflow-y: hidden;
  padding: 6px 0 6px;
  scroll-snap-type: x mandatory;
  -webkit-overflow-scrolling: touch;
  pointer-events: auto;
  scrollbar-width: none;
}

.horizontal-scroll-wrapper::-webkit-scrollbar {
  display: none;
}

.cards-track {
  display: flex;
  padding: 0 16px;
  gap: 12px;
  will-change: transform;
}

.map-empty-hint {
  flex: 0 0 60vw;
  max-width: 240px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 12px;
  border-radius: 20px;
  text-align: center;
  font-size: 13px;
  color: var(--ion-color-medium);
  background: rgba(var(--card-bg-rgb), 0.88);
  backdrop-filter: blur(20px) saturate(180%);
}

.modern-location-card {
  flex: 0 0 85vw;
  max-width: 380px;
  margin: 0;
  background: rgba(var(--card-bg-rgb), 0.88);
  backdrop-filter: blur(20px) saturate(180%);
  -webkit-backdrop-filter: blur(20px) saturate(180%);
  border-radius: var(--radius-lg);
  overflow: hidden;
  box-shadow: var(--card-shadow-hover);
  border: 1px solid var(--card-border);
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  cursor: pointer;
  position: relative;
  scroll-snap-align: center;
  will-change: transform;
  scroll-snap-stop: always;
}

@media (min-width: 768px) {
  .modern-location-card {
    flex: 0 0 350px;
  }
}

.card-inner {
  display: flex;
  height: var(--explore-card-height); 
}

.card-image-section {
  width: 100px;
  height: 100%;
  flex-shrink: 0;
  position: relative;
  background: var(--ion-background-color-step-100, #f0f0f0);
}

.card-image-section img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

/* Partner banner/logo images: show the whole picture (not a cropped slice)
   over a blurred, dimmed copy of itself so the 100px column still looks full. */
.card-image-section.brand-image {
  overflow: hidden;
  background-size: cover;
  background-position: center;
}
.card-image-section.brand-image::before {
  content: '';
  position: absolute;
  inset: -12px;
  background: inherit;
  filter: blur(12px) brightness(0.55);
}
.card-image-section.brand-image img {
  position: relative;
  object-fit: contain;
}

.floating-tier-badge {
  position: absolute;
  top: 8px;
  left: 8px;
  z-index: 5;
}

.tier-pill {
  padding: 4px 10px;
  border-radius: 20px;
  font-size: 0.65rem;
  font-weight: 800;
  display: flex;
  align-items: center;
  gap: 4px;
  text-transform: uppercase;
  letter-spacing: 0.03em;
  box-shadow: 0 4px 12px rgba(0,0,0,0.2);
}

.tier-pill.gold { background: linear-gradient(135deg, #fbbf24 0%, #d97706 100%); color: #451a03; }
.tier-pill.silver { background: linear-gradient(135deg, #94a3b8 0%, #475569 100%); color: #f8fafc; }
.tier-pill.bronze { background: linear-gradient(135deg, #b45309 0%, #78350f 100%); color: #fff; }

.card-info-section {
  flex: 1;
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  min-width: 0; 
}

.title-text {
  margin: 0 0 4px 0;
  font-size: 1rem;
  font-weight: 700;
  color: var(--ion-color-dark);
  line-height: 1.3;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px;
}

.verified-badge {
  color: #3897f0; /* Instagram Blue */
  font-size: 1rem;
  filter: drop-shadow(0 0 2px rgba(56, 151, 240, 0.3));
  flex-shrink: 0;
  vertical-align: middle;
}
.claimed-badge {
  color: var(--ion-color-success);
  font-size: 1rem;
  flex-shrink: 0;
  vertical-align: middle;
}
.meta {
  font-size: 0.7rem;
  font-weight: 500;
  color: var(--ion-color-step-600, #666);
  white-space: nowrap;
  display: flex;
  align-items: center;
  gap: 4px;
}

.card-info-section.has-offer { position: relative; }
.card-info-section.has-offer .info-top { padding-top: 10px; }
.corner-offer-tab {
  position: absolute;
  top: 0;
  right: 0;
  z-index: 6;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 3px 9px 3px 10px;
  border-radius: 0 0 0 10px;
  background: var(--ion-color-carrot);
  color: #fff;
  font-size: 0.6rem;
  font-weight: 800;
  line-height: 1.2;
  white-space: nowrap;
}
.corner-offer-tab ion-icon { font-size: 11px; }
.meta.type-badge {
  color: var(--ion-color-carrot);
  font-weight: 600;
}

.floating-status-pill {
  position: absolute;
  padding: 4px 10px;
  border-radius: 8px;
  font-size: 0.65rem;
  font-weight: 700;
  display: flex;
  align-items: center;
  gap: 4px;
  text-transform: uppercase;
  letter-spacing: 0.02em;
  z-index: 10;
  box-shadow: 0 2px 8px rgba(0,0,0,0.2);
}

.floating-status-pill.bottom-left {
  bottom: 8px;
  left: 8px;
}

.floating-status-pill.open {
  background: rgba(34, 197, 94, 0.9);
  color: #fff;
}

.floating-status-pill.closed {
  background: rgba(239, 68, 68, 0.9);
  color: #fff;
}

.ion-palette-dark .meta { color: #d1d5db; }

.meta-dot { 
  opacity: 0.5; 
  font-size: 0.5rem;
  margin: 0 2px;
}

.distance {
  font-size: 0.75rem;
  font-weight: 800;
  color: var(--ion-color-carrot);
  margin-top: 2px;
}

.info-actions {
  margin-top: auto;
}

.action-row {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
}

/* Map/list card actions: save, share, navigate and Details all sit together
   on the right (the earlier rule's space-between + negative left margin
   pushed Save off to the far left). */
.info-actions .action-row {
  justify-content: flex-end;
  margin-left: 0;
  gap: 4px;
}

.action-icons {
  display: flex;
  align-items: center;
  gap: 4px;
}

.icon-btn {
  --padding-start: 6px;
  --padding-end: 6px;
  height: 32px;
  width: 32px;
  --border-radius: 50%;
  margin: 0;
}

.icon-btn ion-icon {
  font-size: 18px;
}

.tags-popover {
  --width: 200px;
}

.tags-popover ion-content {
  --padding-top: 8px;
  --padding-bottom: 8px;
}

.popover-tag-item {
  --padding-start: 12px;
  --min-height: 40px;
  font-size: 0.9rem;
  font-weight: 600;
}

.detail-btn {
  --padding-start: 12px;
  --padding-end: 12px;
  height: 32px;
  font-size: 0.8rem;
  font-weight: 800;
  background: rgba(var(--ion-color-carrot-rgb), 0.15);
  border-radius: var(--radius-md);
  margin: 0;
  letter-spacing: 0.05em;
}

.ion-palette-dark .detail-btn {
  --background: var(--ion-color-carrot);
  --color: #ffffff;
}

/* Same "gold plating" design token Product's cards use (theme/variables.css
   .tier-card-gold/-silver/-bronze): theme-aware --tier-*-bg gradient + a
   solid tier-colored border. Reusing the shared tokens instead of a
   one-off local color keeps this visually identical to Product and
   correct in both light/dark mode. Size/shadow are untouched — only
   background+border differ from a regular card. */
.modern-location-card.tier-gold {
  background: var(--tier-gold-bg) !important;
  border: 1.5px solid #eab308 !important;
}
.modern-location-card.tier-silver {
  background: var(--tier-silver-bg) !important;
  border: 1.5px solid #cbd5e1 !important;
}
.modern-location-card.tier-bronze {
  background: var(--tier-bronze-bg) !important;
  border: 1.2px solid #d97706 !important;
}

/* Metallic Flare Animation */
.premium-flare {
  position: absolute;
  top: 0;
  left: -150%;
  width: 150%;
  height: 100%;
  background: linear-gradient(
    110deg,
    transparent 40%,
    rgba(255, 255, 255, 0.6) 50%,
    transparent 60%
  );
  animation: shine-flare 5s infinite cubic-bezier(0.42, 0, 0.58, 1);
  pointer-events: none;
  z-index: 10;
}

@keyframes shine-flare {
  0% { transform: translateX(0); }
  25% { transform: translateX(250%); }
  100% { transform: translateX(250%); }
}

.ion-palette-dark .premium-flare {
  background: linear-gradient(
    110deg,
    transparent 40%,
    rgba(255, 255, 255, 0.25) 50%,
    transparent 60%
  );
}

/* =========================
   NEW UI ELEMENTS (MODE TOGGLE & FAB)
========================= */
.map-floating-actions {
  position: absolute;
  bottom: calc(var(--floating-tab-bar-offset) + var(--explore-card-height) + 16px);
  right: 20px;
  z-index: 1001;
  pointer-events: auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
  transition: bottom 0.3s ease;
}

.map-floating-actions.list-mode {
  /* Sits above the results-count footer pill, not on top of it. */
  bottom: calc(var(--floating-tab-bar-offset) + 60px);
}

.floating-action-btn {
  --color: var(--ion-color-carrot);
  --background: var(--ion-background-color);
  --border-radius: 50%;
  width: 48px;
  height: 48px;
  --box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
  margin: 0;
}

.floating-action-btn ion-icon {
  font-size: 24px;
}

.filter-toggle-btn {
  position: relative;
}

.badge-count {
  position: absolute;
  top: -2px;
  right: -2px;
  background: #ff4d4d; /* More distinct red for the badge */
  color: white;
  font-size: 10px;
  min-width: 18px;
  height: 18px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  font-weight: 800;
  border: 2px solid white;
  z-index: 10;
  box-shadow: 0 2px 4px rgba(0,0,0,0.2);
  pointer-events: none;
}

/* Locating Status Badge */
.locating-status-badge {
  position: absolute;
  bottom: calc(var(--explore-card-height) + 12px);
  left: 50%;
  transform: translateX(-50%);
  background: var(--card-bg);
  padding: 8px 16px;
  border-radius: 999px;
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 13.5px;
  font-weight: 600;
  color: var(--ion-color-carrot-shade);
  box-shadow: var(--card-shadow-hover);
  z-index: 2000;
  border: 1px solid var(--card-border);
  pointer-events: none;
  animation: fadeIn 0.3s ease-out;
  white-space: nowrap;
  max-width: calc(100vw - 32px);
}

.pulse-dot {
  width: 8px;
  height: 8px;
  background: var(--ion-color-carrot);
  border-radius: 50%;
  position: relative;
}

.pulse-dot::after {
  content: '';
  position: absolute;
  top: 0;
  left: 0;
  width: 8px;
  height: 8px;
  background: var(--ion-color-carrot);
  border-radius: 50%;
  animation: pulse-ring 1.5s cubic-bezier(0.455, 0.03, 0.515, 0.955) infinite;
}

@keyframes pulse-ring {
  0% { transform: scale(0.7); opacity: 0.8; }
  80%, 100% { transform: scale(2.5); opacity: 0; }
}

@keyframes fadeIn {
  from { opacity: 0; transform: translate(-50%, 10px); }
  to { opacity: 1; transform: translate(-50%, 0); }
}

.list-view-overlay {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 800;
  background: var(--ion-background-color);
  padding-top: 140px; /* Default fallback */
  overflow-y: auto;
}

.list-container {
  max-width: 1200px;
  margin: 0 auto;
  padding: 0 16px 100px;
}

/* Card Tags */
.card-tags-row {
  display: flex;
  flex-wrap: nowrap;
  gap: 6px;
  margin-top: 6px;
  width: 100%;
  overflow: hidden;
}

.card-tag {
  font-size: 0.65rem;
  font-weight: 800;
  color: var(--ion-color-step-850, #1f2937);
  background: rgba(var(--ion-color-dark-rgb), 0.06);
  padding: 3px 8px;
  border-radius: var(--radius-sm);
  text-transform: lowercase;
  border: 1px solid var(--card-border);
  letter-spacing: 0.01em;
  flex-shrink: 1;
  min-width: 0;
  max-width: 100px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.card-tag.more-tags {
  flex-shrink: 0;
}

.card-tag.highlight {
  background: rgba(var(--ion-color-carrot-rgb), 0.12);
  color: var(--ion-color-carrot);
  border-color: rgba(var(--ion-color-carrot-rgb), 0.25);
}

.ion-palette-dark .card-tag {
  background: rgba(255, 255, 255, 0.12);
  color: #d1d5db;
  border-color: rgba(255, 255, 255, 0.1);
}

.card-tag.more-tags {
  background: var(--ion-color-carrot);
  color: white;
  border-color: var(--ion-color-carrot);
}

.ion-palette-dark .card-tag.highlight {
  background: rgba(var(--ion-color-carrot-rgb), 0.2);
  color: var(--ion-color-carrot);
}


.list-header {
  margin-bottom: 20px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--card-border);
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.sort-btn-simple {
  --padding-start: 12px;
  --padding-end: 10px;
  --border-radius: var(--radius-md);
  --background: var(--card-bg);
  --box-shadow: var(--card-shadow);
  border: 1px solid var(--card-border);
  border-radius: var(--radius-md);
  height: 34px;
  font-size: 0.85rem;
  font-weight: 600;
  color: var(--ion-color-medium);
  margin: 0;
}

.sort-btn-simple ion-icon {
  color: var(--ion-color-carrot);
  font-size: 18px;
}

.list-header h3 {
  font-size: 1.4rem;
  font-weight: 800;
  margin: 0;
  color: var(--ion-color-dark);
}

.vertical-cards-stack {
  display: grid;
  grid-template-columns: 1fr;
  gap: 16px;
}

@media (min-width: 768px) {
  .vertical-cards-stack {
    grid-template-columns: repeat(2, 1fr);
  }
}

@media (min-width: 1024px) {
  .vertical-cards-stack {
    grid-template-columns: repeat(3, 1fr);
  }
}

.list-mode-card {
  flex: none !important;
  max-width: none !important;
  width: 100% !important;
}

/* Subtle crossfade for the featured slot when auto-rotation (or a
   tab-switch) swaps in a different sponsored partner — kept short and
   opacity-only so it reads as a gentle refresh, not a flashy transition.
   No transition `mode`, so the old and new card fade concurrently instead
   of old-fades-out-THEN-new-fades-in (which left a visible blank gap).
   The leaving card is taken out of flow so it overlaps the incoming one
   in place, rather than both taking up space and doubling the height. */
.featured-fade-wrapper {
  position: relative;
}
.featured-fade-enter-active,
.featured-fade-leave-active {
  transition: opacity 0.4s ease;
}
.featured-fade-enter-from,
.featured-fade-leave-to {
  opacity: 0;
}
.featured-fade-leave-active {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
}

/* The map view's featured slot sits inside a horizontal-scrolling flex
   track (.cards-track), but wrapping it in .featured-fade-wrapper takes it
   out of being a direct flex child — so this wrapper carries the same
   flex-basis the carousel cards normally get, and the card inside it just
   fills the wrapper instead of setting its own competing flex-basis. */
.featured-map-slot {
  flex: 0 0 85vw;
  max-width: 380px;
}
.featured-map-card {
  flex: none !important;
  width: 100% !important;
  max-width: 100% !important;
}


.infinite-scroll-sentinel {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 30px 0 60px;
  width: 100%;
  gap: 12px;
}

.infinite-scroll-sentinel .loading-text {
  font-size: 14px;
  color: var(--ion-color-medium);
  font-weight: 500;
}

.map-dimmed {
  filter: grayscale(0.5) blur(2px);
  opacity: 0.8;
}

/* Transitions */
.fade-slide-enter-active,
.fade-slide-leave-active {
  transition: all 0.4s cubic-bezier(0.4, 0, 0.2, 1);
}

.fade-slide-enter-from {
  opacity: 0;
  transform: translateY(30px);
}

.fade-slide-leave-to {
  opacity: 0;
  transform: translateY(30px);
}

.empty-state {
  padding: 60px 20px;
  text-align: center;
  color: var(--ion-color-medium);
}

.empty-state ion-icon {
  font-size: 64px;
  margin-bottom: 16px;
  opacity: 0.3;
}

/* =========================
   VIEW MODE SWITCH (BASE)
========================= */
.view-mode-switch {
  display: inline-flex;
  gap: 6px;
  align-items: center;
  justify-content: center;

  padding: 6px;
  border-radius: 14px;
  background: var(--ion-background-color);

  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);

  /* animation consistency */
  transition: transform 0.25s ease,
  opacity 0.2s ease;
}

/* =========================
   FLOATING (Map / Both)
========================= */
.view-mode-switch.floating {
  position: fixed;
  top: 150px; /* Below the search/category header */
  left: 50%;
  transform: translateX(-50%);
  z-index: 2000; /* Above header */
}

/* =========================
   INLINE (List)
========================= */
.view-mode-switch.inline {
  position: relative;
  display: flex;
  justify-content: center;
  margin-bottom: 8px;

  background: transparent;
  box-shadow: none;
}

.view-mode-switch {
  will-change: transform, opacity;
}

.view-mode-fab {
  bottom: calc(92px + var(--floating-tab-bar-extra-offset)); /* above floating tab bar */
  left: 12px;
  z-index: 30;
}

/* shrink FAB list spacing */
.view-mode-fab ion-fab-list {
  margin-bottom: 6px;
}

/* shared base */
.fab-right,
.view-mode-fab {
  position: fixed;
  z-index: 30;
  transition: bottom 0.35s cubic-bezier(.25, .8, .25, 1);
}

/* left FAB horizontal offset */
.view-mode-fab {
  left: 12px;
}

/* right FAB offset */
.fab-right {
  right: 20px;
}

/* MAP ONLY */
.fab-right.map,
.view-mode-fab.map {
  bottom: calc(5vh + var(--floating-tab-bar-extra-offset)); /* above floating tab bar */
}

/* BOTH — panel collapsed */
.fab-right.panel-collapsed,
.view-mode-fab.panel-collapsed {
  bottom: calc(26vh + var(--floating-tab-bar-extra-offset));
}

/* BOTH — panel open */
.fab-right.panel-open,
.view-mode-fab.panel-open {
  bottom: calc(62vh + var(--floating-tab-bar-extra-offset));
}

.clear-chip {
  --background: var(--card-bg);
  --color: var(--ion-color-carrot);
  border: 1px dashed var(--ion-color-carrot);
  border-radius: 999px;
  font-weight: 700;
  width: auto;
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 38px;
  padding: 0 16px;
  margin: 0;
  background: var(--card-bg) !important;
  box-shadow: var(--card-shadow);
}

.floating-clear {
  border: 1px solid var(--ion-color-carrot) !important;
  color: var(--ion-color-carrot) !important;
  margin-left: 0;
  flex-shrink: 0;
}

.footer-count {
  text-align: center;
  padding: 3px 0;
  font-size: 14px;
  color: var(--ion-color-medium);
  background: transparent;
}

/* Floats over the map/list content as a frosted pill (see SearchView's
   matching .footer-count), instead of a solid ion-footer bar. */
.list-mode-footer-count {
  position: absolute;
  left: 0;
  right: 0;
  bottom: calc(var(--floating-tab-bar-offset) + 4px);
  display: flex;
  justify-content: center;
  pointer-events: none;
  z-index: 1001;
}

.list-mode-footer-count small {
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

.ion-palette-dark .list-mode-footer-count small {
  background: rgba(20, 20, 22, 0.65);
}



/* Place cards. Held under .place-card because .card-inner, .metas and friends
   are global and shared with Search and the house ads. */
.place-card .info-top .title-text { font-size: 1.0625rem; font-weight: 700; line-height: 1.3; margin: 0 0 8px; }
.place-card .info-top .metas { font-size: 0.8125rem; color: var(--hf-muted-text); opacity: 1; }
.place-card .info-top .meta { font-size: 0.8125rem; color: var(--hf-muted-text); }
.place-card .info-top .meta.type-badge { color: var(--hf-carrot-text); font-weight: 700; }
.place-card .floating-status-pill { padding: 4px 8px; font-size: 0.8125rem; text-transform: none; letter-spacing: 0; }
.place-card .floating-status-pill.open { background: var(--hf-success-fill); }
.place-card .floating-status-pill.closed { background: var(--hf-danger-fill); }
.place-card .card-tag { padding: 4px 8px; font-size: 0.75rem; font-weight: 400; }
.place-card .card-tag.more-tags { background: transparent; color: var(--hf-muted-text); border-color: var(--ion-color-carrot); }

/* List view: the card grows with its content. */
.place-card.list-mode-card { height: auto; }
.place-card.list-mode-card .card-inner { height: 100%; min-height: var(--explore-card-height); }
.place-card.list-mode-card .card-image-section { height: auto; }
.place-card.list-mode-card .card-image-section img { position: absolute; inset: 0; width: 100%; height: 100%; }
.place-card.list-mode-card .card-info-section { padding: 16px; gap: 8px; justify-content: flex-start; }
.place-card.list-mode-card .info-top { display: flex; flex-direction: column; gap: 8px; }
.place-card.list-mode-card .info-top .title-text { margin: 0; }
.place-card.list-mode-card .info-top .metas { flex-direction: row; flex-wrap: wrap; align-items: center !important; gap: 4px 8px !important; margin: 0; }
.place-card.list-mode-card .info-top .meta.type-badge { width: 100%; }
.place-card.list-mode-card .card-tags-row { margin-top: 0; }
</style>

<style>
/*********************************************
 * CAMPUS RADIUS LABEL
 *********************************************/
.campus-radius-label {
  pointer-events: none;
  transform: translateY(-40px); /* Lift it above the center pin */
}

.walk-label-content {
  background: rgba(255, 255, 255, 0.9);
  padding: 8px 14px;
  border-radius: 18px;
  border: 2px solid #ef4444; /* red-500 equivalent */
  box-shadow: 0 4px 15px rgba(0, 0, 0, 0.2);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  white-space: nowrap;
}

.campus-title-small {
  font-size: 0.65rem;
  font-weight: 700;
  color: var(--ion-color-dark);
  opacity: 0.8;
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

.walk-info-row {
  display: flex;
  align-items: center;
  gap: 6px;
}

.ion-palette-dark .walk-label-content {
  background: rgba(28, 28, 30, 0.9);
  border-color: #f87171; /* red-400 */
  color: #fff;
}

.walk-text {
  font-size: 0.8rem;
  font-weight: 800;
  color: #ef4444;
  letter-spacing: 0.02em;
}

.ion-palette-dark .walk-text {
  color: #f87171;
}
</style>

<style>
/* For You Info Card */
.for-you-info {
  margin: 0 16px 16px;
  border-radius: 12px;
  background: var(--ion-background-color);
  border: 1px solid rgba(var(--ion-color-carrot-rgb), 0.3);
  box-shadow: var(--card-shadow);
}

.for-you-row {
  display: flex;
  align-items: flex-start;
  gap: 12px;
}

.for-you-icon {
  flex-shrink: 0;
  margin-top: 2px;
}

.for-you-row > div {
  flex: 1;
  min-width: 0;
}

.for-you-row strong {
  display: block;
  font-size: 16px;
  color: var(--ion-text-color);
  margin-bottom: 4px;
}

.for-you-row p {
  margin: 0 0 8px;
  font-size: 13px;
  color: var(--ion-color-medium);
  line-height: 1.4;
}

/* Factor rows */
.for-you-factors {
  margin-top: 8px;
}

.factor-row {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 4px;
  flex-wrap: wrap;
}

.factor-row ion-icon {
  flex-shrink: 0;
}

.factor-label {
  font-size: 12px;
  color: var(--ion-color-medium);
  flex-shrink: 0;
}

.factor-values {
  font-size: 12px;
  color: var(--ion-text-color);
  font-weight: 500;
}

/* Dark mode support */
.ion-palette-dark .for-you-info {
  background: var(--ion-background-color);
  border-color: rgba(var(--ion-color-carrot-rgb), 0.4);
}

.ion-palette-dark .for-you-row strong {
  color: var(--ion-text-color);
}

.ion-palette-dark .for-you-row p {
  color: var(--ion-color-medium);
}

.ion-palette-dark .factor-values {
  color: var(--ion-text-color);
}

/* Responsive for small devices */
@media (max-width: 480px) {
  .factor-row {
    gap: 4px;
  }
  
  .factor-label,
  .factor-values {
    font-size: 11px;
  }
}
</style>

<style>
/* Force readable text colors for tiered cards in dark mode */

/* Force readable text colors for tiered cards in dark mode */
.ion-palette-dark .modern-location-card.tier-gold .title-text,
.ion-palette-dark .modern-location-card.tier-silver .title-text,
.ion-palette-dark .modern-location-card.tier-bronze .title-text {
  color: #ffffff !important;
}
</style>

<style>
/* Filter bottom sheet: centered title, plain "Reset" link (no separate
   close button — the sheet's own drag handle / backdrop tap dismiss it),
   and a full-width "Show results" CTA pinned to the bottom. */
.filter-modal {
  --border-radius: var(--radius-xl) var(--radius-xl) 0 0;
}

.filter-modal-header ion-toolbar {
  --background: transparent;
  --min-height: 52px;
}

.filter-modal-header ion-title {
  text-align: center;
  font-weight: 800;
  font-size: 1.05rem;
  letter-spacing: -0.02em;
}

.modal-reset-btn {
  --color: var(--ion-color-carrot);
  font-weight: 700;
  text-transform: none;
}

.filter-modal-content {
  --background: var(--ion-background-color);
}

.filter-modal-footer {
  --background: transparent;
  background: transparent;
  padding: 8px 16px calc(12px + var(--safe-area-inset-bottom, 0px));
}

.show-results-btn {
  --border-radius: var(--radius-lg);
  --box-shadow: 0 8px 20px rgba(var(--ion-color-carrot-rgb), 0.3);
  height: 52px;
  font-weight: 700;
  font-size: 1rem;
  margin: 0;
}

/* Header matches Browse and the Store: see-through, blurred round buttons and switch. */
.search-row-container .header-btn, .search-row-container .nav-search-btn, .search-row-container .explore-switch {
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
}
.search-row-container .header-btn { --background: rgba(255, 255, 255, 0.65); --color: var(--ion-color-dark); border: 1px solid var(--card-border); border-radius: 50%; }
.search-row-container .nav-search-btn, .search-row-container .explore-switch { background: rgba(255, 255, 255, 0.65); border: 1px solid var(--card-border); }
.search-row-container .nav-search-btn, .search-row-container .header-btn ion-icon { color: var(--ion-color-dark); }
.search-row-container .explore-switch { padding: 0; }
.ion-palette-dark .search-row-container .header-btn { --background: rgba(20, 20, 22, 0.65); }
.ion-palette-dark .search-row-container .nav-search-btn, .ion-palette-dark .search-row-container .explore-switch { background: rgba(20, 20, 22, 0.65); }
/* Same height as a place card: a taller one stretches the whole strip. */
.map-pro-card { flex: 0 0 240px; height: calc(var(--explore-card-height) + 2px); pointer-events: auto; }
.map-pro-card .pro-invite.pro-invite--tile { gap: 10px; padding: 16px; }
/* No room for the logo here: without it the text and button can breathe. */
.map-pro-card .pro-invite .pro-invite-mark { display: none; }
</style>