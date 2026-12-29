<template>
  <ion-page>
    <ion-header ref="headerRef" :class="{ 'ion-no-border immersive-header': immersiveResults,'is-scrolled': immersiveResults && isScrolled, 'has-ads': isNative && !isAdFree && currentStep === STEP_RESULTS, 'house-ad-top': adSlotCollapsed && currentStep === STEP_RESULTS }">
      <!-- Native (mobile) AdMob banner - shown only on results step -->
      <div v-if="isNative && !isAdFree && currentStep === STEP_RESULTS" id="ad-space-scan-results" :style="adSpaceStyle(adSlotCollapsed)"></div>
      <ad-remove-line space-id="ad-space-scan-results" />
      <!-- House-ad banner (web, or the real banner failed to fill / LevelPlay is
           disabled), like Trip/Store/Search — minus 'product' ads, since this
           IS the product/ingredient flow. Replaces the in-content native card
           that used to sit under the result actions. -->
      <HouseAdCard
          v-if="!isAdFree && currentStep === STEP_RESULTS && (!isNative || failedAdSpaceId === 'ad-space-scan-results')"
          variant="banner"
          exclude-kind="product"
      />

      <app-header
          :title="$t('scanIngredients.title')"
          :icon="scanOutline"
          :showBack="true"
          backRoute="/home"
          :transparent="immersiveResults && !isScrolled"
          :contrast="immersiveResults && !!croppedPreviewUrl && !isScrolled"
      >
        <template #end>
          <ion-button @click="$router.push('/profile/scan-history')">
            <ion-icon slot="icon-only" :icon="timeOutline" />
          </ion-button>
        </template>
        <template #actions>
          <ion-item
              button
              :detail="false"
              lines="none"
              @click="showDetailedDisclaimer = true"
          >
            <ion-icon slot="start" :icon="helpCircleOutline" />
            <ion-label>{{ $t('scanIngredients.help') }}</ion-label>
          </ion-item>
        </template>
      </app-header>
    </ion-header>

    <ion-content
        ref="contentRef"
        :class="{ 'ion-padding': !immersiveResults, 'results-immersive': immersiveResults }"
        :fullscreen="immersiveResults"
        :style="headerHeight ? { '--results-header-height': `${headerHeight}px` } : undefined"
        :scroll-events="true"
        @ionScroll="handleScroll"
    >

      <ion-modal :is-open="showSimpleDisclaimer" backdrop-dismiss="false">
        <ion-header>
          <ion-toolbar>
            <ion-title>{{ $t('scanIngredients.disclaimer.title') }}</ion-title>
          </ion-toolbar>
        </ion-header>

        <ion-content class="ion-padding">
          <p style="margin-bottom: 12px;">
            {{ $t('scanIngredients.disclaimer.message') }}
          </p>

          <blockquote style="font-size: 14px; color: var(--ion-color-success); border-left: 4px solid var(--ion-color-success); padding-left: 8px;">
            <em>
              {{ $t('scanIngredients.disclaimer.verse') }}
            </em> <br />
            <small>{{ $t('scanIngredients.disclaimer.verseRef') }}</small>
          </blockquote>

          <div style="margin-top: 20px; display: flex; flex-direction: column; gap: 12px;">
            <!-- First row: Agree + Learn More -->
            <div style="display: flex; gap: 8px; width: 100%;">
              <ion-button style="flex: 1;" color="carrot" @click="acceptDisclaimer">
                {{ $t('scanIngredients.disclaimer.agree') }}
              </ion-button>
              <ion-button style="flex: 1;" fill="outline" color="medium" @click="showDetails">
                {{ $t('scanIngredients.disclaimer.learnMore') }}
              </ion-button>
            </div>

            <!-- Second row: No want to use -->
            <ion-button expand="block" fill="outline" color="medium" @click="declineDisclaimer">
              {{ $t('scanIngredients.disclaimer.decline') }}
            </ion-button>
          </div>
        </ion-content>
      </ion-modal>

      <ion-modal :is-open="showDetailedDisclaimer" backdrop-dismiss="false">
        <ion-header>
          <ion-toolbar>
            <ion-title>{{ $t('scanIngredients.details.title') }}</ion-title>
          </ion-toolbar>
        </ion-header>

        <ion-content class="ion-padding">
          <p>
            {{ $t('scanIngredients.details.intro') }}
          </p>

          <h3>{{ $t('scanIngredients.details.stepsTitle') }}</h3>
          <ol>
            <li>
              {{ $t('scanIngredients.details.steps.ocr') }}
            </li>
            <li>
              {{ $t('scanIngredients.details.steps.translate') }}
            </li>
            <li>
              {{ $t('scanIngredients.details.steps.match') }}
            </li>
            <li>
              {{ $t('scanIngredients.details.steps.display') }}
            </li>
          </ol>

          <h3>{{ $t('scanIngredients.details.categories.title') }}</h3>
          <ion-list lines="none">
            <ion-item>
              <ion-label>
                <h2 style="color: var(--ion-color-success); font-weight: bold;">{{ $t('scanIngredients.details.categories.halal.label') }}</h2>
                <p>{{ $t('scanIngredients.details.categories.halal.desc') }}</p>
                <small>{{ $t('scanIngredients.details.categories.halal.examples') }}</small>
              </ion-label>
            </ion-item>

            <ion-item>
              <ion-label>
                <h2 style="color: var(--ion-color-primary); font-weight: bold;">
                  {{ $t('scanIngredients.details.categories.muslimFriendly.label') }}
                </h2>
                <p>{{ $t('scanIngredients.details.categories.muslimFriendly.desc') }}</p>
                <small>{{ $t('scanIngredients.details.categories.muslimFriendly.examples') }}</small>
              </ion-label>
            </ion-item>

            <ion-item>
              <ion-label>
                <h2 style="color: var(--ion-color-warning); font-weight: bold;">
                  {{ $t('scanIngredients.details.categories.syubhah.label') }}
                </h2>
                <p>{{ $t('scanIngredients.details.categories.syubhah.desc') }}</p>
                <small>{{ $t('scanIngredients.details.categories.syubhah.examples') }}</small>
              </ion-label>
            </ion-item>

            <ion-item>
              <ion-label>
                <h2 style="color: var(--ion-color-danger); font-weight: bold;">
                  {{ $t('scanIngredients.details.categories.haram.label') }}
                </h2>
                <p>{{ $t('scanIngredients.details.categories.haram.desc') }}</p>
                <small>{{ $t('scanIngredients.details.categories.haram.examples') }}</small>
              </ion-label>
            </ion-item>

          </ion-list>

          <p style="margin-top: 16px;">
            {{ $t('scanIngredients.details.disclaimerNote') }}
          </p>

          <ion-button expand="block" color="carrot" @click="closeDetailedDisclaimer">
            {{ $t('scanIngredients.details.gotIt') }}
          </ion-button>
        </ion-content>
      </ion-modal>


      <!-- 🟢 Step Indicator -->
      <div v-if="!immersiveResults" class="step-container ion-margin-bottom">
        <div class="step-item" :class="{ active: currentStep >= 0 }">
           <div class="step-dot">
              <ion-icon :icon="cameraOutline" v-if="currentStep <= 0" />
              <ion-icon :icon="checkmarkCircle" v-else />
           </div>
           <span class="step-label">{{ $t('scanIngredients.steps.scan') }}</span>
        </div>
        <div class="step-line" :class="{ active: currentStep >= 1 }"></div>
        <div class="step-item" :class="{ active: currentStep >= 1 }">
           <div class="step-dot">
              <ion-icon :icon="sparklesOutline" v-if="currentStep <= 1" />
              <ion-icon :icon="checkmarkCircle" v-else />
           </div>
           <span class="step-label">{{ $t('scanIngredients.scan.results') }}</span>
        </div>
      </div>

      <!-- 🔍 STEP 1: Capture -->
      <div v-show="currentStep === STEP_CAPTURE" class="step-content">
        <!-- Scan came back empty or failed: explain, give tips, offer a retry -->
        <div v-if="scanFailure" class="scan-failure-card" role="alert" data-testid="scan-failure">
          <div class="scan-failure-head">
            <ion-icon :icon="alertCircleOutline" />
            <strong>{{ $t('scanIngredients.failure.title') }}</strong>
          </div>
          <p class="scan-failure-body">{{ $t(`scanIngredients.failure.${scanFailure}`) }}</p>
          <template v-if="scanFailure !== 'offline'">
            <p class="scan-failure-tips-title">{{ $t('scanIngredients.failure.tipsTitle') }}</p>
            <ul class="scan-failure-tips">
              <li>{{ $t('scanIngredients.failure.tip1') }}</li>
              <li>{{ $t('scanIngredients.failure.tip2') }}</li>
              <li>{{ $t('scanIngredients.failure.tip3') }}</li>
            </ul>
          </template>
          <ion-button expand="block" class="scan-failure-retry" @click="retryAfterFailure">
            {{ $t('scanIngredients.failure.retry') }}
          </ion-button>
          <!-- Most "couldn't read" photos are whole packs: the barcode usually finds the product. -->
          <ion-button
              v-if="scanFailure !== 'offline'"
              expand="block"
              fill="outline"
              class="scan-failure-barcode"
              @click="tryBarcodeInstead"
          >
            <ion-icon :icon="barcodeOutline" slot="start" />
            {{ $t('scanIngredients.failure.tryBarcode') }}
          </ion-button>
        </div>

        <!-- Daily Scan Counter -->
        <div style="margin-bottom: 8px;" v-if="todayScanCount !== null && !isGuest">
          <ion-chip color="primary" style="width: 100%; justify-content: center; height: 32px;">
            <ion-icon :icon="scanOutline"></ion-icon>
            <ion-label>
              {{ $t('scanIngredients.todayScans', {
              used: todayScanCount,
              total: isDonor ? '∞' : DAILY_SCAN_LIMIT + bonusScans
            }) }}
            </ion-label>
          </ion-chip>

          <!-- "Watch ad for +1 scan" is switched off for now (see
               REWARDED_SCANS_ENABLED) — extra scans come from contributions only. -->
          <ion-button
              v-if="REWARDED_SCANS_ENABLED && isNative && !isDonor"
              color="warning"
              expand="block"
              size="small"
              class="ion-margin-top"
              :disabled="loadingAd"
              @click="watchAdForExtraScans"
          >
            <ion-spinner v-if="loadingAd" name="crescent" style="zoom: 0.6; margin-right: 8px;"></ion-spinner>
            <span>🎁 {{ loadingAd ? $t('ui.scanIngredients.loadingAd') : $t('scanIngredients.limit.bonus') }}</span>
          </ion-button>

          <!-- Contribution quota tip -->
          <p v-if="!isDonor" style="font-size: 11px; color: var(--ion-color-medium); text-align: center; margin-top: 8px; margin-bottom: 0; line-height: 1.4;">
            💡 {{ $t('scanIngredients.limit.contributeTip') }}
          </p>
        </div>

        <!-- Hero Header -->
        <div class="ion-text-center">
          <p class="hero-desc">
            {{ $t('scanIngredients.tips.content') || $t('ui.scanIngredients.captureTheIngredientsListToSee') }}
          </p>
        </div>

        <!-- Capture Card: tutorial carousel + buttons live in one panel, not two stacked boxes -->
        <ion-card class="action-card ion-no-margin">
          <!-- Tutorial Hint Carousel -->
          <div v-if="showTutorial" class="tutorial-carousel-wrap">
            <swiper
                :modules="[Autoplay, Pagination]"
                :autoplay="{ delay: 5000 }"
                :loop="false"
                :pagination="{ clickable: true }"
                style="width:100%;"
            >
              <swiper-slide v-for="n in 5" :key="n" style="display:flex; align-items:center; justify-content:center; background:var(--ion-color-light);">
                <img
                    :src="`/hints/hints${n}.webp`"
                    :alt="$t('ui.scanIngredients.tutorialHint', { n })"
                    style="max-width:100%; max-height:220px; object-fit:contain;"
                />
              </swiper-slide>
            </swiper>
          </div>

          <ion-card-content>
            <ion-button expand="block" color="carrot" style="height: 56px; font-weight: 700;" class="ion-margin-bottom" data-tour="scan-photo" @click="pickMethod('camera')">
                <ion-icon slot="start" :icon="cameraOutline" />
                {{ $t('scanIngredients.scan.takePhoto') }}
            </ion-button>

            <div class="mode-tiles-label">{{ $t('scanIngredients.scan.otherWays') }}</div>
            <div class="mode-tiles">
              <button type="button" class="mode-tile" @click="pickMethod('gallery')">
                <ion-icon :icon="imagesOutline" />
                <span class="mode-tile-name">{{ $t('scanIngredients.scan.gallery') }}</span>
                <span class="mode-tile-hint">{{ $t('scanIngredients.scan.galleryHint') }}</span>
              </button>
              <!-- A guest only gets the main scanner (camera / gallery). -->
              <button v-if="!isGuest" type="button" class="mode-tile" @click="pickMethod('auto')">
                <ion-icon :icon="scanOutline" />
                <span class="mode-tile-name">{{ $t('scanIngredients.autoScan.label') }}</span>
                <span class="mode-tile-hint">{{ $t('scanIngredients.scan.autoHint') }}</span>
              </button>
              <button v-if="liveVerdictSupported && !isGuest" type="button" class="mode-tile" @click="pickMethod('live')">
                <span v-if="!isDonor" class="mode-tile-pro"><ion-icon :icon="lockClosedOutline" />PRO</span>
                <ion-icon :icon="pulseOutline" />
                <span class="mode-tile-name">{{ $t('scanIngredients.liveVerdict.label') }}</span>
                <span class="mode-tile-hint">{{ $t('scanIngredients.scan.liveHint') }}</span>
              </button>
            </div>

            <label class="remember-row">
              <ion-checkbox
                  label-placement="end"
                  justify="start"
                  :checked="rememberScanChoice"
                  @ionChange="onRememberToggle($event.detail.checked)"
              >
                {{ $t('scanIngredients.scan.rememberChoice') }}
              </ion-checkbox>
              <span class="remember-note">{{ $t('scanIngredients.scan.rememberChoiceNote') }}</span>
            </label>

            <div v-if="liveVerdictSupported && !isGuest" class="mode-help-row">
              <button type="button" class="mode-help-link" @click="liveHelpOpen = true">
                {{ $t('scanIngredients.liveVerdict.help') }}
                <ion-icon :icon="helpCircleOutline" />
              </button>
            </div>
            <LiveVerdictHelpModal v-if="liveVerdictSupported" v-model:open="liveHelpOpen" />

            <!-- "Not signed in: 1 scan a day. Signed in: 5 scans a day. Pro: unlimited." (hidden for Pro) -->
            <ScanLimitsNotice
                v-if="guestScanStatus?.enabled"
                :guest-per-day="guestScanStatus.perDay"
                :free-per-day="DAILY_SCAN_LIMIT"
            />

            <!-- First-scan tour, step 2: points at Take photo while the method picker is on screen -->
            <TourStep
                step="scan-photo"
                :ready="tourPhotoReady"
                selector='[data-tour="scan-photo"]'
                :n="2"
                title="tour.photoTitle"
                body="tour.photoBody"
            />
          </ion-card-content>
        </ion-card>
      </div>

      <!-- 🔬 STEP 2: Results -->
      <transition name="results-in">
      <div v-show="currentStep === STEP_RESULTS" class="step-content">
        <ScanResultsHero
            v-if="croppedPreviewUrl"
            :src="croppedPreviewUrl"
            :ocr-image-width="ocrImageWidth"
            :ocr-image-height="ocrImageHeight"
            :highlights="dangerousHighlights"
            :height="heroHeight"
            @expand="showPhotoViewer = true"
        />

        <div class="form-section results-sheet" :class="{ 'no-hero': !croppedPreviewUrl }">
          <!-- What stays on screen under the photo before scrolling -->
          <div ref="peekRef" class="results-peek" @click="peekTouched = true">
          <!-- First-scan tour, step 3: what the four colours mean, once the verdict has finished animating -->
          <TourStep
              step="verdict-colors"
              :ready="tourColorsReady"
              selector='[data-tour="verdict-band"]'
              :n="3"
              title="tour.verdictTitle"
              :body="['tour.verdictHalal', 'tour.verdictMuslimFriendly', 'tour.verdictSyubhah', 'tour.verdictHaram']"
              last
          />
          <!-- Status & Identity -->
          <VerdictBand
              v-if="displayStatus"
              :status="displayStatus"
              :highlights="displayStatus === autoStatus ? sortedFlagged : []"
              :flush="!croppedPreviewUrl"
          />
          <div class="ion-text-center ion-margin-bottom">
            <h2 style="font-weight: 700; margin-top: 0; font-size: 19px;">
              {{ productName || $t('scanIngredients.scan.results') }}
              <ion-icon
                  v-if="productFoundInDb"
                  :icon="checkmarkCircle"
                  color="success"
                  class="db-found-badge"
                  :title="$t('scanIngredients.scan.alreadyInDb')"
              />
            </h2>
          </div>

          <!-- One-tap "what will you do?" (shown on a random subset of results) -->
          <ScanDecisionPrompt
              :scan-key="decisionPromptKey"
              :status="autoStatus"
              :shown-status="displayStatus"
              :in-database="productFoundInDb"
              :scan-log-id="decisionScanLogId"
              :flagged-ingredients="flaggedForDecision"
              @answered="onDecisionAnswered"
          />

          <ion-button
              v-if="ingredientsTextZh && !overallNote && !errorSummary && !showAiTeaser && !isGuest"
              expand="block"
              color="carrot"
              :disabled="loadingSummary"
              @click="handleSummaryClick"
              class="ai-button ai-button-top"
          >
            <ion-icon v-if="!isDonor && !loadingSummary" slot="start" :icon="lockClosedOutline" />
            <ion-spinner v-if="loadingSummary" name="crescent" slot="start"></ion-spinner>
            <ion-icon v-if="!loadingSummary" :icon="sparklesOutline" style="margin-right: 6px; font-size: 18px; vertical-align: middle;"></ion-icon>
            <span style="vertical-align: middle;">
              {{ loadingSummary ? $t('scanIngredients.aiSummary.thinking') : (isDonor ? $t('scanIngredients.aiSummary.explanation') : $t('scanIngredients.aiSummary.unlock')) }}
            </span>
            <span v-if="!isDonor && !loadingSummary" class="pro-pill">PRO</span>
          </ion-button>
          </div>

          <!-- Why it was flagged and what to do next (Syubhah / Haram of this scan only) -->
          <VerdictNextStep
              v-if="displayStatus && displayStatus === autoStatus"
              :status="displayStatus"
              :highlights="sortedFlagged"
          />

          <!-- A guest's free scan: the way to scan more is to sign in -->
          <GuestSignInCard v-if="isGuest" />

          <!-- AI Summary -->
          <div v-if="isDonor &&(loadingSummary || overallNote || errorSummary)" class="ai-summary-card animate__animated animate__fadeInUp">
            <h3 class="ai-summary-title">🤖 {{ $t('scanIngredients.aiSummary.title') }}</h3>
            
            <!-- Initial Loader -->
            <div v-if="loadingSummary && !overallNote && !errorSummary" class="ai-initial-loader">
              <ion-spinner name="crescent" color="secondary"></ion-spinner>
              <div class="ai-status-msg">{{ $t('scanIngredients.aiSummary.preparing') }}</div>
            </div>

            <div v-if="loadingSummary && !overallNote && tryingModel" class="ai-trying-text">
              <ion-spinner name="dots" color="medium" style="zoom: 0.6; margin-right: 4px;"></ion-spinner>
              <span>{{ $t('scanIngredients.aiSummary.connecting', { model: tryingModel.split('/')[0].toUpperCase() + ' ' + (tryingModel.split('/')[1]?.split('-')[0].replace('it', '').toUpperCase() || '') }) }}</span>
            </div>
            <div class="ai-summary-text" v-html="errorSummary || overallNote"></div>
            <div v-if="activeModel" class="ai-summary-footer">
              {{ $t('scanIngredients.aiSummary.footer', { model: activeModel.split('/')[0].toUpperCase() + ' ' + (activeModel.split('/')[1]?.split('-')[0].replace('it', '').toUpperCase() || '') }) }}
            </div>
          </div>

          <!-- Free users with flagged ingredients see what the AI would explain; the rest keep the plain button. -->
          <ai-explanation-teaser
              v-if="showAiTeaser"
              :ingredient="teaserIngredient"
              @unlock="handleSummaryClick"
          />

          <!-- Matched Product Preview -->
          <div v-if="productFoundInDb && matchedDbProduct">
            <p class="matched-product-eyebrow">{{ $t('scanIngredients.scan.alreadyInDb') }}</p>
            <p class="matched-product-confidence">
              {{ $t('scanIngredients.scan.nameMatch', { percent: nameMatchPercent }) }}
              <template v-if="ingredientsMatchPercent !== null">
                · {{ $t('scanIngredients.scan.ingredientsMatch', { percent: ingredientsMatchPercent }) }}
              </template>
            </p>
            <div
                class="matched-product-card"
                :class="{ clickable: !!matchedDbProduct.barcode }"
                @click="matchedDbProduct.barcode && router.push(`/item/${matchedDbProduct.barcode}`)"
            >
              <img
                  :src="getOptimizedImageUrl(matchedDbProduct.photo_front_url, 120, 120, 'cover')"
                  @error="onProductImageError"
                  class="matched-product-thumb"
                  alt=""
              />
              <div class="matched-product-info">
                <p class="matched-product-name">{{ matchedDbProduct.name }}</p>
                <p v-if="matchedDbProduct.category" class="matched-product-category">
                  {{ matchedDbProduct.category }}
                </p>
                <div class="matched-product-footer">
                  <ion-chip
                      v-if="matchedDbProduct.status"
                      :class="`chip-${statusChipColor(matchedDbProduct.status)}`"
                      class="matched-status-chip"
                  >
                    {{ $t(`search.status.${matchedDbProduct.status}`, matchedDbProduct.status) }}
                  </ion-chip>
                  <span v-if="matchedDbProduct.created_at" class="matched-product-added">
                    {{ $t('scanIngredients.scan.addedAgo', { time: fromNowToTaipei(matchedDbProduct.created_at) }) }}
                  </span>
                </div>
              </div>
              <ion-icon v-if="matchedDbProduct.barcode" :icon="arrowForwardOutline" class="matched-product-arrow" />
            </div>
          </div>

          <!-- Results Card -->
          <ion-card class="input-card ion-no-margin">
            <ion-card-content class="ion-no-padding">
              <ion-item
                  v-if="productFoundInDb"
                  button
                  :detail="false"
                  lines="full"
                  @click="showIngredientDetails = !showIngredientDetails"
              >
                <ion-label>{{ $t('scanIngredients.scan.ingredientDetails') }}</ion-label>
                <ion-icon
                    slot="end"
                    :icon="chevronDownOutline"
                    class="collapse-chevron"
                    :class="{ 'is-expanded': showIngredientDetails }"
                />
              </ion-item>

              <div v-show="showIngredientDetails">
                <ion-item v-if="detectedLanguage !== 'english' && ingredientsTextZh" lines="full">
                  <ion-textarea
                      v-model="ingredientsTextZh"
                      :label="$t('scanIngredients.scan.ingredientsZh')"
                      label-placement="stacked"
                      :auto-grow="true"
                      readonly
                  />
                </ion-item>

                <ion-item lines="none">
                  <ion-textarea
                      v-model="ingredientsText"
                      :label="$t('scanIngredients.scan.ingredientsEn')"
                      label-placement="stacked"
                      :auto-grow="true"
                      readonly
                      @ionBlur="() => recheckHighlightsSmart()"
                  />
                </ion-item>

                <!-- Highlights -->
                <div v-if="ingredientHighlights.length" class="highlights-preview ion-padding">
                  <div class="highlights-title">{{ $t('scanIngredients.scan.highlights') || $t('ui.scanIngredients.detectedIngredients') }}</div>
                  <div class="chip-group">
                    <ion-chip
                        v-for="(h, idx) in visibleFlagged"
                        :key="idx"
                        class="compact-chip"
                        :class="['chip-' + extractIonColor(h.color)]"
                    >
                      {{ formatHighlight(h) }}
                    </ion-chip>
                    <ion-chip
                        v-if="hiddenFlaggedCount > 0"
                        class="compact-chip chip-medium"
                        role="button"
                        tabindex="0"
                        :aria-expanded="showAllFlagged"
                        :aria-label="showAllFlagged ? $t('scanIngredients.scan.showLess') : $t('scanIngredients.scan.showMore', { count: hiddenFlaggedCount })"
                        @click="showAllFlagged = !showAllFlagged"
                        @keydown.enter="showAllFlagged = !showAllFlagged"
                    >
                      {{ showAllFlagged ? $t('scanIngredients.scan.showLess') : `+${hiddenFlaggedCount}` }}
                    </ion-chip>
                  </div>

                  <!-- Muslim Friendly Toggle -->
                  <div v-if="hasFriendlyHighlights" class="ion-margin-top">
                    <ion-button fill="clear" size="small" @click="showMuslimFriendly = !showMuslimFriendly" style="font-size: 11px; --padding-start: 0;">
                      {{ showMuslimFriendly ? $t('scanIngredients.muslimFriendly.hide') : $t('scanIngredients.muslimFriendly.show') }}
                    </ion-button>
                    <div v-if="showMuslimFriendly" style="display: flex; flex-wrap: wrap; gap: 4px;">
                       <ion-chip
                          v-for="(h, idx) in friendlyHighlights"
                          :key="idx"
                          class="compact-chip chip-primary"
                       >
                         {{ formatHighlight(h) }}
                       </ion-chip>
                    </div>
                  </div>
                </div>
              </div>
            </ion-card-content>
          </ion-card>

          <!-- Step 2 Actions -->
          <div class="actions-group ion-margin-top">
            <ion-button fill="outline" color="carrot" style="flex: 1; height: 48px;" @click="onShareClick">
              <ion-icon slot="start" :icon="shareSocialOutline" />
              {{ $t('scanIngredients.scan.share') }}
            </ion-button>
            <ion-button fill="solid" color="carrot" style="flex: 1; height: 48px;" @click="clearAll">
              <ion-icon slot="start" :icon="refreshOutline" />
              {{ $t('scanIngredients.scan.clear') || $t('ui.scanIngredients.scanAgain') }}
            </ion-button>
          </div>

          <ion-button
            v-if="!isGuest"
            expand="block"
            fill="clear"
            color="primary"
            class="ion-margin-top"
            @click="goToAddProduct"
            style="font-weight: 600;"
          >
            <ion-icon slot="start" :icon="addCircleOutline" />
            {{ $t('scanIngredients.scan.contribute') }}
          </ion-button>
        </div>
      </div>
      </transition>

      <ScanPhotoViewer
          :is-open="showPhotoViewer"
          :src="croppedPreviewUrl"
          :ocr-image-width="ocrImageWidth"
          :ocr-image-height="ocrImageHeight"
          :highlights="dangerousHighlights"
          :ad-height="isNative && !isAdFree && !adSlotCollapsed ? '93px' : '0px'"
          @close="showPhotoViewer = false"
      />

      <!-- 🎨 Premium Cropper Modal -->
      <ion-modal :is-open="showCropper" :leave-animation="fadeOutLeave" @didDismiss="closeCropper">
        <ion-header class="ion-no-border immersive-header crop-header">
          <app-header
              :title="$t('scanIngredients.scan.cropTitle')"
              show-back
              :useRouterBack="false"
              transparent
              contrast
              @back="closeCropper"
          />
        </ion-header>

        <ion-content :scroll-y="false" fullscreen class="modal-no-scroll">
          <cropper
              :key="cropperSrc"
              ref="cropperRef"
              class="cropper"
              :src="cropperSrc"
              :transitions="true"
              :stencil-props="{
                aspectRatio: stencilProps.aspectRatio,
                resizable: true,
                movable: true
              }"
              @ready="onCropperReady"
          />
          
          <!-- Full-screen loading overlay inside the cropper modal -->
          <ScanOverlay
            v-if="ocrLoading"
            ref="scanCardRef"
            :image-url="croppedPreviewUrl"
            :progress="progress"
            :words="ocrWords"
            :image-width="ocrImageWidth"
            :image-height="ocrImageHeight"
            :ingredients-text="ingredientsText"
            :known-count="allHighlights.length"
            :reflection="loadingReflection"
          />
        </ion-content>

        <!-- Hidden while the scan runs: nothing to adjust, and the progress screen gets the full height -->
        <ion-footer v-if="!ocrLoading">
          <!-- 🛠️ Ratio Toolbar -->
          <div class="ratio-toolbar ion-padding-horizontal">
            <ion-button 
                v-for="r in [
                    { label: 'Free', value: null, icon: expandOutline },
                    { label: '1:1', value: 1, icon: squareOutline },
                    { label: '3:4', value: 3/4, icon: phonePortraitOutline },
                    { label: '2:1', value: 2, icon: tabletLandscapeOutline },
                ]"
                :key="r.label"
                size="small"
                :fill="stencilProps.aspectRatio === r.value ? 'solid' : 'clear'"
                color="dark"
                @click="changeRatio(r.value)"
                class="ratio-btn"
            >
              <ion-icon slot="start" :icon="r.icon" style="font-size: 14px;" />
              {{ r.label }}
            </ion-button>
          </div>

          <ion-toolbar class="ion-padding">
            <ion-button 
              expand="block" 
              color="carrot" 
              :disabled="ocrLoading" 
              @click="handleConfirmCrop" 
              style="font-weight: 700; height: 48px;"
            >
               {{ $t('scanIngredients.scan.done') }}
            </ion-button>
          </ion-toolbar>
        </ion-footer>
      </ion-modal>

      <!-- Toasts -->
      <ion-toast
          :is-open="showErr"
          :message="errorMsg"
          :duration="2200"
          color="danger"
          style="transform: translateY(-6%)"
          position="bottom"
          @did-dismiss="clearError()"
      />
      <ion-toast
          :is-open="showCopied"
          :message="$t('common.copied')"
          :duration="1200"
          position="bottom"
          @did-dismiss="showCopied=false"
      />
      <scan-limit-sheet
          v-model:open="showLimitSheet"
          :can-earn="canEarnToday"
          @earn="router.push('/add')"
      />
      
      <!-- Hidden input for Web Gallery selection to avoid garbage collection drop off -->
      <input 
        type="file" 
        accept="image/*" 
        ref="hiddenWebFileInput" 
        @change="onWebFileSelected" 
        style="display: none;" 
      />
      
      <!-- Hidden input for Web Camera capture -->
      <input 
        type="file" 
        accept="image/*" 
        capture="environment"
        ref="hiddenWebCameraInput" 
        @change="onWebCameraSelected" 
        style="display: none;" 
      />

      <!-- Contribution Prompt Modal -->
      <ion-modal :is-open="showContributionPrompt" class="contribution-modal" @didDismiss="showContributionPrompt = false">
        <div class="modal-wrapper ion-padding">
          <div class="modal-header ion-text-center">
             <div class="icon-circle">
               <ion-icon :icon="sparklesOutline" color="carrot" />
             </div>
             <h2 class="modal-title">{{ $t('scanIngredients.scan.contributionPrompt.title') }}</h2>
          </div>

          <div class="modal-body">
            <i18n-t keypath="scanIngredients.scan.contributionPrompt.message" tag="p" class="main-message">
              <template #name>
                <strong style="color: var(--ion-color-dark);">{{ truncatedProductName }}</strong>
              </template>
              <template #status>
                <span :class="'status-text-' + statusChipColor(autoStatus)">
                  {{ $t(`search.status.${autoStatus}`, autoStatus) }}
                </span>
              </template>
            </i18n-t>

            <p class="sub-message">
              {{ $t(contributionMotivationKey) }}
            </p>
          </div>

          <div class="modal-footer">
            <ion-button expand="block" color="carrot" class="action-btn" @click="() => { showContributionPrompt = false; goToAddProduct(); }">
              <ion-icon slot="start" :icon="addOutline" />
              {{ $t('scanIngredients.scan.contributionPrompt.action') }}
            </ion-button>
            <ion-button expand="block" fill="clear" color="medium" @click="showContributionPrompt = false">
              {{ $t('scanIngredients.scan.contributionPrompt.skip') }}
            </ion-button>
          </div>

        </div>
      </ion-modal>

      <ion-loading
        :is-open="isMovingToResults"
        :message="$t('scanIngredients.scan.preparingResults')"
        duration="3500"
      />
    </ion-content>
  </ion-page>
</template>

<script setup lang="ts">
import AdRemoveLine from '@/components/ads/AdRemoveLine.vue'
import {
  IonPage, IonContent, IonButton, IonIcon, IonCard, IonCardContent, IonItem,
  IonTextarea, IonModal, IonHeader, IonToolbar, IonTitle, IonToast,
  IonProgressBar, IonChip, IonLabel, onIonViewWillEnter, IonList, IonSpinner,
  IonFooter, IonLoading, IonCheckbox
} from '@ionic/vue'
import {
  cameraOutline,
  imagesOutline,
  pulseOutline,
  helpCircleOutline, 
  lockClosedOutline,
  refreshOutline,
  scanOutline,
  shareSocialOutline,
  barcodeOutline,
  sparklesOutline,
  addOutline,
  checkmarkCircle,
  closeCircle,
  arrowForwardOutline,
  arrowBackOutline,
  checkmarkCircleOutline,
  expandOutline,
  squareOutline,
  phonePortraitOutline,
  tabletLandscapeOutline,
  stopCircle,
  addCircleOutline,
  timeOutline,
  chevronDownOutline,
  alertCircleOutline,
  closeOutline
} from 'ionicons/icons'
import AppHeader from '@/components/AppHeader.vue'
import IngredientHighlightImage from '@/components/scan/IngredientHighlightImage.vue'
import ScanDecisionPrompt from '@/components/ScanDecisionPrompt.vue'
import LiveVerdictHelpModal from '@/components/scan/LiveVerdictHelpModal.vue'
import ScanLimitSheet from '@/components/scan/ScanLimitSheet.vue'
import { celebrateFirstScan } from '@/composables/useFirstScanCelebration'
import ScanOverlay from '@/components/scan/ScanOverlay.vue'
import VerdictBand from '@/components/scan/VerdictBand.vue'
import VerdictNextStep from '@/components/scan/VerdictNextStep.vue'
import { playVerdictTransition } from '@/utils/verdictTransition'
import { fadeOutLeave } from '@/utils/fadeOutLeave'
import ScanResultsHero from '@/components/scan/ScanResultsHero.vue'
import ScanPhotoViewer from '@/components/scan/ScanPhotoViewer.vue'
import { useImmersiveResults } from '@/composables/useImmersiveResults'
import AiExplanationTeaser from '@/components/scan/AiExplanationTeaser.vue'
import GuestSignInCard from '@/components/scan/GuestSignInCard.vue'
import ScanLimitsNotice from '@/components/scan/ScanLimitsNotice.vue'
import { currentUser, guestUser } from '@/composables/userProfile'
import { guestScanUsedUp, shouldFetchGuestScanStatus } from '@/utils/guestAwareness'
import { getGuestScanStatus, isGuestUser, type GuestScanStatus } from '@/services/GuestScanService'
import {
  GUEST_LIMIT_LOGIN,
  guestRefusalLogReason,
  isGuestScanRefusedError,
  type GuestScanRefusal,
} from '@/utils/guestScanRefusal'
import { canEarnMoreScans } from '@/services/ScanLimitService'
import { buildScanDecisionNotice, type ScanDecisionChoice } from '@/utils/scanDecisionNotice'
import { flaggedIngredientNames, type ScanLogId } from '@/utils/scanDecisionLog'
import {ref, onMounted, onUnmounted, computed, nextTick} from 'vue'
import { Swiper, SwiperSlide } from 'swiper/vue'
import { Autoplay, Pagination } from 'swiper/modules'
import 'swiper/css'
import 'swiper/css/pagination'

import { Cropper } from 'vue-advanced-cropper'
import 'vue-advanced-cropper/dist/style.css'

import {Camera, CameraDirection, CameraResultType, CameraSource} from '@capacitor/camera'
import type { PluginListenerHandle } from '@capacitor/core'

import useDisclaimer from "@/composables/useDisclaimer";
import useShareCard from "@/composables/useShareCard";
import useError from '@/composables/useError'
import useHighlightCache from '@/composables/useHighlightCache'
import { extractIonColor, colorMeaning } from '@/utils/ingredientHelpers'
import type { IngredientHighlight, BlacklistPattern } from "@/types/Ingredient";
import useAISummary from '@/composables/useAISummary'
import { isDonor, isAdFree } from '@/composables/useSubscriptionStatus'
import { failedAdSpaceId, useAdSlotCollapsed, adSpaceStyle } from '@/composables/useAdFallback'
import { useCropperOcr } from "@/composables/useCropperOcr"
import { Device } from '@capacitor/device'
import { supabase } from '@/plugins/supabaseClient'
import { watch } from 'vue'
import dayjs from 'dayjs'
import utc from 'dayjs/plugin/utc'
import timezone from 'dayjs/plugin/timezone'
import relativeTime from 'dayjs/plugin/relativeTime'

dayjs.extend(utc)
dayjs.extend(timezone)
dayjs.extend(relativeTime)

import { showLevelPlayRewardedAd } from '@/lib/levelplay'
import { Capacitor } from '@capacitor/core'
import { isLiveVerdictSupported } from '@/utils/liveScanPlatform'
import HouseAdCard from '@/components/ads/HouseAdCard.vue'
import { ActivityLogService } from "@/services/ActivityLogService";
import { presentProPaywall } from '@/utils/proPaywall'
import { isNetworkError } from '@/utils/offlineFeedback'

import { useRouter } from 'vue-router'
import { scheduleBannerUpdate } from '@/plugins/admob'
import { destroyLevelPlayBanner } from '@/lib/levelplay'
import { onIonViewDidEnter, onIonViewDidLeave } from '@ionic/vue'
import TourStep from '@/components/tour/TourStep.vue'
import { advanceTour } from '@/utils/tourState'
import { useAutoScanStore } from '@/composables/useAutoScanStore'
import { useNotifier } from "@/composables/useNotifier"
import { useI18n } from 'vue-i18n'
import { extractCoreProductName, wordJaccard } from '@/utils/productNameMatch'
import { takeScanAction } from '@/composables/useScanModeRequest'
import {
  defaultScanMethod,
  rememberScanChoice,
  setDefaultScanMethod,
  rememberScanMethodIfEnabled,
  type RememberedScanMethod
} from '@/composables/useDefaultScanMethod'
import { syncScanWidget } from '@/composables/useWidgetSync'
import { getOptimizedImageUrl, onProductImageError } from '@/utils/imageHelpers'

const { t } = useI18n()

/** ---------- Constants ---------- */
const DAILY_SCAN_LIMIT = 5

/** ---------- Wizard Steps ---------- */
const STEP_CAPTURE = 0
const STEP_RESULTS = 1
// Bumped once per new scan result; ScanDecisionPrompt re-rolls on each change.
const decisionPromptKey = ref(0)
// ingredient_scan_logs.id of the scan on screen (null when its log insert failed or was skipped);
// passed to ScanDecisionPrompt so its activity events can point back at the scan.
const decisionScanLogId = ref<ScanLogId>(null)

// Tell the team (Discord only, no user identity) what was scanned and what the user decided.
// The type contains "product" on purpose: notify-event routes those to the contributions channel.
const onDecisionAnswered = (choice: ScanDecisionChoice) => {
  const { title, message } = buildScanDecisionNotice({
    productName: productName.value,
    status: displayStatus.value || autoStatus.value,
    choice,
    flagged: dangerousHighlights.value.map((h: IngredientHighlight) => h.keyword),
    ingredientsZh: ingredientsTextZh.value,
    ingredients: ingredientsText.value,
    inDatabase: productFoundInDb.value,
    matchedName: matchedDbProduct.value?.name,
  })
  // Attach the database product's photo (public URL) like real contributions do. A product that is
  // not in the database has no public photo: the scan crop only exists on this device.
  const photo = productFoundInDb.value ? matchedDbProduct.value?.photo_front_url : null
  const image = photo && /^https?:\/\//.test(photo) ? photo : undefined
  if (isGuest.value) return // notify-event refuses anonymous callers
  void notifyEvent('product_scan_decision', title, message, image, {}, ['discord']).catch(console.error)
}
const currentStep = ref(STEP_CAPTURE)

// Results step is immersive: a blurred backdrop runs behind a transparent header and
// the details sit in a rounded sheet below the photo.
const immersiveResults = computed(() => currentStep.value === STEP_RESULTS)
const {
  headerRef, contentRef, peekRef, isScrolled, handleScroll, headerHeight, heroHeight, peekTouched
} = useImmersiveResults(immersiveResults)
const showPhotoViewer = ref(false)
watch(decisionPromptKey, () => {
  peekTouched.value = false
  showPhotoViewer.value = false
  showAllFlagged.value = false
})

/** Runs a scan method (also used to auto-launch the remembered one). */
function startMethod(method: RememberedScanMethod) {
  // A guest only gets the main scanner (the router sends them back from Auto Capture / Live Scan).
  if (isGuest.value && (method === 'auto' || method === 'live')) return scanFromCamera()
  if (method === 'camera') scanFromCamera()
  else if (method === 'gallery') scanFromGallery()
  else if (method === 'auto') void router.push('/scan/auto')
  else if (liveVerdictSupported) void router.push('/scan/live')
  else scanFromCamera() // remembered Live Scan on a device that cannot run it
}

function pickMethod(method: RememberedScanMethod) {
  rememberScanMethodIfEnabled(method)
  lastPickedMethod = method
  startMethod(method)
}

// The method used in this visit, so ticking "Remember my choice" afterwards still saves it.
let lastPickedMethod: RememberedScanMethod | null = null

function onRememberToggle(checked: boolean) {
  // ionChange also fires when the :checked binding updates; ignore no-ops.
  if (checked === rememberScanChoice.value) return
  // Nothing picked yet: start from the main button (Camera); the next tap will overwrite it.
  setDefaultScanMethod(checked ? (lastPickedMethod ?? 'camera') : 'ask')
}

/**
 * Opening Scan Ingredients fresh (not coming back from a sub-screen or via Back) with a remembered
 * method goes straight to it.
 */
function shouldAutoLaunch(): boolean {
  if (defaultScanMethod.value === 'ask') return false
  if (currentStep.value !== STEP_CAPTURE) return false
  const state = window.history.state as { back?: string | null; forward?: string | null } | null
  if (state?.forward) return false // arrived by going Back
  if ((state?.back ?? '').startsWith('/scan')) return false // bounced from another scan screen
  return true
}

// First-scan tour, step 2: shown only while the method picker is what the person is looking at
// (not when a remembered method sends them straight to the camera).
const tourViewActive = ref(false)
const tourPickerShown = ref(false)
const tourPhotoReady = computed(() =>
  tourViewActive.value && tourPickerShown.value && currentStep.value === STEP_CAPTURE)

onIonViewDidLeave(() => {
  tourViewActive.value = false
  tourPickerShown.value = false
})

const tourColorsReady = ref(false)
let tourColorsTimer: ReturnType<typeof setTimeout> | null = null


onIonViewDidEnter(() => {
  tourViewActive.value = true
  tourPickerShown.value = false
  // Arrived from the mode switcher on Auto Scan / Live Verdict: start what was asked for.
  const requested = takeScanAction()
  if (requested) {
    currentStep.value = STEP_CAPTURE
    if (requested === 'camera') scanFromCamera()
    else scanFromGallery()
  } else if (shouldAutoLaunch() && defaultScanMethod.value !== 'ask') {
    startMethod(defaultScanMethod.value)
  } else {
    tourPickerShown.value = true
  }

  if (currentStep.value === STEP_RESULTS) {
    scheduleBannerUpdate()
  } else {
    destroyLevelPlayBanner().catch(() => {})
  }
})

// Update banner when step changes
watch([currentStep, isAdFree], ([newStep, donorStatus]) => {
  if (newStep === STEP_RESULTS && !donorStatus) {
    // Small delay to ensure DOM is updated with the ad slot
    setTimeout(() => {
      scheduleBannerUpdate()
    }, 100)
  } else {
    destroyLevelPlayBanner().catch(() => {})
  }
})

const scrollToTop = () => {
  nextTick(() => {
    contentRef.value?.$el.scrollToTop(300);
  });
}

const nextStep = () => {
  if (currentStep.value < STEP_RESULTS) {
    currentStep.value++
    scrollToTop()
  }
}

const prevStep = () => {
  if (currentStep.value > STEP_CAPTURE) {
    currentStep.value--
    scrollToTop()
  }
}

/** ---------- State ---------- */
const showCopied = ref(false)
const { errorMsg, showErr, setError, clearError } = useError()
const { notifyEvent } = useNotifier()
const showTutorial = ref(true)
const showMuslimFriendly = ref(false)
const showLimitSheet = ref(false);
const bonusScans = ref(0)
const isNative = ref(Capacitor.isNativePlatform())
const liveVerdictSupported = isLiveVerdictSupported()
const liveHelpOpen = ref(false)

// Flip to true to bring back the "Watch Ad +1 Scan" button. Off for now: the
// rewarded-ad flow isn't ready, so bonus scans come from contributions only.
const REWARDED_SCANS_ENABLED = false

// Whether adding a product or location would still earn a scan today (capped per day).
const canEarnToday = computed(() => canEarnMoreScans({ bonus: bonusScans.value }))
const adSlotCollapsed = useAdSlotCollapsed('ad-space-scan-results', isAdFree)
const dailyAdUses = ref(0);
const loadingAd = ref(false);

const originalFile = ref<File | null>(null)
const croppedFile = ref<File | null>(null)

const originalPreviewUrl = ref<string | null>(null) // original file preview
const hiddenWebFileInput = ref<HTMLInputElement | null>(null)
const hiddenWebCameraInput = ref<HTMLInputElement | null>(null)

function onWebCameraSelected(e: Event) {
  ActivityLogService.log("scan_ingredients_start", {source: "camera"});
  if (!canScan.value) {
    ActivityLogService.log("scan_ingredients_limit_reached", {source: "camera"});
    showLimitSheet.value = true;
    return;
  }
  currentSource.value = 'camera'

  const target = e.target as HTMLInputElement
  if (target.files && target.files[0]) {
    const file = target.files[0]
    originalFile.value = file
    if (originalPreviewUrl.value) URL.revokeObjectURL(originalPreviewUrl.value)
    originalPreviewUrl.value = URL.createObjectURL(file)
    showTutorial.value = false
    openCropper(file)
  }
  target.value = '' // Reset
}

function onWebFileSelected(e: Event) {
  ActivityLogService.log("scan_ingredients_start", {source: "gallery"});
  if (!canScan.value) {
    ActivityLogService.log("scan_ingredients_limit_reached", {source: "gallery"});
    showLimitSheet.value = true;
    return;
  }
  currentSource.value = 'gallery'

  const target = e.target as HTMLInputElement
  if (target.files && target.files[0]) {
    const file = target.files[0]
    originalFile.value = file
    if (originalPreviewUrl.value) URL.revokeObjectURL(originalPreviewUrl.value)
    originalPreviewUrl.value = URL.createObjectURL(file)
    showTutorial.value = false
    openCropper(file)
  }
  target.value = '' // Reset so the same file can be picked again
}
const currentSource = ref<'camera' | 'gallery' | null>(null)
const ocrStartTime = ref<number | null>(null)
// @ts-expect-error – injected global
const appVersion = __APP_VERSION__;
const todayScanCount = ref(0)

// Keep the home screen widget's "scans left today" line in sync.
watch([todayScanCount, bonusScans, isDonor], ([count, bonus, donor]) => {
  if (isGuest.value) return // the widget is for members (a guest has no daily count)
  syncScanWidget({
    loggedIn: true,
    unlimited: donor,
    remaining: DAILY_SCAN_LIMIT + bonus - count,
  }).catch(() => {})
})

const loadingReflection = ref<any>(null)
const scanMode = ref<'manual' | 'auto'>('manual')

const router = useRouter()
const { autoScanResult, clearResult } = useAutoScanStore()

/** ---------- Guest (anonymous, one free scan, no account) ---------- */
// guestUser is set on sign-in/boot; the session check covers a guest session created just now.
const sessionIsGuest = ref(false)
const isGuest = computed(() => !!guestUser.value || sessionIsGuest.value)
// guest_scan_status(): null until it answers. The limits notice is shown only while guest scans are on.
const guestScanStatus = ref<GuestScanStatus | null>(null)

async function refreshGuestState() {
  try {
    const { data } = await supabase.auth.getSession()
    sessionIsGuest.value = isGuestUser(data.session?.user)
  } catch {
    sessionIsGuest.value = false
  }
}

/** The server refused a guest's scan: never leave a spinner, and only send them to sign in when
 *  they are out of scans (a 503 means "try again", so they stay here). */
function handleGuestRefusal(refusal: GuestScanRefusal, source: string) {
  isMovingToResults.value = false
  closeScanOverlay(true)
  ActivityLogService.log('guest_scan_blocked', { reason: guestRefusalLogReason(refusal), source })
  if (refusal.kind === 'limit') {
    clearAll()
    void router.push(GUEST_LIMIT_LOGIN)
  } else {
    showScanFailure('error')
  }
}

/** Sends a guest with no scan left to sign in before the camera opens. */
function stopIfGuestScanUsed(): boolean {
  if (!guestScanUsedUp(isGuest.value, guestScanStatus.value)) return false
  ActivityLogService.log('guest_scan_blocked', { reason: 'used', source: 'before_photo' })
  void router.push(GUEST_LIMIT_LOGIN)
  return true
}

const isMovingToResults = ref(false)

// A scan that produced nothing readable. Kept on screen (with tips and a retry button) instead of a
// 2-second toast that vanished and left people staring at a blank step (survey feedback, Nov 2026).
type ScanFailure = 'empty' | 'error' | 'offline'
const scanFailure = ref<ScanFailure | null>(null)

function showScanFailure(kind: ScanFailure) {
  isMovingToResults.value = false
  clearError()
  scanFailure.value = kind
  currentStep.value = STEP_CAPTURE
  scrollToTop()
}

function retryAfterFailure() {
  scanFailure.value = null
  clearAll()
}

function tryBarcodeInstead() {
  ActivityLogService.log('onboarding_first_scan_tip', { step: 'failure_try_barcode', reason: scanFailure.value })
  scanFailure.value = null
  router.push('/scan/barcode')
}

const truncatedProductName = computed(() => {
  if (!productName.value) return ''
  const max = 60
  return productName.value.length > max 
    ? productName.value.substring(0, max) + '...' 
    : productName.value
})

const showContributionPrompt = ref(false)
const checkingExistence = ref(false)
// null = not checked yet, true = found in our database, false = not found
const productFoundInDb = ref<boolean | null>(null)
// The matched product's own listing data, so the user can visually confirm it's
// really the same item (the lookup is a fuzzy full-text match) via a preview card.
interface MatchedDbProduct {
  name: string
  barcode: string
  photo_front_url?: string | null
  status?: string | null
  created_at?: string | null
  category?: string | null
  // Jaccard word-overlap (0-1) between the OCR'd name/ingredients and this listing's
  // own name/ingredients — a rough proxy for how confident the match is, shown to
  // the user so they can sanity-check it themselves instead of trusting it blindly.
  nameConfidence: number
  ingredientsConfidence: number | null
}
const matchedDbProduct = ref<MatchedDbProduct | null>(null)
// Collapse the raw OCR ingredient breakdown by default once we know the product is
// already listed — it's redundant with the verified listing, so keep it out of the
// way but let the user expand it if they want to double-check.
const showIngredientDetails = ref(true)

function toPercent(ratio: number | null | undefined): number {
  return Math.round(Math.min(1, Math.max(0, ratio ?? 0)) * 100)
}

const nameMatchPercent = computed(() => toPercent(matchedDbProduct.value?.nameConfidence))
const ingredientsMatchPercent = computed(() =>
  matchedDbProduct.value?.ingredientsConfidence == null ? null : toPercent(matchedDbProduct.value.ingredientsConfidence)
)

// Show the fuller Quran/Hadith reminder only some of the time — the short line the rest,
// so the prompt doesn't feel repetitive on every scan.
const contributionMotivationKey = ref('scanIngredients.scan.contributionPrompt.motivation')

async function checkProductExistence(name: string) {
  if (!name || name === 'Unknown' || name === 'Scan Results') return false
  checkingExistence.value = true
  try {
    const coreName = extractCoreProductName(name) || name

    // Reuse the same ranked full-text search the Search tab uses (search_products RPC)
    // instead of a raw ilike scan — it's relevance-ranked, so the right product surfaces
    // first even when many rows share a common word like "coffee".
    const { data, error } = await supabase.rpc('search_products', {
      p_query: coreName,
      p_limit: 5,
      p_offset: 0,
      p_sort: 'relevance',
    })

    if (error) throw error

    type SearchProductRow = {
      name: string
      barcode: string
      photo_front_url?: string | null
      status?: string | null
      created_at?: string | null
      product_categories?: { name?: string | null } | null
    }

    const best = ((data ?? []) as SearchProductRow[])
      .map(product => ({ product, ratio: wordJaccard(coreName, product.name) }))
      .filter(entry => entry.ratio >= 0.6)
      .sort((a, b) => b.ratio - a.ratio)[0]

    if (!best) {
      matchedDbProduct.value = null
      return false
    }

    // Name match alone can't tell "Strawberry Milk" from a differently-branded product
    // that just happens to share both words — cross-check against the DB's own stored
    // ingredient list (same OCR'd/translated text format we already show the user) as
    // a second, independent signal.
    const { data: ingredientsRow } = await supabase
      .from('products')
      .select('ingredients')
      .eq('barcode', best.product.barcode)
      .maybeSingle()

    const dbIngredients = ingredientsRow?.ingredients as string | undefined
    const ingredientsRatio = dbIngredients && ingredientsText.value
      ? wordJaccard(ingredientsText.value, dbIngredients)
      : null

    matchedDbProduct.value = {
      name: best.product.name,
      barcode: best.product.barcode,
      photo_front_url: best.product.photo_front_url,
      status: best.product.status,
      created_at: best.product.created_at,
      category: best.product.product_categories?.name,
      nameConfidence: best.ratio,
      ingredientsConfidence: ingredientsRatio,
    }
    return true
  } catch (err) {
    console.error("❌ Failed to check product existence:", err)
    matchedDbProduct.value = null
    return true // Assume exists on error to avoid false positives
  } finally {
    checkingExistence.value = false
  }
}

// Watch for Auto Scan results returned via the store
watch(autoScanResult, (newResult) => {
  if (newResult) {
    handleAutoDetected(newResult)
    clearResult()
  }
})

// Clear results when switching modes so the camera/buttons show up
watch(scanMode, () => {
  clearAll()
})

const statusChipColor = (status: string) => {
   switch(status) {
     case 'Halal': return 'success'
     case 'Muslim-friendly': return 'primary'
     case 'Syubhah': return 'warning'
     case 'Haram': return 'danger'
     default: return 'medium'
   }
}

function fromNowToTaipei(dateString?: string | null) {
  if (!dateString) return ''
  return dayjs.utc(dateString).tz('Asia/Taipei').fromNow()
}

/** ---------- Show the Disclaimer of Usage ---------- */

const {
  showSimpleDisclaimer,
  showDetailedDisclaimer,
  maybeShowDisclaimer,
  showDetails,
  acceptDisclaimer,
  closeDetailedDisclaimer,
  declineDisclaimer,
} = useDisclaimer()

/** ---------- Boot: fetch highlight data ---------- */
let resumeHandle: PluginListenerHandle | null = null

const {
  allHighlights,
  blacklistPatterns,
  fetchHighlightsWithCache,
  incrementUsageCount
} = useHighlightCache()

/** ---------- Cropper OCR pipeline ---------- */
// The scan card paces itself so a fast scan is still seen; the pipeline waits on it
const scanCardRef = ref<{ whenDone: () => Promise<void> } | null>(null)

const {
  reset,
  cropperRef,
  cropperSrc,
  showCropper,
  croppedPreviewUrl,
  ocrLoading,
  openCropper,
  onCropperReady,
  autoProcess,
  confirmCrop,
  closeScanOverlay,
  closeCropper,
  recrop,
  ingredientHighlights,
  ingredientsText,
  ingredientsTextZh,
  autoStatus,
  productName,
  ocrRaw,
  recheckHighlightsSmart,
  detectedLanguage,
  progress,
  progressLabel,
  stencilProps,
  setAspectRatio,
  ocrImageWidth,
  ocrImageHeight,
  ocrWords
} = useCropperOcr({
  allHighlights,
  blacklistPatterns,
  fetchHighlightsWithCache,
  incrementUsageCount,
  setError,
  t,
  waitForAnimation: () => scanCardRef.value?.whenDone() ?? Promise.resolve(),
})

// displayStatus reads autoStatus, which comes from useCropperOcr above: it and the watch on it must stay below that call
// When the scanned product is already listed, the database's own (admin-reviewed)
// status is authoritative — prefer it over the AI's fresh-scan ingredient analysis,
// which can disagree with the verified listing.
const displayStatus = computed(() => {
  return (productFoundInDb.value && matchedDbProduct.value?.status) || autoStatus.value
})

// Step 3 waits until the verdict has finished animating, so the bubble does not talk over it.
// A result that arrives while the tour is still on step 2 (a remembered scan method skipped the
// picker) moves the tour on quietly, so the colours step is not lost.
watch([currentStep, displayStatus], ([step, status]) => {
  if (tourColorsTimer) {
    clearTimeout(tourColorsTimer)
    tourColorsTimer = null
  }
  tourColorsReady.value = false
  if (step === STEP_RESULTS && status) {
    advanceTour('scan-photo')
    tourColorsTimer = setTimeout(() => { tourColorsReady.value = true }, 1500)
  }
})

const dangerousHighlights = computed(() =>
  ingredientHighlights.value.filter((h: IngredientHighlight) => extractIonColor(h.color) !== 'primary')
)
const friendlyHighlights = computed(() => 
  ingredientHighlights.value.filter((h: IngredientHighlight) => extractIonColor(h.color) === 'primary')
)
// Most serious first (Haram, then Syubhah, then the rest), keeping label order within each.
const SEVERITY: Record<string, number> = { danger: 0, warning: 1 }
const sortedFlagged = computed(() =>
  [...dangerousHighlights.value].sort((a, b) =>
    (SEVERITY[extractIonColor(a.color)] ?? 2) - (SEVERITY[extractIonColor(b.color)] ?? 2))
)
const FLAGGED_PREVIEW = 3
const showAllFlagged = ref(false)
const visibleFlagged = computed(() =>
  showAllFlagged.value ? sortedFlagged.value : sortedFlagged.value.slice(0, FLAGGED_PREVIEW))
const hiddenFlaggedCount = computed(() => Math.max(0, sortedFlagged.value.length - FLAGGED_PREVIEW))
// Same flagged set the result screen highlights, as short English names for the decision event.
const flaggedForDecision = computed(() => flaggedIngredientNames(dangerousHighlights.value))
// Name of the main flagged ingredient, used to personalise the free-user AI teaser.
const teaserIngredient = computed(() => {
  const h = sortedFlagged.value[0]
  return h ? (h.keyword || h.keyword_zh || '') : ''
})
const showAiTeaser = computed(() =>
  !isGuest.value && !isDonor.value && !!ingredientsTextZh.value && !overallNote.value && !errorSummary.value && !!teaserIngredient.value
)
const hasFriendlyHighlights = computed(() => 
  ingredientHighlights.value.some((h: IngredientHighlight) => extractIonColor(h.color) === 'primary')
)

/** ---------- Log Scan ------------ */
async function logIngredientScan({
                                   source,
                                   errorMessage = null,
                                   startTime = null
                                 }: {
  source: 'camera' | 'gallery'
  errorMessage?: string | null
  startTime?: number | null
}): Promise<boolean> {
  // Resolves true only when a successful scan row was actually stored. The daily-limit trigger can
  // reject the insert, and callers must not record a "scan success" activity event in that case.
  decisionScanLogId.value = null // a new scan: never keep the previous scan's id
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      console.warn('⏩ No user logged in, skipping log');
      return false;
    }

    const success = !!ingredientsTextZh.value?.trim() || !!ingredientsText.value?.trim();

    const duration = startTime ? Date.now() - startTime : null;
    const info = await Device.getInfo();
    const { model, platform } = info;

    const { data: inserted, error } = await supabase.from('ingredient_scan_logs').insert([
      {
        user_id: user.id,
        product_name: productName.value || 'Unknown Product',
        ingredients_text_zh: ingredientsTextZh.value,
        ingredients_text_en: ingredientsText.value,
        ocr_raw: ocrRaw.value,
        auto_status: autoStatus.value,
        highlight_summary: ingredientHighlights.value,
        source,
        error_message: errorMessage,
        success,
        app_version: appVersion,
        processing_time_ms: duration,
        device_model: model,
        platform
      }
    ]).select('id').maybeSingle();

    if (error) {
      console.error('❌ Log insert failed:', error);
      return false;
    }
    decisionScanLogId.value = inserted?.id ?? null;
    console.log(errorMessage ? '⚠️ Logged failed scan' : '✅ Logged successful scan');
    return success;
  } catch (err) {
    console.error('Error logging scan:', err);
    return false;
  }
}

/** ---------- Daily scan ------------*/
async function loadTodayScanCount() {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    todayScanCount.value = 0;
    return;
  }

  const today = new Date().toISOString().split('T')[0];

  const { data, error } = await supabase
      .from('ingredient_scan_logs')
      .select('id')
      .eq('user_id', user.id)
      .eq('success', true)       // 👈 ONLY count successful scans
      .gte('created_at', today);

  if (error) {
    console.error("Failed to load daily scan count:", error);
    todayScanCount.value = 0;
    return;
  }

  todayScanCount.value = data.length;
}

async function checkDailyScanLimit() {
  // DEV mode or Donors → unlimited scans
  if (import.meta.env.DEV || isDonor.value) return true;

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return true;

  const today = new Date().toISOString().split('T')[0];

  const { data, error } = await supabase
      .from('ingredient_scan_logs')
      .select('id')
      .eq('user_id', user.id)
      .eq('success', true)
      .gte('created_at', today);

  if (error) {
    console.error("Daily scan check error:", error);
    return true;   // fail-open instead of blocking users
  }

  return data.length < (DAILY_SCAN_LIMIT + bonusScans.value);
}
// Gallery


function calculateReadingTime(text: string, minMs = 2500, maxMs = 4000) {
  const words = text.trim().split(/\s+/).length
  const wordsPerSecond = 3.2
  const ms = (words / wordsPerSecond) * 1000
  return Math.min(maxMs, Math.max(minMs, ms))
}

const summaryUsed = ref(false)

/** ---------- AI Summary ---------- */
const {
  overallNote,
  loadingSummary,
  errorSummary,
  activeModel,
  tryingModel,
  generateSummary
} = useAISummary()

async function presentPaywall(source = "ai_summary"): Promise<boolean> {
  return presentProPaywall(source)
}

async function handleSummaryClick() {
  await ActivityLogService.log("ai_summary_click", {
    is_pro: isDonor.value
  })

  // 🚫 If not Pro → show paywall
  if (!isDonor.value) {
    const purchased = await presentPaywall()
    if (!purchased) return
    // 🔁 Yield small delay for subscription reactive update
    await new Promise(r => setTimeout(r, 300))
  }

  // 🟢 Now user is Pro
  if (summaryUsed.value) return

  await ActivityLogService.log("ai_summary_used", {
    auto_status: autoStatus.value,
    ingredient_count: ingredientHighlights.value?.length ?? 0
  })

  await generateSummary(
      ingredientsTextZh.value,
      ingredientHighlights.value,
      autoStatus.value
  )

  summaryUsed.value = true
}

function toProperCase(str: string) {
  return str.replace(/\w\S*/g, (txt) =>
      txt.charAt(0).toUpperCase() + txt.slice(1).toLowerCase()
  )
}

function clearAll() {
  reset()
  productFoundInDb.value = null
  matchedDbProduct.value = null
  showIngredientDetails.value = true
  originalFile.value = null
  croppedFile.value = null
  overallNote.value = ''
  errorSummary.value = null
  activeModel.value = ''
  tryingModel.value = ''
  summaryUsed.value = false
  showTutorial.value = true
  scanFailure.value = null
  currentStep.value = STEP_CAPTURE
  scrollToTop()
}

async function watchAdForExtraScans() {
  if (dailyAdUses.value >= 2) {
    showErr.value = true;
    errorMsg.value = t('scanIngredients.limit.adLimit', { count: 2 });
    return;
  }

  const rewardAdId = Capacitor.getPlatform() === 'ios'
    ? import.meta.env.VITE_LEVELPLAY_IOS_REWARDED_AD_ID
    : import.meta.env.VITE_LEVELPLAY_ANDROID_REWARDED_AD_ID;

  loadingAd.value = true;
  try {
    await showLevelPlayRewardedAd(rewardAdId, async () => {
      bonusScans.value += 1;
      dailyAdUses.value += 1;
      const { data: { user } } = await supabase.auth.getUser();
      if (user && !isGuestUser(user)) {
        await supabase
            .from("user_scan_bonus")
            .upsert({
              user_id: user.id,
              bonus_scans: bonusScans.value,
              daily_ad_uses: dailyAdUses.value,
              last_updated: new Date().toISOString().split("T")[0]
            });
      }
      await loadTodayScanCount();
    });
  } catch (error) {
    console.error("AdMob Error in watchAdForExtraScans:", error);
    setError(t('scanIngredients.errors.adFailed') || t('ui.scanIngredients.couldNotLoadRewardedAdPlease'));
  } finally {
    loadingAd.value = false;
  }
}
/** ---------- Share card ------------*/
const { shareResult } = useShareCard(
    productName,
    ingredientsText,
    autoStatus,
    ingredientHighlights, ingredientsTextZh
)

function onShareClick() {
  ActivityLogService.log('scan_result_share', { product_name: productName.value, status: autoStatus.value })
  shareResult(originalFile)
}

async function fetchRandomReflection() {
  const { data, error } = await supabase
      .from('loading_reflections')
      .select('*')
      .eq('is_active', true)

  if (error || !data?.length) return

  loadingReflection.value =
      data[Math.floor(Math.random() * data.length)]
}

async function handleConfirmCrop() {
  scanFailure.value = null
  if (isGuest.value) ActivityLogService.log('guest_scan_started', { source: currentSource.value || 'camera' })
  try {
    ocrStartTime.value = Date.now()

    await fetchRandomReflection()

    const reflectionStart = Date.now()

    // Keep the scan animation (finished check + reflection) on screen until the
    // results are ready, so it is the only loading indicator in this flow.
    await confirmCrop({ keepOverlay: true })

    // Ask again after a guest's scan, so the next tap on the camera knows it is used up
    // (the server gives it back when the photo had no text).
    if (isGuest.value) void getGuestScanStatus().then((s) => { guestScanStatus.value = s })

    // 🕊 Ensure reflection shown minimum 3 seconds
    const reflectionElapsed = Date.now() - reflectionStart

    const minReflectionTime = calculateReadingTime(
        loadingReflection.value?.text_en || ''
    )

    if (reflectionElapsed < minReflectionTime) {
      showTutorial.value = false

      await new Promise(r =>
          setTimeout(r, minReflectionTime - reflectionElapsed)
      )
    }

    // Only log if ingredients were detected
    if (ingredientsText.value?.trim()) {
      // Logic moved up to handleConfirmCrop level


      const stored = await logIngredientScan({
        source: currentSource.value || 'camera',
        startTime: ocrStartTime.value
      })

      // Only count it as a success if the scan log accepted the row (the daily limit can reject it).
      if (stored) {
        await ActivityLogService.log("scan_ingredients_success", {
          product_name: productName.value || "Unknown",
          auto_status: autoStatus.value,
          ingredient_count: ingredientHighlights.value?.length ?? 0,
        });
        if (!isGuest.value) void celebrateFirstScan(autoStatus.value)
      }




      await loadTodayScanCount()
      isMovingToResults.value = false
      // Results are ready: cover the screen in the verdict colour, bring them in
      // underneath, then clear the scan screen away
      await playVerdictTransition(autoStatus.value)
      decisionPromptKey.value++
      nextStep()
      closeScanOverlay(true)

      // 🔍 Proactively check if product exists in database by name
      productFoundInDb.value = null
      matchedDbProduct.value = null
      if (productName.value) {
        checkProductExistence(productName.value).then(exists => {
          productFoundInDb.value = exists
          showIngredientDetails.value = !exists
          if (!exists && !isGuest.value) {
            console.log("🕵️‍♂️ Product not found in DB, showing contribution prompt")
            // Give the user time to actually read the results (status, product name,
            // ingredient highlights) before interrupting with this prompt — scale the
            // wait with how much there is to read instead of a flat 1s.
            const resultsText = [productName.value, ingredientsText.value, ingredientsTextZh.value]
                .filter(Boolean)
                .join(' ')
            const readDelay = calculateReadingTime(resultsText, 3500, 8000)
            setTimeout(() => {
              if (currentStep.value === STEP_RESULTS) {
                contributionMotivationKey.value = Math.random() < 0.3
                    ? 'scanIngredients.scan.contributionPrompt.motivationQuote'
                    : 'scanIngredients.scan.contributionPrompt.motivation'
                showContributionPrompt.value = true
              }
            }, readDelay)
          }
        })
      }

    } else {
      console.warn('🚫 OCR text found but no ingredient section detected, skipping log')
      closeScanOverlay(true)
      showScanFailure('empty')
      ActivityLogService.log("scan_ingredients_error", {
        error: "no_ingredients_detected",
        source: currentSource.value,
        offline: false
      });
    }

  } catch (err: any) {
    if (isGuestScanRefusedError(err)) {
      handleGuestRefusal(err.refusal, currentSource.value || 'camera')
      return
    }

    closeScanOverlay(true)
    showScanFailure(isNetworkError(err) ? 'offline' : 'error')

    await ActivityLogService.log("scan_ingredients_error", {
      error: err.message || "OCR failed",
      source: currentSource.value,
      offline: isNetworkError(err)
    });

    await logIngredientScan({
      source: currentSource.value || 'camera',
      errorMessage: err.message || 'OCR failed',
      startTime: ocrStartTime.value
    })

    await loadTodayScanCount()
  } finally {
    // Safety net: never leave the overlay stuck open
    closeScanOverlay(true)
  }
}


const canScan = computed(() => {
  if (isDonor.value) return true;
  return todayScanCount.value < (DAILY_SCAN_LIMIT + bonusScans.value);
});

function changeRatio(ratio: number | null) {
  setAspectRatio(ratio)
}

function formatHighlight(h: any) {
  if (h.keyword_zh && h.keyword && h.keyword_zh.trim().toLowerCase() !== h.keyword.trim().toLowerCase()) {
    return `${h.keyword_zh} (${h.keyword})`;
  }
  return h.keyword_zh || h.keyword;
}

function goToAddProduct() {
  const imageUrl = originalFile.value ? URL.createObjectURL(originalFile.value) : null;

  router.push({
    path: '/add',
    query: {
      fromScan: 'true',
      name: productName.value,
      ingredients: ingredientsText.value || ingredientsTextZh.value,
      status: autoStatus.value,
      image: imageUrl,
      analysis: JSON.stringify(ingredientHighlights.value),
      rawOcr: ingredientsTextZh.value
    }
  })
}

/** ---------- UI actions ---------- */
function scanFromCamera() {
  ActivityLogService.log("scan_ingredients_start", {source: "camera"});

  if (stopIfGuestScanUsed()) return

  if (!canScan.value) {
    ActivityLogService.log("scan_ingredients_limit_reached", {source: "camera"});
    showLimitSheet.value = true;
    return;
  }

  currentSource.value = 'camera'
  
  if (Capacitor.isNativePlatform()) {
    Camera.getPhoto({
      quality: 90,
      allowEditing: false,
      resultType: CameraResultType.Uri,
      source: CameraSource.Camera,
      direction: CameraDirection.Rear
    }).then(async (image) => {
      if (image.webPath) {
        if (originalPreviewUrl.value) URL.revokeObjectURL(originalPreviewUrl.value)
        originalPreviewUrl.value = image.webPath
        
        const blob = await fetch(image.webPath).then(r => r.blob())
        const file = new File([blob], `ingredients-${Date.now()}.jpg`, { type: 'image/jpeg' })
        originalFile.value = file
        
        showTutorial.value = false
        openCropper(file)
      }
    }).catch((err) => {
      console.warn('Camera failed:', err)
      if (err.message !== 'User cancelled photos app' && !err.message?.includes('cancelled')) {
        setError(err.message || t('scanIngredients.errors.couldNotAccessCamera'))
      }
    });
  } else {
    // Web: Use hidden input attached to template to prevent Safari garbage collection
    hiddenWebCameraInput.value?.click()
  }
}

function scanFromGallery() {
  ActivityLogService.log("scan_ingredients_start", {source: "gallery"});

  if (stopIfGuestScanUsed()) return

  if (!canScan.value) {
    ActivityLogService.log("scan_ingredients_limit_reached", {source: "gallery"});
    showLimitSheet.value = true;
    return;
  }

  currentSource.value = 'gallery'

  if (Capacitor.isNativePlatform()) {
    Camera.getPhoto({
      quality: 90,
      resultType: CameraResultType.Uri,
      source: CameraSource.Photos
    }).then(async (image) => {
      if (image.webPath) {
        if (originalPreviewUrl.value) URL.revokeObjectURL(originalPreviewUrl.value)
        originalPreviewUrl.value = image.webPath
        const blob = await fetch(image.webPath).then(r => r.blob())
        const file = new File([blob], `gallery-ingredients-${Date.now()}.jpg`, { type: 'image/jpeg' })
        originalFile.value = file
        showTutorial.value = false
        openCropper(file)
      }
    }).catch(err => console.warn('Gallery failed:', err));
  } else {
    // Web: Use hidden input attached to template to prevent Safari garbage collection
    hiddenWebFileInput.value?.click()
  }
}

/** ---------- Auto Scan Handler ---------- */
async function handleAutoDetected(result: any) {
  console.log('⚡ [ScanIngredients] handleAutoDetected received:', { 
    hasBlob: !!result.blob, 
    hasRoi: !!result.roi,
    roi: result.roi 
  })
  
  const { blob, roi } = result
  scanMode.value = 'manual' // Close the full-screen scanner UI
  
  const allowed = await checkDailyScanLimit()
  if (!allowed) {
    ActivityLogService.log("scan_ingredients_limit_reached", {source: "auto_scan"});
    showLimitSheet.value = true
    return
  }

  // Auto Capture may have logged this scan already; if so, reuse its row id for the decision events.
  decisionScanLogId.value = result.loggedAsScan ? (result.scanLogId ?? null) : null

  currentSource.value = 'camera'
  const file = new File([blob], `auto-ingredients-${Date.now()}.jpg`, { type: 'image/jpeg' })
  originalFile.value = file
  
  // Set the preview URL for the main view
  if (originalPreviewUrl.value) URL.revokeObjectURL(originalPreviewUrl.value)
  originalPreviewUrl.value = URL.createObjectURL(file)
  
  showTutorial.value = false
  
  // ⚡ Skip the manual cropper modal and process immediately
  ocrStartTime.value = Date.now()
  await fetchRandomReflection()
  const reflectionStart = Date.now()
  
  await ActivityLogService.log("scan_ingredients_start", {source: "auto_scan"});
  if (isGuest.value) ActivityLogService.log('guest_scan_started', { source: 'auto_scan' })

  try {
      // 🔴 The live scanner already ran the full OCR/translation pipeline while the
      // camera was open (see AutoScanCamera.vue) — reuse that result instead of
      // re-analyzing the same image a second time.
      if (result.autoStatus !== undefined) {
        productName.value = result.productName || ''
        ingredientsText.value = result.textEn || ''
        ingredientsTextZh.value = result.textZh || ''
        ingredientHighlights.value = result.highlights || []
        autoStatus.value = result.autoStatus || ''
        detectedLanguage.value = result.detectedLanguage || 'unknown'
        ocrRaw.value = result.ocrRaw || ''
        ocrImageWidth.value = result.ocrImageWidth || 0
        ocrImageHeight.value = result.ocrImageHeight || 0
        if (croppedPreviewUrl.value) URL.revokeObjectURL(croppedPreviewUrl.value)
        croppedPreviewUrl.value = URL.createObjectURL(file)
      } else {
        await autoProcess(file, roi)
      }
      isMovingToResults.value = true // ⚡ Show transition loader immediately
      
      const reflectionElapsed = Date.now() - reflectionStart
      const minReflectionTime = calculateReadingTime(loadingReflection.value?.text_en || '')
      if (reflectionElapsed < minReflectionTime) {
         showTutorial.value = false
         await new Promise(r => setTimeout(r, minReflectionTime - reflectionElapsed))
      }
      
      if (ingredientsText.value?.trim() || ingredientsTextZh.value?.trim()) {
          // Auto Scan already counted/logged this the moment the live detection
          // succeeded (see AutoScanView.vue's onStableResult) — don't double it here.
          if (!result.loggedAsScan) {
            const stored = await logIngredientScan({
              source: "camera",
              startTime: ocrStartTime.value
            })

            if (stored) {
              await ActivityLogService.log("scan_ingredients_success", {
                product_name: productName.value || "Unknown",
                auto_status: autoStatus.value,
                ingredient_count: ingredientHighlights.value?.length ?? 0,
                source: "auto_scan"
              });
              if (!isGuest.value) void celebrateFirstScan(autoStatus.value)
            }

            await loadTodayScanCount()
          }
          isMovingToResults.value = false
          decisionPromptKey.value++
          nextStep()
      } else {
          // Nothing readable: say so, instead of leaving the camera screen with no feedback at all.
          showScanFailure('empty')
          ActivityLogService.log("scan_ingredients_error", {
            error: "no_ingredients_detected",
            source: "auto_scan",
            offline: false
          });
      }
  } catch (err: any) {
      if (isGuestScanRefusedError(err)) {
        handleGuestRefusal(err.refusal, 'auto_scan')
        return
      }
      showScanFailure(isNetworkError(err) ? 'offline' : 'error')

      await ActivityLogService.log("scan_ingredients_error", {
        error: err.message || t('ui.scanIngredients.autoOcrFailed'),
        source: "auto_scan",
        offline: isNetworkError(err)
      });

      await logIngredientScan({
        source: "camera",
        errorMessage: err.message || t('ui.scanIngredients.autoOcrFailed'),
        startTime: ocrStartTime.value
      })

      await loadTodayScanCount()
  }
}

/** ---------- Lifecycle  ---------- */

async function restoreBonusFromSupabase() {
  const { data: { user } } = await supabase.auth.getUser();
  // A guest has no bonus scans, and user_scan_bonus refuses their insert/update.
  if (!user || isGuestUser(user)) {
    bonusScans.value = 0;
    dailyAdUses.value = 0;
    return;
  }

  const today = new Date().toISOString().split("T")[0];

  const { data, error } = await supabase
      .from("user_scan_bonus")
      .select("*")
      .eq("user_id", user.id)
      .single();

  if (error || !data) {
    // First time user → create row
    bonusScans.value = 0;
    dailyAdUses.value = 0;

    await supabase.from("user_scan_bonus").insert({
      user_id: user.id,
      bonus_scans: 0,
      daily_ad_uses: 0,
      last_updated: today
    });

    return;
  }

  // If the record is from today → use it
  if (data.last_updated === today) {
    bonusScans.value = data.bonus_scans;
    dailyAdUses.value = data.daily_ad_uses;
    return;
  }

  // If it's from yesterday → reset
  bonusScans.value = 0;
  dailyAdUses.value = 0;

  await supabase
      .from("user_scan_bonus")
      .update({
        bonus_scans: 0,
        daily_ad_uses: 0,
        last_updated: today
      })
      .eq("user_id", user.id);
}

onIonViewWillEnter(async () => {
  await refreshGuestState()
  // The guest number in the limits notice comes from the setting that enforces it. Not awaited: the notice
  // simply appears once the answer arrives. Members (Free or Pro) never ask: the notice is for guests/visitors.
  if (shouldFetchGuestScanStatus(currentUser.value)) void getGuestScanStatus().then((s) => { guestScanStatus.value = s })
  if (maybeShowDisclaimer()) return

  await loadTodayScanCount();
  await restoreBonusFromSupabase();

  const data = await fetchHighlightsWithCache()
  if (!data) {
    console.warn('No cache and no internet — highlight system will be empty.')
    return
  }

  allHighlights.value = data.highlights
  blacklistPatterns.value = data.blacklist.map(
      (row: BlacklistPattern) => new RegExp(row.pattern, 'gi')
  )
})

onUnmounted(() => {
  resumeHandle?.remove()
  resumeHandle = null
  if (originalPreviewUrl.value) URL.revokeObjectURL(originalPreviewUrl.value)
  if (croppedPreviewUrl.value) URL.revokeObjectURL(croppedPreviewUrl.value)
})

/** ---------- Utility actions ---------- */


</script>

<style scoped>
/* 🟢 Stepper UI */
.step-container {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 16px;
  background: var(--ion-color-light);
  border-radius: 12px;
  margin-top: 8px;
}

.step-item {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: center;
  gap: 6px;
  flex: 1;
  opacity: 0.4;
  transition: all 0.3s ease;
}

.step-item.active {
  opacity: 1;
}

.step-dot {
  width: 20px;
  height: 20px;
  flex-shrink: 0;
  border-radius: 50%;
  background: var(--ion-color-step-150);
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--ion-color-step-500);
  font-size: 12px;
  box-shadow: 0 1px 4px rgba(0,0,0,0.05);
}

.active .step-dot {
  background: var(--ion-color-carrot);
  color: white;
}

.step-label {
  font-size: 11px;
  font-weight: 600;
  color: var(--ion-color-step-600);
  white-space: nowrap;
}

.active .step-label {
  color: var(--ion-color-carrot);
}

.step-line {
  flex: 0.5;
  height: 2px;
  background: var(--ion-color-step-300);
}

.step-line.active {
  background: var(--ion-color-carrot);
}

/* 🔍 Content Layout */
/* The immersive result photo starts at the very top of the screen */
.results-immersive .step-content {
  padding-top: 0;
}

.step-content {
  padding-top: 8px;
  animation: fadeInStep 0.3s ease;
}

@keyframes fadeInStep {
  from { opacity: 0; }
  to   { opacity: 1; }
}

.hero-desc { color: var(--ion-color-step-600); line-height: 1.5; margin-bottom: 16px; }

.scan-failure-card {
  margin-bottom: 14px;
  padding: 14px 16px;
  border-radius: 16px;
  border: 1px solid rgba(230, 126, 34, 0.35);
  background: rgba(230, 126, 34, 0.08);
}
.scan-failure-head { display: flex; align-items: center; gap: 8px; font-size: 1rem; }
.scan-failure-head ion-icon { font-size: 22px; color: #c96718; }
.scan-failure-body { margin: 6px 0 0; line-height: 1.45; }
.scan-failure-tips-title {
  margin: 12px 0 4px;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: #c96718;
}
.scan-failure-tips { margin: 0; padding-left: 18px; font-size: 0.9rem; line-height: 1.5; }
.scan-failure-retry { margin-top: 12px; --background: #e67e22; --color: #000; font-weight: 700; }
.scan-failure-barcode { margin-top: 8px; --border-color: var(--ion-color-carrot); --color: var(--ion-text-color); font-weight: 600; }

.db-found-badge {
  font-size: 18px;
  vertical-align: middle;
  margin-left: 4px;
  transform: translateY(-2px);
}

.collapse-chevron {
  transition: transform 0.2s ease;
}

.collapse-chevron.is-expanded {
  transform: rotate(180deg);
}

.matched-product-eyebrow {
  font-size: 11px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.4px;
  color: var(--ion-color-success);
  margin: 12px 0 0;
}

.matched-product-confidence {
  font-size: 11px;
  color: var(--ion-color-step-600);
  font-weight: 600;
  margin: 2px 0 4px;
}

.matched-product-card {
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 0 0 20px;
  padding: 10px;
  border-radius: var(--radius-lg, 12px);
  background: var(--ion-color-light, #f4f4f4);
  border: 1px solid rgba(var(--ion-color-success-rgb), 0.25);
  text-align: left;
}

.matched-product-card.clickable {
  cursor: pointer;
}

.matched-product-thumb {
  width: 56px;
  height: 56px;
  border-radius: 8px;
  object-fit: cover;
  flex-shrink: 0;
  background: var(--ion-color-step-100, #e6e6e6);
}

.matched-product-info {
  flex: 1;
  min-width: 0;
}

.matched-product-name {
  font-size: 14px;
  font-weight: 700;
  margin: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.matched-product-category {
  font-size: 12px;
  color: var(--ion-color-step-600);
  margin: 2px 0 0;
}

.matched-product-footer {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 6px;
  flex-wrap: wrap;
}

.matched-status-chip {
  height: 20px;
  font-size: 10px;
  font-weight: 700;
  text-transform: uppercase;
  margin: 0;
}

.matched-product-added {
  font-size: 11px;
  color: var(--ion-color-step-500);
}

.matched-product-arrow {
  font-size: 16px;
  color: var(--ion-color-success);
  flex-shrink: 0;
}

.action-card {
  border-radius: var(--radius-lg);
  box-shadow: var(--card-shadow);
  overflow: hidden;
}

.tutorial-carousel-wrap {
  margin-bottom: 4px;
}

.tutorial-carousel-wrap :deep(.swiper-pagination) {
  position: relative;
  margin-top: 8px;
}

/* 🔬 Results UI */
.status-badge-container {
  display: flex;
  justify-content: center;
  margin-top: 8px;
}

.status-large {
  font-size: 16px;
  font-weight: 800;
  height: 36px;
  padding: 0 20px;
  border-radius: 12px;
  text-transform: uppercase;
  letter-spacing: 1px;
}

.input-card {
  border-radius: 16px;
  overflow: hidden;
  box-shadow: var(--card-shadow);
}

.highlights-title {
  font-size: 14px;
  font-weight: 700;
  color: var(--ion-color-step-600);
  margin-bottom: 12px;
}

.chip-group {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.compact-chip {
  font-weight: 600;
  font-size: 13px;
  height: 28px;
}

/* 🤖 AI Summary Card */
.ai-summary-card {
  margin-top: 20px;
  background: var(--soft-warning-bg);
  border-radius: 16px;
  padding: 16px;
  border: 1px solid var(--soft-warning-border);
}

.ai-summary-title {
  font-size: 16px;
  font-weight: 700;
  color: var(--soft-warning-text);
  margin-bottom: 10px;
  display: flex;
  align-items: center;
  gap: 8px;
}

.ai-initial-loader {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 30px 10px;
  text-align: center;
}

.ai-status-msg {
  margin-top: 15px;
  font-size: 14px;
  color: var(--ion-color-step-600);
  font-weight: 500;
}

.ai-trying-text {
  font-size: 13px;
  color: var(--ion-color-medium);
  margin-bottom: 8px;
  display: flex;
  align-items: center;
  font-style: italic;
  opacity: 0.8;
}

.ai-summary-text {
  font-size: 15px;
  line-height: 1.6;
  color: var(--soft-warning-text);
  opacity: 0.9;
}

.ai-summary-text p {
  margin-bottom: 12px;
}

.ai-summary-text ul {
  padding-left: 20px !important;
  margin: 12px 0 !important;
  list-style-type: disc !important;
}

.ai-summary-text li {
  margin-bottom: 8px !important;
  display: list-item !important;
}

.ai-summary-footer {
  margin-top: 12px;
  font-size: 11px;
  color: var(--soft-warning-text);
  opacity: 0.5;
  text-align: right;
  font-style: italic;
  border-top: 1px solid rgba(var(--ion-color-step-300-rgb), 0.2);
  padding-top: 8px;
}

.actions-group {
  display: flex;
  gap: 12px;
}

.tap-to-enlarge-hint {
  font-size: 12px;
  color: var(--ion-color-step-600);
  margin-top: 6px;
  margin-bottom: 0;
}

/* Results fade up as the scan card slides away, instead of snapping in */
/* Pure crossfade (no movement): the header is identical on both screens, so
   only the content should appear to change. */
.results-in-enter-active {
  transition: opacity 0.45s ease;
}
.results-in-enter-from {
  opacity: 0;
}
@media (prefers-reduced-motion: reduce) {
  .results-in-enter-active { transition: none; }
}

.mode-tiles-label {
  margin: 4px 2px 6px;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--ion-color-medium);
}

.mode-tiles {
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: minmax(0, 1fr);
  gap: 8px;
}

.mode-tile {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  padding: 12px 4px 10px;
  border-radius: 12px;
  border: 1px solid var(--ion-color-step-150, rgba(128, 128, 128, 0.25));
  background: var(--ion-color-step-50, rgba(128, 128, 128, 0.08));
  color: var(--ion-text-color);
  font: inherit;
  cursor: pointer;
}

.mode-tile:active {
  transform: scale(0.98);
}

.mode-tile > ion-icon {
  font-size: 24px;
  color: var(--ion-color-carrot);
}

.mode-tile-name {
  margin-top: 4px;
  font-size: 13px;
  font-weight: 600;
  text-align: center;
}

.mode-tile-hint {
  font-size: 11px;
  color: var(--ion-color-medium);
  text-align: center;
}

/* Gold is reserved for Pro. */
.mode-tile-pro {
  position: absolute;
  top: -8px;
  right: 6px;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 1px 6px;
  border-radius: 8px;
  background: #facc15;
  color: #422006;
  font-size: 10px;
  font-weight: 800;
}

.mode-tile-pro ion-icon {
  font-size: 10px;
}

.remember-row {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-top: 14px;
  font-size: 14px;
}

.remember-note {
  padding-left: 30px;
  font-size: 12px;
  color: var(--ion-color-medium);
}

.mode-help-row {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  margin-top: 12px;
}

.mode-help-link {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px;
  border: 0;
  background: none;
  color: var(--ion-color-carrot);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}

.mode-help-link ion-icon {
  font-size: 16px;
}

.pro-pill {
  font-size: 10px;
  font-weight: 800;
  padding: 2px 6px;
  border-radius: 6px;
  background: #ffd54f;
  color: #000;
  margin-left: 8px;
}

.ai-button {
  height: 52px;
  font-weight: 700;
  --border-radius: 12px;
}

.ai-button-top {
  margin: 0 0 16px;
}

/* ⚙️ Ratio Toolbar */
.ratio-toolbar {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 4px;
  background: var(--ion-color-step-50);
  border-top: 1px solid var(--ion-color-step-150);
  padding: 8px 4px;
}

.ratio-btn {
  margin: 0;
  --padding-start: 8px;
  --padding-end: 8px;
  font-size: 11px;
  font-weight: 700;
  height: 32px;
}

.modal-no-scroll {
  --overflow: hidden;
}

/* The crop header floats over the cropper: let touches pass through it so crop
   handles dragged up under the header stay grabbable; only its buttons catch taps. */
.crop-header,
.crop-header :deep(ion-toolbar) {
  pointer-events: none;
}
.crop-header :deep(ion-button),
.crop-header :deep(ion-buttons) {
  pointer-events: auto;
}

/* Cropper modal footer reads as a bottom sheet over the photo */
ion-footer {
  border-radius: var(--radius-xl, 24px) var(--radius-xl, 24px) 0 0;
  overflow: hidden;
}

/* 🖼️ Immersive results: blurred backdrop behind the header, photo below it,
   sheet over the backdrop's bottom edge */
.results-sheet {
  position: relative;
  z-index: 2;
  margin-top: -24px;
  padding: 20px 16px 24px;
  background: var(--ion-background-color);
  border-radius: var(--radius-xl, 24px) var(--radius-xl, 24px) 0 0;
}

/* Counts the children's margins in its measured height */
.results-peek {
  display: flow-root;
}

.results-sheet.no-hero {
  margin-top: 0;
  padding-top: calc(var(--results-header-height, calc(var(--ion-safe-area-top, 0px) + 56px)) + 16px);
}

.cropper {
  height: 100%;
  background: black;
}

/* 🎁 Contribution Modal Styles */
.contribution-modal {
  --height: auto;
  --border-radius: 28px 28px 0 0;
  align-items: flex-end;
}

.modal-wrapper {
  background: var(--ion-background-color);
  padding: 32px 24px;
}

.modal-header {
  margin-bottom: 16px;
}

.icon-circle {
  width: 48px;
  height: 48px;
  background: rgba(var(--ion-color-carrot-rgb), 0.1);
  border-radius: 50%;
  display: flex;
  justify-content: center;
  align-items: center;
  margin: 0 auto 12px;
  font-size: 24px;
  box-shadow: 0 4px 12px rgba(var(--ion-color-carrot-rgb), 0.1);
}

.modal-title {
  font-weight: 800;
  font-size: 20px;
  margin: 0;
  color: var(--ion-color-step-900);
}

.main-message {
  font-size: 15px;
  line-height: 1.4;
  color: var(--ion-color-step-700);
  text-align: center;
  margin-bottom: 4px;
}

.sub-message {
  font-size: 13px;
  line-height: 1.4;
  color: var(--ion-color-step-600);
  text-align: center;
  margin: 0 0 20px;
}

.modal-footer {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.action-btn {
  height: 54px;
  font-weight: 700;
  font-size: 16px;
  --border-radius: 14px;
}

/* 🎨 Status Text Colors for Modal */
.status-text-success { color: var(--ion-color-success); font-weight: 700; }
.status-text-primary { color: var(--ion-color-primary); font-weight: 700; }
.status-text-warning { color: var(--ion-color-warning); font-weight: 700; }
.status-text-danger  { color: var(--ion-color-danger);  font-weight: 700; }
.status-text-medium  { color: var(--ion-color-medium);  font-weight: 700; }

.has-ads {
  background: var(--ion-background-color);
}
.has-ads {
  background: var(--ion-background-color);
}
</style>
