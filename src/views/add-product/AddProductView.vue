<template>
  <ion-page>
    <ion-header ref="headerRef" :class="{ 'ion-no-border immersive-header': immersiveResults, 'is-scrolled': immersiveResults && isScrolled }">
      <app-header
          :title="props.editProduct ? $t('addProduct.editTitle') : $t('addProduct.title')"
          :icon="addOutline"
          :showProfile="true"
          show-back
          :useRouterBack="false"
          @back="handleBack"
          :transparent="immersiveResults && !isScrolled"
          :contrast="immersiveResults && !isScrolled"
      />

      <!-- 🟢 Step Indicator -->
      <div id="step-indicator" v-if="!immersiveResults">
        <div class="step-item" :class="{ active: currentStep >= 0 }">
          <div class="step-dot">
            <ion-icon :icon="barcodeOutline" v-if="currentStep <= 0" />
            <ion-icon :icon="checkmarkCircle" v-else />
          </div>
          <span class="step-label">{{ $t('ui.addProduct.barcode') }}</span>
        </div>
        <div class="step-line" :class="{ active: currentStep >= 1 }"></div>
        <div class="step-item" :class="{ active: currentStep >= 1 }">
          <div class="step-dot">
            <ion-icon :icon="sparklesOutline" v-if="currentStep <= 1" />
            <ion-icon :icon="checkmarkCircle" v-else />
          </div>
          <span class="step-label">{{ $t('ui.addProduct.ingredients') }}</span>
        </div>
        <div class="step-line" :class="{ active: currentStep >= 2 }"></div>
        <div class="step-item" :class="{ active: currentStep >= 2 }">
          <div class="step-dot">
            <ion-icon :icon="checkmarkCircleOutline" />
          </div>
          <span class="step-label">{{ $t('ui.addProduct.details') }}</span>
        </div>
      </div>
    </ion-header>

    <ion-content
        ref="contentRef"
        :class="{ 'ion-padding': !immersiveResults }"
        :fullscreen="immersiveResults"
        :style="headerHeight ? { '--results-header-height': `${headerHeight}px` } : undefined"
        :scroll-events="true"
        @ionScroll="handleScroll"
    >
      <!-- Rejection Reason Banner -->
      <div v-if="props.editProduct?.is_rejected" class="rejection-banner">
        <ion-icon :icon="closeCircleOutline" class="rejection-banner-icon" />
        <div class="rejection-banner-text">
          <strong>{{ $t('ui.addProduct.thisSubmissionWasRejected') }}</strong>
          <p>{{ props.editProduct.rejection_reason }}</p>
        </div>
      </div>

      <!-- Limit Reached Block Card -->
      <div v-if="limitReached && !props.editProduct" class="limit-reached-container animate__animated animate__fadeIn" style="display: flex; align-items: center; justify-content: center; height: 100%; min-height: 350px;">
        <ion-card style="margin: 0; box-shadow: none; border: 1px solid var(--ion-color-light); border-radius: 12px; text-align: center; max-width: 400px; width: 100%;" class="ion-padding">
          <div class="lock-icon-wrapper" style="margin: 16px auto;">
            <ion-icon :icon="lockClosedOutline" style="font-size: 56px; color: var(--ion-color-carrot);" />
          </div>
          <h2 style="font-weight: 700; font-size: 1.35rem; margin-top: 0; margin-bottom: 12px;">{{ $t('ui.addProduct.dailyLimitReached') }}</h2>
          <p style="color: var(--ion-color-medium); line-height: 1.5; font-size: 0.95rem; margin-bottom: 24px; padding: 0 8px;">
            {{ $t('ui.addProduct.youHaveReachedYourDailyLimit') }}
          </p>

          <div v-if="pendingApplicationExists">
            <div style="background: var(--ion-color-light); border-radius: 8px; padding: 12px; margin-bottom: 24px; text-align: left;">
              <span style="font-size: 13px; color: var(--ion-color-dark); font-weight: 600; display: flex; align-items: center; gap: 6px;">
                {{ $t('ui.addProduct.applicationPendingReview') }}
              </span>
              <p style="font-size: 12px; color: var(--ion-color-medium); margin-top: 4px; margin-bottom: 0; line-height: 1.4;">
                {{ $t('ui.addProduct.weAreCurrentlyReviewingYourApplication') }}
              </p>
            </div>
            <ion-button expand="block" color="carrot" @click="router.back()">
              {{ $t('ui.addProduct.goBack') }}
            </ion-button>
          </div>

          <div v-else-if="!applicationSubmitted">
            <div v-if="!applying">
              <p style="color: var(--ion-color-medium); line-height: 1.4; font-size: 0.85rem; margin-bottom: 20px; padding: 0 8px; font-style: italic;">
                {{ $t('ui.addProduct.wantToContributeMoreProductsTo') }}
              </p>
              
              <div style="display: flex; flex-direction: column; gap: 8px;">
                <ion-button expand="block" color="carrot" @click="applying = true">
                  {{ $t('ui.addProduct.applyToBeADedicatedContributor') }}
                </ion-button>
                <ion-button expand="block" fill="clear" color="medium" @click="router.back()">
                  {{ $t('ui.addProduct.goBack') }}
                </ion-button>
              </div>
            </div>
            
            <div v-else class="ion-text-start ion-padding-top">
              <ion-item lines="none" style="--background: transparent; margin-bottom: 12px;">
                <ion-textarea
                  v-model="applicationReason"
                  :label="$t('ui.addProduct.whyDoYouWantToContribute')"
                  label-placement="stacked"
                  :placeholder="$t('ui.addProduct.tellUsWhyYouWantTo')"
                  :rows="4"
                  required
                  style="border: 1px solid var(--ion-color-light); border-radius: 8px; padding: 8px; font-size: 14px;"
                />
              </ion-item>
              
              <div style="display: flex; gap: 8px; padding: 0 8px;">
                <ion-button style="flex: 1;" color="carrot" :disabled="applicationLoading || !applicationReason.trim()" @click="submitApplication">
                  <ion-spinner v-if="applicationLoading" name="crescent" style="zoom: 0.6; margin-right: 8px;" />
                  {{ $t('ui.addProduct.submit') }}
                </ion-button>
                <ion-button style="flex: 1;" fill="outline" color="medium" @click="applying = false">
                  {{ $t('ui.addProduct.cancel') }}
                </ion-button>
              </div>
            </div>
          </div>
          
          <div v-else>
            <p style="color: var(--ion-color-success); font-weight: 600; font-size: 1rem; margin-bottom: 12px;">
              {{ $t('ui.addProduct.applicationSubmitted') }}
            </p>
            <p style="color: var(--ion-color-medium); line-height: 1.5; font-size: 0.90rem; margin-bottom: 24px; padding: 0 8px;">
              {{ $t('ui.addProduct.thankYouWeWillReviewYour') }}
            </p>
            <ion-button expand="block" color="carrot" @click="router.back()">
              {{ $t('ui.addProduct.goBack') }}
            </ion-button>
          </div>
        </ion-card>
      </div>

      <div v-else>
        <!-- Popular missing barcode: shown until the label photo has been read -->
        <ion-card v-if="popular?.popular && currentStep <= STEP_OCR && !immersiveResults" class="popular-note">
          <ion-card-content>
            <strong>{{ $t('popularBarcode.title') }}</strong>
            <p v-if="popular.bonus">{{ $t('popularBarcode.bonus', { xp: popular.bonus }) }}</p>
            <p v-if="limitPass">{{ $t('popularBarcode.limitPass') }}</p>
          </ion-card-content>
        </ion-card>

        <!-- 🔹 OCR Loading Overlay (WOW Factor) -->
        <!-- Stable host: ion-modal below moves itself out of this parent when it opens, so a bare v-if
             right before it made Vue insertBefore a node that was no longer a child (NotFoundError). -->
        <div class="ocr-overlay-host">
        <!-- Only if the crop screen is closed while the photo is still being read -->
        <ScanOverlay
            v-if="ocrLoading && !showCropper && closedMidScan"
            ref="pageScanRef"
            style="position: fixed; z-index: 3000;"
            :image-url="croppedPreviewUrl"
            :progress="progress"
            :words="ocrWords"
            :image-width="ocrImageWidth"
            :image-height="ocrImageHeight"
            :ingredients-text="ingredientsText"
            :known-count="allHighlights.length"
            :reflection="loadingReflection"
        />
        </div>

      <ion-modal :is-open="showCropper" :leave-animation="fadeOutLeave" @didDismiss="dismissCropper">
        <ion-header>
          <app-header
              :title="$t('addProduct.cropIngredients')"
              show-back
              :useRouterBack="false"
              @back="dismissCropper"
          />
        </ion-header>

        <ion-content :scroll-y="false" class="modal-no-scroll">
          <cropper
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
              ref="cropScanRef"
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
          <!-- 🛠️ Ratio Toolbar (Moved to bottom for reachability) -->
          <div class="ratio-toolbar ion-padding-horizontal" style="background: transparent; border: none;">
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
                @click="setAspectRatio(r.value)"
                class="ratio-btn"
            >
              <ion-icon slot="start" :icon="r.icon" style="font-size: 14px;" />
              {{ r.label }}
            </ion-button>
          </div>

          <ion-toolbar class="ion-padding">
            <ion-button expand="block" color="carrot" @click="handleConfirmCrop" style="font-weight: 700; height: 48px;">
               {{ $t('addProduct.done') }}
            </ion-button>
          </ion-toolbar>
        </ion-footer>
      </ion-modal>
      <form @submit.prevent="handleSubmit">
        <div class="form-container" :class="{ immersive: immersiveResults }">
            <!-- 🔍 STEP 1: Barcode -->
            <div v-show="currentStep === STEP_BARCODE">
              <!-- Hero Header -->
              <div class="ion-padding-vertical ion-text-center">
                <div style="font-size: 48px; margin-bottom: 12px;">🔍</div>
                <h2 style="font-weight: 700; margin-bottom: 8px;">{{ $t('addProduct.scanBarcodeTitle') || $t('ui.addProduct.findProduct') }}</h2>
                <p v-if="!limitPass" style="color: var(--ion-color-medium); font-size: 14px; margin-bottom: 24px;">
                  {{ $t('addProduct.scanBarcodeDesc') || $t('ui.addProduct.scanTheBarcodeOnTheProduct') }}
                </p>

                <div v-if="!limitPass" style="display: flex; gap: 10px;">
                  <ion-button
                    expand="block"
                    fill="solid"
                    :color="scanning ? 'medium' : 'carrot'"
                    style="flex: 1; height: 56px; font-weight: 700; margin: 0;"
                    @click="startBarcodeScan"
                    :disabled="scanningFromGallery"
                  >
                    <ion-icon slot="start" :icon="scanning ? stopCircle : barcodeOutline" />
                    {{ scanning ? (($t('addProduct.tapToStop')) || $t('ui.addProduct.tapToStopCamera')) : $t('addProduct.camera') }}
                  </ion-button>

                  <ion-button
                    expand="block"
                    fill="outline"
                    color="carrot"
                    style="flex: 1; height: 56px; margin: 0;"
                    @click="scanBarcodeFromGallery"
                    :disabled="scanning || scanningFromGallery"
                  >
                    <ion-spinner v-if="scanningFromGallery" name="crescent" slot="start" style="zoom: 0.7;" />
                    <ion-icon v-else slot="start" :icon="cloudUploadOutline" />
                    {{ scanningFromGallery ? $t('ui.addProduct.reading') : ($t('addProduct.galleryShort') || $t('ui.addProduct.gallery')) }}
                  </ion-button>
                </div>
              </div>

              <!-- Manual Entry Card -->
              <div class="form-section ion-margin-top">
                <ion-list-header>
                  <ion-label>{{ $t('ui.addProduct.manualEntry') }}</ion-label>
                </ion-list-header>

                <ion-card class="input-card">
                  <ion-card-content class="ion-no-padding">
                    <ion-item lines="none" :class="{ 'barcode-valid': barcodeValid === true, 'barcode-invalid': barcodeValid === false }">
                      <ion-input
                          ref="barcodeInput"
                          @ionFocus="liftAboveKeyboard"
                          v-model="form.barcode"
                          required
                          :readonly="!!limitPass"
                          type="tel"
                          inputmode="numeric"
                          pattern="[0-9]*"
                          :maxlength="14"
                          :minlength="8"
                          :clear-input="!limitPass"
                          label-placement="floating"
                          :placeholder="$t('addProduct.barcodePlaceholder')"
                          class="ion-margin-vertical"
                      >
                        <div slot="label">
                          {{ $t('addProduct.barcode') }} <ion-text color="danger">*</ion-text>
                        </div>
                      </ion-input>

                      <ion-icon
                          v-if="barcodeValid !== null"
                          :icon="barcodeValid ? checkmarkCircle : closeCircle"
                          :color="barcodeValid ? 'success' : 'danger'"
                          slot="end"
                          style="font-size: 20px;"
                      />
                    </ion-item>
                  </ion-card-content>
                </ion-card>

                <!-- Status Message -->
                <ion-note 
                  v-if="barcodeMessage" 
                  :color="barcodeValid ? 'success' : 'danger'" 
                  class="ion-padding-horizontal"
                  style="font-size: 14px; font-weight: 500;"
                >
                  {{ barcodeMessage }}
                </ion-note>
              </div>

              <!-- 🟣 Detected Product Preview (If exists) -->
              <div v-if="detectedProduct" class="form-section ion-margin-top">
                <ion-list-header>
                   <ion-label>{{ $t('ui.addProduct.existingProductFound') }}</ion-label>
                </ion-list-header>
                <ion-card class="input-card">
                   <ion-item lines="none" class="detected-product">
                    <ion-thumbnail slot="start" style="--border-radius: 8px;">
                      <ion-img :src="detectedProduct.photo_front_url || '/placeholder-product.png'" />
                    </ion-thumbnail>

                    <ion-label>
                      <h3 style="font-weight: 600;">{{ detectedProduct.name }}</h3>
                      <ion-chip
                          size="small"
                          :class="`chip-${statusChipColor(detectedProduct.status)}`"
                          style="margin: 4px 0 0 0;"
                      >
                        {{ detectedProduct.status }}
                      </ion-chip>
                    </ion-label>

                    <ion-button slot="end" fill="clear" color="primary" @click="router.push(`/item/${form.barcode}`)">
                      {{ $t('ui.addProduct.view') }}
                    </ion-button>
                  </ion-item>
                </ion-card>
              </div>

              <!-- 🔄 Barcode Verification Loading -->
              <div v-if="barcodeLoading" class="ion-text-center ion-padding">
                <ion-spinner name="crescent" color="carrot" />
                <p style="font-size: 13px; color: var(--ion-color-medium); margin-top: 8px;">
                  {{ $t('addProduct.verifyingBarcode') || $t('ui.addProduct.verifyingBarcode') }}
                </p>
              </div>


              <!-- Manual Next Button (If needed) -->
              <div class="ion-padding-top">
                <ion-button expand="block" @click="nextStep" :disabled="!barcodeValid || !!detectedProduct || autoAdvancePending" fill="outline" color="carrot">
                  {{ $t('addProduct.next') || $t('ui.addProduct.next') }}
                  <ion-icon slot="end" :icon="arrowForwardOutline" />
                </ion-button>
              </div>
            </div>

            <!-- 🟢 STEP 1: Ingredients OCR -->
            <div v-show="currentStep === STEP_OCR">
              <!-- After a successful read: the same full-screen photo as Scan Ingredients -->
              <ScanResultsHero
                  v-if="immersiveResults"
                  :src="croppedPreviewUrl!"
                  :ocr-image-width="ocrImageWidth"
                  :ocr-image-height="ocrImageHeight"
                  :highlights="dangerousHighlights"
                  :height="heroHeight"
                  @expand="showPhotoViewer = true"
              >
                <button type="button" class="retake-btn" @click="retakeIngredients">
                  <ion-icon :icon="cameraOutline" />
                  {{ $t('addProduct.retake') }}
                </button>
                <button
                    type="button"
                    class="back-thumb"
                    :class="{ empty: !backPreview }"
                    :aria-label="backPreview ? $t('addProduct.backPhoto.edit') : $t('addProduct.backPhoto.add')"
                    @click="showBackEditor = true"
                >
                  <img v-if="backPreview" :src="backPreview" alt="" />
                  <ion-icon v-else :icon="cameraOutline" />
                  <span>
                    {{ backPreview ? $t('addProduct.backPhoto.label') : $t('addProduct.backPhoto.add') }}
                    <ion-icon v-if="backPreview" :icon="createOutline" />
                  </span>
                </button>
              </ScanResultsHero>

              <div :class="{ 'results-sheet': immersiveResults }">
              <div v-if="immersiveResults" ref="peekRef" class="results-peek ion-text-center">
                <VerdictBand
                    v-if="form.status"
                    :status="form.status"
                    :highlights="form.status === autoStatus ? sortedFlagged : []"
                />
                <h2 class="results-name">{{ form.name || productName || $t('scanIngredients.scan.results') }}</h2>
              </div>

              <div v-if="!immersiveResults" class="ion-padding-vertical ion-text-center">
                <div style="font-size: 48px; margin-bottom: 12px;">🥬</div>
                <h2 style="font-weight: 700; margin-bottom: 8px;">{{ $t('addProduct.scanIngredientsTitle') || $t('ui.addProduct.scanIngredients') }}</h2>
                <p style="color: var(--ion-color-medium); font-size: 14px; margin-bottom: 24px;">
                  {{ $t('addProduct.scanIngredientsDesc') || $t('ui.addProduct.scanTheIngredientsListToAutomatically') }}
                </p>

                <div style="display: flex; gap: 10px; margin-bottom: 16px;">
                  <ion-button fill="solid" color="carrot" style="flex: 1; height: 56px; font-weight: 700; margin: 0;" @click="scanIngredientsWithCamera">
                    <ion-icon slot="start" :icon="cameraOutline" />
                    {{ $t('addProduct.camera') || $t('ui.addProduct.camera') }}
                  </ion-button>
                  <ion-button fill="outline" color="carrot" style="flex: 1; height: 56px; margin: 0;" @click="scanIngredientsFromGallery">
                    <ion-icon slot="start" :icon="cloudUploadOutline" />
                    {{ $t('addProduct.gallery') || $t('ui.addProduct.gallery') }}
                  </ion-button>
                </div>

                <!-- 🆘 Manual fallback — only offered once a scan has actually failed -->
                <ion-button
                    v-if="ocrFailedOnce && !manualIngredientsMode && !backPreview"
                    fill="clear"
                    color="medium"
                    size="small"
                    @click="enableManualIngredients"
                >
                  <ion-icon slot="start" :icon="createOutline" />
                  {{ $t('addProduct.enterIngredientsManually') || "Can't scan it? Enter ingredients manually" }}
                </ion-button>

              </div>

              <div v-if="backPreview && !immersiveResults" class="ion-padding-top ion-text-center">
                <ion-label class="preview-label">{{ $t('addProduct.capturedBackPhoto') || $t('ui.addProduct.capturedBackPhoto') }}</ion-label>
                <div class="preview-container">
                   <img :src="backPreview" class="large-preview-img" @load="scrollToBottom" @click="openFullscreenImage(1)" style="cursor: pointer;" />
                   <div class="preview-actions-overlay">
                     <ion-button v-if="isBackCleaned" type="button" size="small" color="warning" fill="solid" @click="restoreOriginalImage('back')" class="preview-action-btn" :title="$t('addProduct.photoActions.restoreOriginal') || $t('ui.addProduct.originalPhoto')">
                       <ion-icon :icon="refreshOutline" />
                     </ion-button>
                     <ion-button type="button" size="small" color="primary" fill="solid" @click="rotateImage('back')" :disabled="rotatingBack" class="preview-action-btn" :title="$t('addProduct.photoActions.rotate') || $t('ui.addProduct.rotate')">
                       <ion-spinner v-if="rotatingBack" name="crescent"></ion-spinner>
                       <ion-icon v-else :icon="syncOutline" />
                     </ion-button>
                     <ion-button type="button" size="small" color="primary" fill="solid" @click="cleanBackgroundImage('back')" :disabled="cleaningBack" class="preview-action-btn" :title="$t('addProduct.photoActions.cleanBg') || $t('ui.addProduct.aiCleanBg')">
                       <ion-spinner v-if="cleaningBack" name="crescent"></ion-spinner>
                       <ion-icon v-else :icon="colorWandOutline" />
                     </ion-button>
                     <ion-button type="button" size="small" color="danger" fill="solid" @click="removeBackPhoto" class="preview-action-btn" :title="$t('addProduct.photoActions.remove') || $t('ui.addProduct.remove')">
                       <ion-icon :icon="closeCircle" />
                     </ion-button>
                   </div>
                </div>

                <!-- 🔦 Scanned ingredients with highlight boxes (same overlay as Scan Ingredients).
                     Boxes live in the cropped OCR image's pixel space, so they sit on that crop,
                     not the full back photo. Hidden while analysis is locked. -->
                <div v-if="showHighlightImage && !immersiveResults" class="ion-padding-top">
                  <ion-label class="preview-label">{{ $t('addProduct.highlightedIngredients') || $t('ui.addProduct.scannedIngredients') }}</ion-label>
                  <IngredientHighlightImage
                      :src="croppedPreviewUrl!"
                      :ocr-image-width="ocrImageWidth"
                      :ocr-image-height="ocrImageHeight"
                      :highlights="dangerousHighlights"
                      img-class="preview-img-cropped"
                      zoomable
                  />
                  <p class="highlight-image-hint">🔍 {{ $t('scanIngredients.scan.tapToEnlarge') }}</p>
                </div>
              </div>

              <!-- 🕌 Section 2: Halal Status (Segmented) -->
              <div v-if="(backPreview || form.ingredients || manualIngredientsMode) && canScan" class="form-section ion-margin-top">
                <ion-list-header>
                  <ion-label>{{ $t('addProduct.status') }} <ion-text color="danger">*</ion-text></ion-label>
                </ion-list-header>

                <ion-card class="input-card">
                  <ion-card-content class="ion-no-padding">
                    <ion-item lines="none">
                      <ion-select 
                        v-model="form.status" 
                        interface="popover" 
                        label-placement="floating"
                        class="full-width-select"
                        required
                      >
                        <div slot="label">{{ $t('addProduct.status') }} <ion-text color="danger">*</ion-text></div>
                        <ion-select-option value="Halal">{{ $t('addProduct.halal') }}</ion-select-option>
                        <ion-select-option value="Muslim-friendly">{{ $t('addProduct.muslimFriendly') }}</ion-select-option>
                        <ion-select-option value="Syubhah">{{ $t('addProduct.syubhah') }}</ion-select-option>
                        <ion-select-option value="Haram">{{ $t('addProduct.haram') }}</ion-select-option>
                      </ion-select>
                    </ion-item>
                  </ion-card-content>
                </ion-card>
              </div>

              <!-- Locked status indicator when scan limit is reached -->
              <div v-if="(backPreview || form.ingredients || manualIngredientsMode) && !canScan" class="form-section ion-margin-top">
                <ion-list-header>
                  <ion-label>{{ $t('addProduct.status') }} <ion-text color="danger">*</ion-text></ion-label>
                </ion-list-header>
                <ion-card class="input-card">
                  <ion-card-content class="ion-padding ion-text-center">
                    <span style="font-size: 13px; color: var(--ion-color-medium); display: flex; align-items: center; justify-content: center; gap: 6px; font-weight: 500;">
                      {{ $t('ui.addProduct.halalStatusLockedSubmitToReveal') }}
                    </span>
                  </ion-card-content>
                </ion-card>
              </div>

              <!-- 🥬 Section 3: Ingredients & Analysis -->
              <div v-if="backPreview || form.ingredients || manualIngredientsMode" class="form-section">
                <ion-list-header>
                  <ion-label>{{ $t('addProduct.sections.ingredients') || $t('ui.addProduct.ingredientsAnalysis') }}</ion-label>
                </ion-list-header>

                <ion-card class="input-card">
                  <ion-card-content class="ion-no-padding">
                    <ion-item lines="none">
                      <ion-textarea
                          v-model="form.ingredients"
                          label-placement="floating"
                          :placeholder="$t('addProduct.ingredientsPlaceholder')"
                          :auto-grow="true"
                          @input="handleIngredientsInput"
                          @blur="recheckHighlights"
                          required
                      >
                        <div slot="label">
                          {{ $t('addProduct.ingredients') }} <ion-text color="danger">*</ion-text>
                        </div>
                      </ion-textarea>
                    </ion-item>
                    <button type="button" class="fix-case-under" :title="$t('ui.addProduct.titleCaseEachIngredient')" @click="fixIngredientsCasing">
                      <ion-icon :icon="sparklesOutline" />
                      {{ $t('ui.addProduct.fixCapitalization') }}
                    </button>

                    <!-- Analysis Progress -->
                    <div class="analysis-indicators ion-padding-horizontal">
                       <ion-progress-bar v-if="ocrLoading" type="indeterminate" color="primary" class="mini-progress" />
                       <template v-if="checkingIngredients">
                         <ion-progress-bar type="indeterminate" color="primary" class="mini-progress" />
                         <p class="analyzing-label">
                           <ion-spinner name="dots" color="primary" style="zoom: 0.6;"></ion-spinner>
                           {{ $t('addProduct.analyzingIngredients') || $t('ui.addProduct.analyzingIngredients') }}
                         </p>
                       </template>
                    </div>

                    <!-- Highlight Clips -->
                    <div v-if="ingredientHighlights.length && canScan" class="highlights-preview ion-padding">
                       <ion-chip
                          v-for="(h, idx) in sortedFlagged"
                          :key="idx"
                          class="compact-chip"
                          :class="['chip-' + extractIonColor(h.color)]"
                       >
                         {{ h.keyword }}
                       </ion-chip>
                       
                       <div v-if="hasFriendlyHighlights" class="ion-margin-top">
                         <ion-button fill="clear" size="small" @click="showMuslimFriendly = !showMuslimFriendly" class="toggle-friendly-btn">
                           {{ showMuslimFriendly ? $t('ui.addProduct.hideFriendly') : $t('ui.addProduct.showFriendly') }}
                         </ion-button>
                         <div v-if="showMuslimFriendly" class="friendly-chips">
                            <ion-chip
                              v-for="(h, idx) in friendlyHighlights"
                              :key="idx"
                              class="compact-chip chip-primary"
                            >
                              {{ h.keyword }}
                            </ion-chip>
                         </div>
                       </div>
                    </div>

                    <!-- Locked Analysis when scan limit is reached -->
                    <div v-if="ingredientHighlights.length && !canScan" class="highlights-preview ion-padding ion-text-center" style="border-top: 1px solid var(--ion-color-light);">
                      <span style="font-size: 12px; color: var(--ion-color-carrot); display: flex; align-items: center; justify-content: center; gap: 6px; font-weight: 500;">
                        {{ $t('ui.addProduct.ingredientAnalysisLockedSubmitToReveal') }}
                      </span>
                    </div>

                    <!-- Detected Text (Raw) -->
                    <ion-accordion-group v-if="rawChineseOcr">
                      <ion-accordion value="rawOcr">
                        <ion-item slot="header" lines="none" class="accordion-header">
                          <ion-label color="medium">{{ $t('addProduct.detectedText') }}</ion-label>
                        </ion-item>
                        <div slot="content" class="ion-padding-horizontal ion-padding-bottom">
                          <code class="raw-ocr-text">{{ rawChineseOcr }}</code>
                        </div>
                      </ion-accordion>
                    </ion-accordion-group>
                  </ion-card-content>
                </ion-card>
              </div>
              </div>
            </div>

            <!-- 🟢 STEP 2: Remaining Details -->
            <div v-show="currentStep === STEP_DETAILS" class="details-wizard-step">

              <!-- 🏷️ Section 1: Basic Information -->
              <div class="form-section">
                <ion-list-header>
                  <ion-label>{{ $t('addProduct.sections.identity') || $t('ui.addProduct.basicInformation') }}</ion-label>
                </ion-list-header>
                
                <ion-card class="input-card">
                  <ion-card-content class="ion-no-padding">
                    <ion-item lines="full">
                      <ion-input
                          v-model="form.name"
                          required
                          clear-input
                          label-placement="floating"
                          :placeholder="$t('addProduct.productNamePlaceholder')"
                      >
                        <div slot="label" style="display: flex; align-items: center; gap: 8px; width: 100%;">
                          <span>{{ $t('addProduct.productName') }} <ion-text color="danger">*</ion-text></span>
                          <ion-chip :class="`chip-${statusChipColor(form.status)}`" style="margin: 0; font-size: 10px; height: 18px; padding: 0 8px; font-weight: 600;">
                            {{ form.status }}
                          </ion-chip>
                        </div>
                      </ion-input>
                    </ion-item>
                    <button type="button" class="fix-case-under" :title="$t('ui.addProduct.titleCaseTheProductName')" @click="fixNameCasing">
                      <ion-icon :icon="sparklesOutline" />
                      {{ $t('ui.addProduct.fixCapitalization') }}
                    </button>

                    <ion-item lines="none" button @click="categoryModalOpen = true">
                      <ion-label>
                        <div style="font-size: 13px; color: var(--ion-color-medium); margin-bottom: 2px;">
                          {{ $t('addProduct.category') }} <ion-text color="danger">*</ion-text>
                        </div>
                        <div style="font-size: 16px; color: var(--ion-color-dark); font-weight: 500;">
                          {{ categoryLabel(selectedCategoryName) || $t('ui.addProduct.selectACategory') }}
                        </div>
                      </ion-label>
                      <ion-icon :icon="chevronForwardOutline" slot="end" style="color: var(--ion-color-medium); font-size: 18px;" />
                    </ion-item>
                  </ion-card-content>
                </ion-card>
              </div>

              <!-- 🕌 Section 2: Halal Status (Segmented) moved to STEP_OCR -->

              <!-- 🥬 Section 3: Ingredients & Analysis moved to STEP_OCR -->

              <!-- 🏪 Section 4: Retail & Details -->
              <div class="form-section">
                <ion-list-header>
                  <ion-label>{{ $t('addProduct.sections.market') || $t('ui.addProduct.marketDescription') }}</ion-label>
                </ion-list-header>

                <ion-card class="input-card">
                  <ion-card-content class="ion-no-padding">
                    <ion-item lines="full">
                      <ion-label position="stacked">{{ $t('addProduct.stores') }} <ion-text color="danger">*</ion-text></ion-label>
                      <StoreLogoBar
                          :stores="stores"
                          mode="select"
                          v-model:modelValue="form.store_ids"
                          class="ion-margin-vertical"
                      />
                    </ion-item>

                    <ion-item v-if="isOtherStoreSelected" lines="full">
                      <ion-input
                          v-model="form.other_store_name"
                          label-placement="stacked"
                          :label="$t('addProduct.otherStoreName')"
                          :placeholder="$t('addProduct.otherStoreNamePlaceholder')"
                          :maxlength="100"
                      />
                    </ion-item>

                    <ion-item lines="none">
                      <ion-textarea
                          v-model="form.description"
                          label-placement="floating"
                          :placeholder="$t('addProduct.descriptionPlaceholder')"
                          :auto-grow="true"
                          required
                      >
                        <div slot="label">
                          {{ $t('addProduct.description') }} <ion-text color="danger">*</ion-text>
                        </div>
                      </ion-textarea>
                    </ion-item>
                    
                    <!-- Quick Insert Buttons -->
                    <div class="quick-scroll-container ion-padding-horizontal ion-padding-bottom">
                      <ion-button size="small" fill="outline" color="success" @click="applyQuickDescription(quickDescriptions.halal)" class="quick-btn">{{ $t('ui.addProduct.halalBy') }}</ion-button>
                      <ion-button size="small" fill="outline" color="primary" @click="applyQuickDescription(quickDescriptions.muslimFriendly)" class="quick-btn">{{ $t('ui.addProduct.friendlyOk') }}</ion-button>
                      <ion-button size="small" fill="outline" color="warning" @click="applyQuickDescription(quickDescriptions.syubhah)" class="quick-btn">{{ $t('ui.addProduct.syubhahFound') }}</ion-button>
                      <ion-button size="small" fill="outline" color="danger" @click="applyQuickDescription(quickDescriptions.haram)" class="quick-btn">{{ $t('ui.addProduct.haramFound') }}</ion-button>
                    </div>

                    <!-- Status/description consistency: flags a contradiction
                         (e.g. status "Muslim-friendly" but description still
                         says "Syubhah ingredients found") as a hard mismatch,
                         not an advisory score. -->
                    <div v-if="descriptionStatusConflicts.length" class="ocr-check-banner ocr-check-banner--mismatch ion-margin-horizontal">
                      <div class="ocr-check-banner-header">
                        <ion-icon :icon="alertCircleOutline" />
                        <span>{{ $t('ui.addProduct.statusMismatch', { words: descriptionStatusConflicts.join(', '), status: form.status }) }}</span>
                      </div>
                      <ion-button size="small" fill="outline" @click="fixDescriptionToMatchStatus">
                        {{ $t('ui.addProduct.fixDescriptionToMatchStatus') }}
                      </ion-button>
                    </div>
                  </ion-card-content>
                </ion-card>
              </div>

              <!-- 💰 Section: Tags -->
              <div class="form-section">
                <ion-list-header><ion-label>{{ $t('addPlace.tagsAndCategories', 'Tags') }}</ion-label></ion-list-header>
                <ion-card class="input-card">
                  <ion-item lines="none">
                    <ion-input
                        v-model="tagInput"
                        :label="$t('addPlace.addTagLabel', 'Add a tag')"
                        label-placement="stacked"
                        :placeholder="$t('addPlace.tagPlaceholder', 'e.g. Snack, Spicy')"
                        @ionInput="handleTagInput"
                        @keyup.enter="addTag"
                    />
                    <ion-button slot="end" fill="clear" @click="addTag" style="margin-top: 14px;">
                      {{ $t('common.add', 'Add') }}
                    </ion-button>
                  </ion-item>
                  <div v-if="form.tags.length > 0" class="tag-chips ion-padding-horizontal ion-padding-bottom" style="display: flex; flex-wrap: wrap; gap: 8px;">
                    <ion-chip v-for="tag in form.tags" :key="tag" color="primary" outline class="tag-chip" style="margin: 0;">
                      <ion-label>{{ tag }}</ion-label>
                      <ion-icon :icon="closeCircle" @click="removeTag(tag)" />
                    </ion-chip>
                  </div>
                </ion-card>
              </div>

              <!-- 📸 Section 5: Photos -->
              <div class="form-section">
                <ion-list-header>
                  <ion-label>{{ $t('addProduct.sections.photos') || $t('ui.addProduct.productPhotos') }}</ion-label>
                </ion-list-header>

                <div class="photo-grid">
                  <!-- Front Photo -->
                  <ion-card class="photo-card" :class="{ 'has-photo': frontPreview }">
                    <div class="photo-card-header">
                       <ion-label class="photo-title">{{ $t('addProduct.frontImage') }}</ion-label>
                    </div>
                    <div v-if="frontPreview" class="photo-preview-wrap">
                      <img :src="frontPreview" class="thumbnail-img" @click="openFullscreenImage(0)" style="cursor: pointer;" />
                    </div>
                    <div v-if="frontPreview" class="photo-controls">
                      <button type="button" class="control-btn ai-btn" @click.stop="cleanBackgroundImage('front')" :disabled="cleaningFront">
                        <div v-if="cleaningFront" class="ai-progress-container">
                          <span class="ai-progress-text">{{ progressStatus || $t('ui.addProduct.processingAi') }}</span>
                          <ion-progress-bar :value="progressPercent / 100" class="ai-bar"></ion-progress-bar>
                        </div>
                        <template v-else>
                          <ion-icon :icon="colorWandOutline" />
                          <span>{{ $t('addProduct.photoActions.cleanBg') || $t('ui.addProduct.aiCleanBg') }}</span>
                        </template>
                      </button>
                      <div class="control-row">
                        <button v-if="isFrontCleaned" type="button" class="control-sub-btn warning" @click.stop="restoreOriginalImage('front')" :title="$t('addProduct.photoActions.restoreOriginal') || $t('ui.addProduct.originalPhoto')">
                          <ion-icon :icon="refreshOutline" />
                        </button>
                        <button type="button" class="control-sub-btn" @click.stop="takeFrontPicture" :title="$t('addProduct.photoActions.takePhoto') || $t('ui.addProduct.retake')">
                          <ion-icon :icon="cameraOutline" />
                        </button>
                        <button type="button" class="control-sub-btn" @click.stop="rotateImage('front')" :disabled="rotatingFront" :title="$t('addProduct.photoActions.rotate') || $t('ui.addProduct.rotate')">
                          <ion-spinner v-if="rotatingFront" name="crescent" class="btn-spinner"></ion-spinner>
                          <ion-icon v-else :icon="syncOutline" />
                        </button>
                        <button type="button" class="control-sub-btn danger" @click.stop="frontPreview = null; frontFile = null; originalFrontPreview = null; originalFrontFile = null" :title="$t('addProduct.photoActions.remove') || $t('ui.addProduct.remove')">
                          <ion-icon :icon="trashOutline" />
                        </button>
                      </div>
                    </div>
                    <div v-else class="photo-placeholder">
                      <div class="placeholder-actions">
                        <button type="button" class="placeholder-btn" @click="takeFrontPicture">
                          <ion-icon :icon="cameraOutline" />
                          <span>{{ $t('addProduct.photoActions.takePhoto') || $t('ui.addProduct.camera') }}</span>
                        </button>
                        <button type="button" class="placeholder-btn" @click="uploadFrontFromGallery">
                          <ion-icon :icon="cloudUploadOutline" />
                          <span>{{ $t('addProduct.photoActions.uploadPhoto') || $t('ui.addProduct.upload') }}</span>
                        </button>
                      </div>
                    </div>
                  </ion-card>

                  <!-- Back Photo -->
                  <ion-card class="photo-card" :class="{ 'has-photo': backPreview }">
                    <div class="photo-card-header">
                       <ion-label class="photo-title">{{ $t('addProduct.backImage') }}</ion-label>
                    </div>
                    <div v-if="backPreview" class="photo-preview-wrap">
                      <img :src="backPreview" class="thumbnail-img" @click="openFullscreenImage(1)" style="cursor: pointer;" />
                    </div>
                    <div v-if="backPreview" class="photo-controls">
                      <button type="button" class="control-btn ai-btn" @click.stop="cleanBackgroundImage('back')" :disabled="cleaningBack">
                        <div v-if="cleaningBack" class="ai-progress-container">
                          <span class="ai-progress-text">{{ progressStatus || $t('ui.addProduct.processingAi') }}</span>
                          <ion-progress-bar :value="progressPercent / 100" class="ai-bar"></ion-progress-bar>
                        </div>
                        <template v-else>
                          <ion-icon :icon="colorWandOutline" />
                          <span>{{ $t('addProduct.photoActions.cleanBg') || $t('ui.addProduct.aiCleanBg') }}</span>
                        </template>
                      </button>
                      <div class="control-row">
                        <button v-if="isBackCleaned" type="button" class="control-sub-btn warning" @click.stop="restoreOriginalImage('back')" :title="$t('addProduct.photoActions.restoreOriginal') || $t('ui.addProduct.originalPhoto')">
                          <ion-icon :icon="refreshOutline" />
                        </button>
                        <button type="button" class="control-sub-btn" @click.stop="takeBackPicture" :title="$t('addProduct.photoActions.takePhoto') || $t('ui.addProduct.retake')">
                          <ion-icon :icon="cameraOutline" />
                        </button>
                        <button type="button" class="control-sub-btn" @click.stop="rotateImage('back')" :disabled="rotatingBack" :title="$t('addProduct.photoActions.rotate') || $t('ui.addProduct.rotate')">
                          <ion-spinner v-if="rotatingBack" name="crescent" class="btn-spinner"></ion-spinner>
                          <ion-icon v-else :icon="syncOutline" />
                        </button>
                        <button type="button" class="control-sub-btn danger" @click.stop="removeBackPhoto" :title="$t('addProduct.photoActions.remove') || $t('ui.addProduct.remove')">
                          <ion-icon :icon="trashOutline" />
                        </button>
                      </div>
                    </div>
                    <div v-else class="photo-placeholder">
                      <div class="placeholder-actions">
                        <button type="button" class="placeholder-btn" @click="takeBackPicture">
                          <ion-icon :icon="cameraOutline" />
                          <span>{{ $t('addProduct.photoActions.takePhoto') || $t('ui.addProduct.camera') }}</span>
                        </button>
                        <button type="button" class="placeholder-btn" @click="uploadBackFromGallery">
                          <ion-icon :icon="cloudUploadOutline" />
                          <span>{{ $t('addProduct.photoActions.uploadPhoto') || $t('ui.addProduct.upload') }}</span>
                        </button>
                      </div>
                    </div>
                  </ion-card>
                </div>
              </div>

              <!-- 🛠️ Section: Admin Controls -->
              <div v-if="isAdmin && props.editProduct" class="form-section">
                <ion-list-header><ion-label>{{ $t('admin.controls') }}</ion-label></ion-list-header>
                <ion-card class="input-card">
                  <ion-item lines="none">
                    <ion-icon :icon="checkmarkCircleOutline" slot="start" color="success" />
                    <ion-label>{{ $t('admin.master.published') }}</ion-label>
                    <ion-toggle
                        slot="end"
                        :checked="form.approved"
                        @ionChange="form.approved = $event.detail.checked"
                    />
                  </ion-item>
                </ion-card>
              </div>

            </div>
        </div>

        <div v-if="currentStep === STEP_DETAILS">
          <ion-button expand="block" type="submit" class="ion-margin-top" color="carrot" :disabled="loading">
            {{ loading
              ? $t('addProduct.submitting')
              : (props.editProduct ? $t('addProduct.update') : $t('addProduct.submit')) }}
          </ion-button>
        </div>
        
        <!-- Navigation Buttons at the bottom for steps -->
        <div v-if="currentStep > 0 && !loading && !immersiveResults" style="display: flex; gap: 8px; margin-top: 16px;">
           <ion-button fill="outline" color="medium" style="flex: 1;" @click="prevStep">
             <ion-icon slot="start" :icon="arrowBackOutline" />
             {{ $t('addProduct.back') || $t('ui.addProduct.back') }}
           </ion-button>
           <ion-button 
             v-if="currentStep < STEP_DETAILS" 
             fill="solid" 
             color="carrot" 
             style="flex: 1;" 
             @click="nextStep"
             :disabled="currentStep === STEP_OCR && !backPreview && !(manualIngredientsMode && form.ingredients.trim())"
            >
             {{ $t('addProduct.next') || $t('ui.addProduct.next') }}
             <ion-icon slot="end" :icon="arrowForwardOutline" />
           </ion-button>
        </div>

        <ion-spinner id="spinner" name="dots" v-if="loading" class="ion-text-center ion-margin-top"></ion-spinner>

        <!-- Toast for success -->
        <ion-toast
            :is-open="showToast"
            :message="$t('addProduct.submitSuccess')"
            :duration="1500"
            color="success"
            position="bottom"
            @did-dismiss="onSuccessToastDismiss"
            style="margin-bottom: 100px"
        ></ion-toast>

        <!-- Error Toast -->
        <ion-toast
            :is-open="!!errorMsg"
            :message="errorMsg"
            color="danger"
            position="bottom"
            :duration="2500"
            @did-dismiss="errorMsg = ''"
        />
      </form>

      <!-- ✅ Fullscreen Image Modal -->
      <ion-modal :is-open="showImageModal" @didDismiss="showImageModal = false">
        <ion-content fullscreen style="--background: black">
          <!-- Floating Close Button -->
          <ion-button
              fill="solid"
              color="carrot"
              style="position: absolute; top: 16px; right: 16px; z-index: 9999;"
              @click="showImageModal = false"
          >
            ✕
          </ion-button>

          <!-- Swiper Gallery -->
          <Swiper
              :modules="swiperModules"
              :zoom="true"
              :slides-per-view="1"
              :pagination="{ clickable: true }"
              :initial-slide="activeImageIndex"
              class="fullscreen-swiper"
          >
            <SwiperSlide v-if="frontPreview">
              <div class="swiper-zoom-container">
                <img :src="frontPreview" :alt="$t('review.frontImageAlt') || $t('ui.addProduct.frontImage')" />
              </div>
            </SwiperSlide>
            <SwiperSlide v-if="backPreview">
              <div class="swiper-zoom-container">
                <img :src="backPreview" :alt="$t('review.backImageAlt') || $t('ui.addProduct.backImage')" />
              </div>
            </SwiperSlide>
          </Swiper>
        </ion-content>

      </ion-modal>

      <!-- 📂 Category Search & Select Modal -->
      <ion-modal :is-open="categoryModalOpen" @didDismiss="categoryModalOpen = false">
        <ion-header>
          <ion-toolbar color="light">
            <ion-title>{{ $t('addProduct.selectCategory') || $t('ui.addProduct.selectCategory') }}</ion-title>
            <ion-buttons slot="end">
              <ion-button @click="categoryModalOpen = false">{{ $t('common.cancel') || $t('ui.addProduct.cancel') }}</ion-button>
            </ion-buttons>
          </ion-toolbar>
          <ion-toolbar color="light">
            <ion-searchbar
              v-model="categoryQuery"
              :placeholder="$t('addProduct.searchCategoryPlaceholder') || $t('ui.addProduct.searchCategories')"
              animated
            />
          </ion-toolbar>
        </ion-header>
        <ion-content>
          <ion-list lines="full">
            <ion-item 
              v-for="cat in filteredCategories" 
              :key="cat.id" 
              button 
              :detail="false"
              @click="selectCategory(cat)"
              :class="{ 'selected-category-item': form.product_category_id === cat.id }"
            >
              <ion-label style="font-weight: 600;">
                {{ categoryLabel(cat.name) }}
              </ion-label>
              <ion-icon 
                v-if="form.product_category_id === cat.id" 
                slot="end" 
                :icon="checkmarkCircle" 
                color="success" 
              />
            </ion-item>
            <ion-item v-if="filteredCategories.length === 0" lines="none" class="ion-text-center">
              <ion-label color="medium">{{ $t('ui.addProduct.noCategoriesFound') }}</ion-label>
            </ion-item>
          </ion-list>
        </ion-content>
      </ion-modal>
      </div>
    </ion-content>

    <!-- Results fill the screen, so Back and Next stay pinned at the bottom -->
    <ion-footer v-if="immersiveResults">
      <ion-toolbar class="results-nav">
        <div class="results-nav-row">
          <ion-button fill="outline" color="medium" @click="prevStep">
            <ion-icon slot="start" :icon="arrowBackOutline" />
            {{ $t('addProduct.back') }}
          </ion-button>
          <!-- The back photo is what gets saved with the product -->
          <ion-button fill="solid" color="carrot" @click="nextStep" :disabled="!backPreview">
            {{ $t('addProduct.next') }}
            <ion-icon slot="end" :icon="arrowForwardOutline" />
          </ion-button>
        </div>
      </ion-toolbar>
    </ion-footer>

    <ScanPhotoViewer
        :is-open="showPhotoViewer"
        :src="croppedPreviewUrl"
        :ocr-image-width="ocrImageWidth"
        :ocr-image-height="ocrImageHeight"
        :highlights="dangerousHighlights"
        @close="showPhotoViewer = false"
    />

    <BackPhotoEditor
        :is-open="showBackEditor"
        :src="backPreview"
        :rotating="rotatingBack"
        :cleaning="cleaningBack"
        :can-restore="isBackCleaned"
        :progress="progressPercent"
        :progress-status="progressStatus"
        @close="showBackEditor = false"
        @rotate="rotateImage('back')"
        @clean="cleanBackgroundImage('back')"
        @restore="restoreOriginalImage('back')"
        @remove="removeBackPhoto"
        @camera="takeBackPicture"
        @upload="uploadBackFromGallery"
    />

    <barcode-scan-overlay
      v-if="scanning"
      :title="$t('addProduct.title') || $t('ui.addProduct.addProduct')"
      show-fallback-actions
      @detected="onBarcodeOverlayDetected"
      @close="onBarcodeOverlayClose"
      @error="onBarcodeOverlayError"
      @manual-entry="onBarcodeOverlayManualEntry"
      @gallery="onBarcodeOverlayGallery"
    />
  </ion-page>
</template>

<script setup lang="ts">
import { categoryLabel } from '@/utils/dbLabels'
import {
  IonButton,
  IonButtons,
  IonChip,
  IonContent,
  IonHeader,
  IonIcon,
  IonInput,
  IonItem,
  IonItemGroup,
  IonLabel,
  IonModal,
  IonPage,
  IonProgressBar,
  IonSelect,
  IonSelectOption,
  IonSpinner,
  actionSheetController,
  IonText,
  IonTextarea,
  IonTitle,
  IonToast,
  IonToggle,
  IonToolbar,
  IonAccordion,
  IonAccordionGroup, IonNote, IonImg, IonThumbnail,
  IonSegment, IonSegmentButton, IonCard, IonCardHeader, IonCardContent, IonListHeader, IonFooter,
  IonSearchbar, IonList, onIonViewWillEnter
} from '@ionic/vue';
import {
  addOutline,
  barcodeOutline,
  cameraOutline,
  cloudUploadOutline,
  checkmarkCircle,
  closeCircle,
  stopCircle,
  arrowForwardOutline,
  arrowBackOutline,
  sparklesOutline,
  checkmarkCircleOutline,
  expandOutline,
  squareOutline,
  phonePortraitOutline,
  tabletLandscapeOutline,
  syncOutline,
  colorWandOutline,
  trashOutline,
  refreshOutline,
  chevronForwardOutline,
  lockClosedOutline,
  closeCircleOutline,
  alertCircleOutline,
  createOutline
} from 'ionicons/icons';
import { computed, nextTick, onMounted, onUnmounted, ref, watch} from 'vue'
import { useI18n } from 'vue-i18n'
import {supabase, invokeFunction} from '@/plugins/supabaseClient'
import { awardScanBonus, isContributionLimitReached } from '@/composables/useScanQuotaReward';
import { isDonor } from '@/composables/useSubscriptionStatus';

import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { extractIonColor, colorMeaning } from '@/utils/ingredientHelpers'
import { isValidBarcodeFormat } from '@/utils/barcodeValidator'
import { checkPopularBarcode, type PopularBarcode } from '@/services/PopularBarcodeService'
import { pickAndDecodeBarcodeFromGallery } from '@/composables/useBarcodeImageScan'
import BarcodeScanOverlay from '@/components/scan/BarcodeScanOverlay.vue'

// Import Camera plugin and types
import {Camera, CameraDirection, CameraResultType, CameraSource} from '@capacitor/camera'
import type {ImageOptions} from '@capacitor/camera'
import {saveCameraDraft, clearCameraDraft, consumeCameraRestore, hasPendingCameraRestore, type CameraRestore} from '@/composables/useCameraRestore'
import {Cropper} from 'vue-advanced-cropper';
import 'vue-advanced-cropper/dist/style.css';
import { Swiper, SwiperSlide } from 'swiper/vue';
import { Pagination, Zoom } from 'swiper/modules';
import 'swiper/css';
import 'swiper/css/pagination';
import 'swiper/css/zoom';
import AppHeader from "@/components/AppHeader.vue";

import useHighlightCache from '@/composables/useHighlightCache'
import useError from '@/composables/useError'
import { setUserRole, isAdmin } from '@/composables/userProfile'
import { usePoints } from "@/composables/usePoints";
import { useNotifier } from "@/composables/useNotifier";
import { useImageResizer } from "@/composables/useImageResizer";
import { uploadProductFrontThumb } from "@/utils/productThumbnail";
import { useBackgroundRemoval } from "@/composables/useBackgroundRemoval";
import { computeImageHash } from "@/utils/useImageHash";
import { useCropperOcr } from "@/composables/useCropperOcr"
import ScanOverlay from '@/components/scan/ScanOverlay.vue'
import VerdictBand from '@/components/scan/VerdictBand.vue'
import { playVerdictTransition } from '@/utils/verdictTransition'
import ScanResultsHero from '@/components/scan/ScanResultsHero.vue'
import BackPhotoEditor from '@/components/add-product/BackPhotoEditor.vue'
import ScanPhotoViewer from '@/components/scan/ScanPhotoViewer.vue'
import { useImmersiveResults } from '@/composables/useImmersiveResults'
import { fadeOutLeave } from '@/utils/fadeOutLeave'
import type { Product } from '@/types/Product'
import { useRouter, useRoute } from 'vue-router';
import type { IngredientHighlight } from '@/types/Ingredient'
import StoreLogoBar from "@/components/StoreLogoBar.vue";
import IngredientHighlightImage from '@/components/scan/IngredientHighlightImage.vue'
import { saveProductEdit } from '@/services/productEdit'
import { ActivityLogService } from "@/services/ActivityLogService";

const { notifyEvent } = useNotifier();
const { awardAndCelebrate } = usePoints();
const { errorMsg, setError } = useError()
const { t } = useI18n()
const router = useRouter()
const route = useRoute()

const props = defineProps<{
  editProduct?: Product
}>()

/** ---------- Wizard Steps ---------- */
const STEP_BARCODE = 0
const STEP_OCR = 1
const STEP_DETAILS = 2
const currentStep = ref(STEP_BARCODE)

// 🥬 Manual ingredients fallback — only offered after a first OCR attempt
// fails, so users aren't shown "give up and type it" before even trying.
const ocrFailedOnce = ref(false)
const manualIngredientsMode = ref(false)

function enableManualIngredients() {
  manualIngredientsMode.value = true
}

const limitReached = ref(false)
const limitPass = ref<string | null>(null)
const popular = ref<PopularBarcode | null>(null)

/** After a submission made on the pass, the daily limit applies again. */
function onSuccessToastDismiss() {
  showToast.value = false
  if (limitPass.value && !form.value.barcode) {
    limitPass.value = null
    limitReached.value = true
  }
}
const todayScanCount = ref(0)
const bonusScans = ref(0)
const canScan = computed(() => {
  if (import.meta.env.DEV || isDonor.value) return true;
  return todayScanCount.value < (5 + bonusScans.value);
})

async function loadTodayScanCount() {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;
  const today = new Date().toISOString().split('T')[0];
  const { data, error } = await supabase
      .from('ingredient_scan_logs')
      .select('id')
      .eq('user_id', user.id)
      .eq('success', true)
      .gte('created_at', today);
  if (!error && data) {
    todayScanCount.value = data.length;
  }
}

async function restoreBonusFromSupabase() {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;
  const today = new Date().toISOString().split('T')[0];
  const { data, error } = await supabase
      .from("user_scan_bonus")
      .select("*")
      .eq("user_id", user.id)
      .single();
  if (!error && data && data.last_updated === today) {
    bonusScans.value = data.bonus_scans;
  }
}

const applying = ref(false)
const applicationReason = ref('')
const applicationSubmitted = ref(false)
const applicationLoading = ref(false)
const pendingApplicationExists = ref(false)

async function checkPendingApplication() {
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return
  const { data, error } = await supabase
    .from('contributor_applications')
    .select('id')
    .eq('user_id', user.id)
    .eq('status', 'pending')
    .limit(1)
  if (!error && data && data.length > 0) {
    pendingApplicationExists.value = true
  }
}

async function submitApplication() {
  if (!applicationReason.value.trim()) return
  applicationLoading.value = true
  try {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return
    
    const { error } = await supabase
      .from('contributor_applications')
      .insert({
        user_id: user.id,
        reason: applicationReason.value,
        status: 'pending'
      })
      
    if (error) throw error
    
    applicationSubmitted.value = true

    // Fetch profile for user metadata
    const { data: profile } = await supabase
      .from('user_profiles')
      .select('display_name')
      .eq('id', user.id)
      .maybeSingle()

    const userName = profile?.display_name || user.email || 'Anonymous'
    const userEmail = user.email || 'N/A'

    await notifyEvent(
      'contributor_application_needs_review',
      '🔍 Contributor Application Needs Review',
      `User ${userName} (${userEmail}) has applied to become a Dedicated Contributor.\nReason: ${applicationReason.value}`,
      undefined,
      {
        user_id: user.id,
        target_role: 'admin',
        isNative: true
      },
      ['discord', 'onesignal']
    )
  } catch (err) {
    console.error('Failed to submit contributor application:', err)
  } finally {
    applicationLoading.value = false
  }
}

onIonViewWillEnter(async () => {
  let reached = await isContributionLimitReached()
  // At the daily limit only a popular missing barcode gets through, and only that barcode.
  limitPass.value = null
  const wanted = String(route.query.barcode ?? '')
  if (reached && !props.editProduct && wanted && (await checkPopularBarcode(wanted)).popular) {
    limitPass.value = wanted
    form.value.barcode = wanted
    scanning.value = false
    reached = false
  }
  limitReached.value = reached
  await loadTodayScanCount()
  await restoreBonusFromSupabase()
  if (limitReached.value) {
    await checkPendingApplication()
  }
})

/** ---------- State Variables Consistently Defined at Top ---------- */
const barcodeValid = ref<null | boolean>(null)
const barcodeMessage = ref<string>('') // feedback below input
// True while a validated barcode is about to auto-advance the wizard (see the
// watcher below) — keeps the manual "Next" button disabled during that
// window so a tap doesn't fire nextStep() a second time and skip a step.
const autoAdvancePending = ref(false)
// New product, no barcode already known → open straight into the live camera
// on first render, so the "Find Product" chooser screen never flashes on
// screen behind it (it's still there as the fallback once the overlay closes).
const scanning = ref(!props.editProduct && !route.query.barcode && !hasPendingCameraRestore('add-product'))
// True while the *current* scan session is the instant auto-opened one (see
// `scanning`'s initial value above) rather than one the user reopened later
// via the "Camera" button — closing the auto-opened one with X should leave
// Add Product entirely (back to Search) instead of dropping the user onto
// the manual-entry step they never asked for.
const autoOpenedScan = ref(scanning.value)
// Once the user deliberately stops the live scanner, don't auto-restart it
// for them again this session (e.g. if they switch tabs and come back).
const userStoppedScanner = ref(false)
const scannedOnce = ref(false);
const loading = ref(false)
const showToast = ref(false)
const showErrorToast = ref(false)
const toastMessage = ref('')
const rawChineseOcr = ref('')
const originalFile = ref<File | null>(null)
const loadingReflection = ref<any>(null)
const isResettingForm = ref(false)
const autoStatusApplied = ref(false)
const userTouchedDescription = ref(false)
const programmaticDescUpdate = ref(false)
const frontFile = ref < File | null > (null)
const backFile = ref < File | null > (null)
const frontPreview = ref < string | null > (null)
const backPreview = ref < string | null > (null)
const originalFrontFile = ref<File | null>(null)
const originalBackFile = ref<File | null>(null)
const originalFrontPreview = ref<string | null>(null)
const originalBackPreview = ref<string | null>(null)
const rotatingFront = ref(false)
const rotatingBack = ref(false)
const cleaningFront = ref(false)
const cleaningBack = ref(false)

const isFrontCleaned = computed(() => !!frontPreview.value && !!originalFrontPreview.value && frontPreview.value !== originalFrontPreview.value)
const isBackCleaned = computed(() => !!backPreview.value && !!originalBackPreview.value && backPreview.value !== originalBackPreview.value)

function restoreOriginalImage(type: 'front' | 'back') {
  if (type === 'front') {
    if (originalFrontPreview.value) frontPreview.value = originalFrontPreview.value
    if (originalFrontFile.value) frontFile.value = originalFrontFile.value
  } else {
    if (originalBackPreview.value) backPreview.value = originalBackPreview.value
    if (originalBackFile.value) backFile.value = originalBackFile.value
  }
}
function removeBackPhoto() {
  backPreview.value = null
  backFile.value = null
  originalBackPreview.value = null
  originalBackFile.value = null
}
const { removeAndAddWhiteBg, progressPercent, progressStatus } = useBackgroundRemoval()

async function cleanBackgroundImage(type: 'front' | 'back') {
  const previewRef = type === 'front' ? frontPreview : backPreview;
  const fileRef = type === 'front' ? frontFile : backFile;
  const cleaningProp = type === 'front' ? cleaningFront : cleaningBack;

  const currentSrc = fileRef.value || previewRef.value;
  if (!currentSrc || (typeof currentSrc === 'string' && currentSrc.includes('/placeholders/'))) return;

  cleaningProp.value = true;

  try {
    const { file, previewUrl } = await removeAndAddWhiteBg(currentSrc, `${type}_clean.jpg`);
    fileRef.value = file;
    previewRef.value = previewUrl;
  } catch (err) {
    console.error(`❌ Failed to remove background for ${type}:`, err);
    alert(t('common.error') || t('ui.addProduct.failedToRemoveBackgroundPleaseTry'));
  } finally {
    cleaningProp.value = false;
  }
}

const swiperModules = [Pagination, Zoom]
const showImageModal = ref(false)
const activeImageIndex = ref(0)

function openFullscreenImage(index: number) {
  activeImageIndex.value = index
  showImageModal.value = true
}

async function rotateImage(type: 'front' | 'back') {
  const previewRef = type === 'front' ? frontPreview : backPreview;
  const fileRef = type === 'front' ? frontFile : backFile;
  const rotatingProp = type === 'front' ? rotatingFront : rotatingBack;

  const src = previewRef.value;
  if (!src || src.includes('/placeholders/')) return;

  rotatingProp.value = true;

  try {
    const img = new Image();
    img.crossOrigin = 'Anonymous';
    const cleanSrc = src.startsWith('data:') ? src : `${src}${src.includes('?') ? '&' : '?'}t=${Date.now()}`;
    img.src = cleanSrc;

    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = () => {
        const fallbackImg = new Image();
        fallbackImg.src = src;
        fallbackImg.onload = () => {
          Object.assign(img, fallbackImg);
          resolve(null);
        };
        fallbackImg.onerror = reject;
      };
    });

    const canvas = document.createElement('canvas');
    canvas.width = img.height;
    canvas.height = img.width;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate(90 * Math.PI / 180);
    ctx.drawImage(img, -img.width / 2, -img.height / 2);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
    previewRef.value = dataUrl;

    const res = await fetch(dataUrl);
    const blob = await res.blob();
    const file = new File([blob], `${type}.jpg`, { type: 'image/jpeg' });
    fileRef.value = file;
  } catch (err) {
    console.error(`❌ Error rotating ${type} image:`, err);
  } finally {
    rotatingProp.value = false;
  }
}
const tagInput = ref('')
const categories = ref<{ id: number; name: string }[]>([])
const categoryModalOpen = ref(false)
const categoryQuery = ref('')

const filteredCategories = computed(() => {
  const q = categoryQuery.value.trim().toLowerCase()
  if (!q) return categories.value
  return categories.value.filter(cat => cat.name.toLowerCase().includes(q))
})

const selectedCategoryName = computed(() => {
  const matched = categories.value.find(cat => cat.id === form.value.product_category_id)
  return matched ? matched.name : ''
})

function selectCategory(cat: { id: number; name: string }) {
  form.value.product_category_id = cat.id
  categoryModalOpen.value = false
  categoryQuery.value = ''
}
const stores = ref<{ id: string; name: string; logo_url?: string }[]>([])
const checkingIngredients = ref(false)
const categoryRules = ref<Record<string, number>>({})
const barcodeLoading = ref(false)
const derivedNameTags = ref<string[]>([]) // 🏷️ Track tags derived from name to update them dynamically
const derivedCategoryTag = ref<string | null>(null) // 🏷️ Track tag derived from category to update dynamically

interface ProductForm {
  barcode: string
  name: string
  status: string
  product_category_id: number | null
  ingredients: string
  description: string
  store_ids: string[]
  other_store_name: string
  tags: string[]
  approved: boolean
}

const form = ref<ProductForm>({
  barcode: '',
  name: '',
  status: 'Muslim-friendly',
  product_category_id: null,
  ingredients: '',
  description: '',
  store_ids: [],
  other_store_name: '',
  tags: [],
  approved: false
})

// Contributor picked "Other Stores" (or left the default) -> offer an optional store-name input
const OTHER_STORES_ID_UI = '2a013308-190c-4684-a607-3bc3d7817115'
const isOtherStoreSelected = computed(() => form.value.store_ids.includes(OTHER_STORES_ID_UI))

const barcodeInput = ref<any>(null)
// True once the ingredients photo was read successfully
const scanSucceeded = ref(false)
const immersiveResults = computed(() =>
    currentStep.value === STEP_OCR && scanSucceeded.value && canScan.value &&
    !!croppedPreviewUrl.value && !props.editProduct?.is_rejected
)
// croppedPreviewUrl is declared further down: the check on currentStep
// short-circuits first, so it is not read during setup
const {
  headerRef, contentRef, peekRef, isScrolled, handleScroll, headerHeight, heroHeight, peekTouched
} = useImmersiveResults(immersiveResults)
const showPhotoViewer = ref(false)
const showBackEditor = ref(false)

// The keyboard leaves the focused field flush against its edge: move the whole
// field card to the top of the page once the keyboard has opened
const liftAboveKeyboard = (event: Event) => {
  const field = event.target as HTMLElement
  setTimeout(() => {
    const content = contentRef.value?.$el
    if (!content) return
    const card = field.closest('ion-item') ?? field
    // 48px keeps the "Manual entry" heading above the card in view
    const offset = card.getBoundingClientRect().top - content.getBoundingClientRect().top - 48
    if (offset > 0) content.scrollByPoint(0, offset, 300)
  }, 350)
}

const scrollToTop = () => {
  nextTick(() => {
    contentRef.value?.$el.scrollToTop(300);
  });
}

const scrollToBottom = () => {
  // The full-screen results start at the photo; never jump past it
  if (immersiveResults.value) return
  nextTick(() => {
    contentRef.value?.$el.scrollToBottom(300);
  });
}

const nextStep = () => {
  if (currentStep.value < STEP_DETAILS) {
    if (currentStep.value === STEP_BARCODE) {
      scanning.value = false
    }
    currentStep.value++
    scrollToTop()
    
    // Default to fallback store if none selected
    if (currentStep.value === STEP_OCR || currentStep.value === STEP_DETAILS) {
      applyOtherStoreFallback()
    }

    // Auto-sync description based on status when entering Step 3
    if (currentStep.value === STEP_DETAILS) {
      if (!userTouchedDescription.value || !form.value.description?.trim()) {
        programmaticDescUpdate.value = true
        form.value.description = statusDescriptions[form.value.status] ?? ""
        nextTick(() => { programmaticDescUpdate.value = false })
      }
      prefillTags() // 🏷️ Pre-fill tags based on name, category, etc.
    }
  }
}
const prevStep = () => {
  if (currentStep.value > STEP_BARCODE) {
    currentStep.value--
    scrollToTop()
  }
}

/** 🏪 Fallback to "Other Stores" if none detected */
function applyOtherStoreFallback() {
  if (form.value.store_ids.length === 0) {
    const OTHER_STORES_ID = '2a013308-190c-4684-a607-3bc3d7817115'
    const found = stores.value.find(s => s.id === OTHER_STORES_ID)
    if (found) {
      form.value.store_ids = [OTHER_STORES_ID]
      console.log("🏪 No nearby store found. Defaulted to Other Stores.")
    }
  }
}

// refs moved to top
const { resizeImage } = useImageResizer();
const showMuslimFriendly = ref(false)
const quickDescriptions = {
  halal: 'Halal certified by ',
  muslimFriendly: "Muslim-friendly ingredients, OK.",
  syubhah: 'Syubhah ingredients found.',
  haram: 'Haram ingredients found.'
}

const fetchStores = async () => {
  const { data, error } = await supabase
      .from("stores")
      .select("id, name, logo_url, sort_order")
      .order("sort_order", { ascending: true })

  if (!error && data) {
    stores.value = data.map(store => ({
      ...store,
      id: String(store.id)  // ✅ always string
    }))
  }
}

const STATUS_CHIP_CLASS: Record<string, string> = {
  'Halal': 'success',
  'Muslim-friendly': 'primary',
  'Syubhah': 'warning',
  'Haram': 'danger',
}

function statusChipColor(status?: string | null) {
  return STATUS_CHIP_CLASS[status ?? ''] ?? 'medium'
}

/** ---------- Scan animation ---------- */
type ScanOverlayRef = { whenDone: () => Promise<void> } | null
const cropScanRef = ref<ScanOverlayRef>(null)
const pageScanRef = ref<ScanOverlayRef>(null)
// True when the person closed the crop screen while the photo was still being read
const closedMidScan = ref(false)

function dismissCropper() {
  // showCropper is already false when we close it ourselves after a scan
  if (showCropper.value && ocrLoading.value) closedMidScan.value = true
  closeCropper()
}

// highlight + OCR pipeline
const { allHighlights, blacklistPatterns, fetchHighlightsWithCache, incrementUsageCount } =
    useHighlightCache()

const {
  cropperRef,
  cropperSrc,
  showCropper,
  croppedPreviewUrl,
  ocrLoading,
  stencilProps,
  openCropper,
  onCropperReady,
  confirmCrop,
  closeScanOverlay,
  closeCropper,
  reset: resetCropperOcr,
  ingredientsTextZh,
  ingredientsText,
  ingredientHighlights,
  autoStatus,
  productName,
  progress,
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
  // The scan card paces itself so a fast scan is still seen; the pipeline waits on it
  waitForAnimation: () =>
      (showCropper.value ? cropScanRef.value : pageScanRef.value)?.whenDone() ?? Promise.resolve(),
  setBackFile: (file: File) => {
    backFile.value = file
    if (backPreview.value) {
      URL.revokeObjectURL(backPreview.value)
    }
    backPreview.value = URL.createObjectURL(file) // ✅ show preview
    originalBackFile.value = file
    originalBackPreview.value = backPreview.value
    scrollToBottom() // 📜 Scroll immediately when preview starts appearing
  },
  onSuccess: () => {
    // Stay on Step 2 but scroll down to show the extracted ingredients & results
    scrollToBottom()
  }
})


type DetectedProduct = {
  id: string
  name: string
  status: string
  photo_front_url: string | null
}

const detectedProduct = ref<DetectedProduct | null>(null)

const dangerousHighlights = computed(() => 
  ingredientHighlights.value.filter((h: IngredientHighlight) => extractIonColor(h.color) !== 'primary')
)
const friendlyHighlights = computed(() => 
  ingredientHighlights.value.filter((h: IngredientHighlight) => extractIonColor(h.color) === 'primary')
)
const hasFriendlyHighlights = computed(() =>
  ingredientHighlights.value.some((h: IngredientHighlight) => extractIonColor(h.color) === 'primary')
)

// Most serious first (Haram, then Syubhah)
const SEVERITY: Record<string, number> = { danger: 0, warning: 1 }
const sortedFlagged = computed(() =>
  [...dangerousHighlights.value].sort((a, b) =>
    (SEVERITY[extractIonColor(a.color)] ?? 2) - (SEVERITY[extractIonColor(b.color)] ?? 2))
)

async function retakeIngredients() {
  const sheet = await actionSheetController.create({
    buttons: [
      { text: t('addProduct.camera'), icon: cameraOutline, handler: () => { void scanIngredientsWithCamera() } },
      { text: t('addProduct.gallery'), icon: cloudUploadOutline, handler: () => { scanIngredientsFromGallery() } },
      { text: t('common.cancel'), role: 'cancel' }
    ]
  })
  await sheet.present()
}

// Show the boxed crop only when there is something to draw and the analysis isn't locked.
const showHighlightImage = computed(() =>
  !!backPreview.value &&
  !!croppedPreviewUrl.value &&
  canScan.value &&
  ocrImageWidth.value > 0 &&
  dangerousHighlights.value.some((h: IngredientHighlight) => h.boxes?.length)
)


// 🟢 Keep product-specific syncing into form
watch([autoStatus, productName, ingredientsText], ([newStatus, newName, newIngredients]) => {
  if (newStatus) form.value.status = newStatus
  if (newName && !form.value.name.trim()) form.value.name = newName
  if (newIngredients) form.value.ingredients = newIngredients
})

// ✅ Fetch highlights & blacklist once when component mounts
onMounted(async () => {
  // First, so someone sent here to replace a photo is not left looking at an empty form
  if (props.editProduct) {
    form.value = {
      barcode: props.editProduct.barcode,
      name: props.editProduct.name,
      status: props.editProduct.status,
      product_category_id: props.editProduct.product_category_id ?? null,
      ingredients: props.editProduct.ingredients ?? '',
      description: props.editProduct.description ?? '',
      store_ids: [],
      other_store_name: props.editProduct.other_store_name ?? '',
      tags: props.editProduct.tags ?? [],
      approved: props.editProduct.approved ?? false
    }

    frontPreview.value = props.editProduct.photo_front_url ?? null
    backPreview.value = props.editProduct.photo_back_url ?? null
    originalFrontPreview.value = frontPreview.value
    originalBackPreview.value = backPreview.value

    const { data: linkedStores } = await supabase
        .from('product_stores')
        .select('store_id')
        .eq('product_id', props.editProduct.id)

    if (linkedStores) {
      form.value.store_ids = linkedStores.map(s => s.store_id)
    }
  }

  // Ensure userRole/isAdmin is populated so admin-only controls render on load
  const { data: { user: currentAuthUser } } = await supabase.auth.getUser()
  if (currentAuthUser) {
    const { data: roleRow } = await supabase
        .from('user_roles')
        .select('role')
        .eq('user_id', currentAuthUser.id)
        .single()
    setUserRole(currentAuthUser.id, roleRow?.role || 'user')
  }

  const [highlightsResult, blacklistResult] = await Promise.all([
    supabase.from('ingredient_highlights').select('keyword, keyword_zh, color'),
    supabase.from('ingredient_blacklist').select('pattern').eq('is_active', true)
  ]);

  if (!highlightsResult.error && highlightsResult.data) {
    allHighlights.value = highlightsResult.data;
  }
  if (blacklistResult.error || !blacklistResult.data) {
    console.warn('Blacklist fetch failed or empty');
  } else {
    blacklistPatterns.value = blacklistResult.data.map((row) => new RegExp(row.pattern, 'i'));
  }

  if (!props.editProduct) {
    // ⚡ Handle pre-filled barcode from query params (e.g. from ItemDetails lookup fail)
    if (route.query.barcode) {
      form.value.barcode = String(route.query.barcode)
      console.log("📥 Pre-filled barcode detected:", form.value.barcode)
    }

    // ⚡ Auto-start barcode scanner for new products with no barcode yet is
    // now handled synchronously by `scanning`'s initial value above, so the
    // "Find Product" chooser screen never renders behind the camera first.
  }

  await fetchStores()
  await fetchHighlightsWithCache(true)
  await fetchCategoryRules()
  await fetchCategories()

  // 📥 Move pre-population AFTER rules are loaded so auto-category works!
  if (route.query.fromScan === 'true') {
    console.log("📥 Pre-populating from scan data:", route.query)
    if (route.query.name) form.value.name = String(route.query.name)
    if (route.query.ingredients) form.value.ingredients = String(route.query.ingredients)
    if (route.query.status) form.value.status = String(route.query.status)
    
    // 🖼️ Retrieve image if passed as Blob URL
    if (route.query.image) {
      try {
        const blobUrl = String(route.query.image)
        fetch(blobUrl).then(res => res.blob()).then(blob => {
          const file = new File([blob], "scanned-back.jpg", { type: blob.type })
          backFile.value = file
          backPreview.value = blobUrl
          originalBackFile.value = file
          originalBackPreview.value = blobUrl
          console.log("✅ Scanned image recovered as Back Photo")
        })
      } catch (err) {
        console.warn("❌ Failed to recover scanned image:", err)
      }
    }

    // 🔬 Pre-populate Ingredient Analysis (Chips)
    if (route.query.analysis) {
       try {
         ingredientHighlights.value = JSON.parse(String(route.query.analysis))
         console.log("🔬 Analysis chips recovered:", ingredientHighlights.value.length)
       } catch (e) {
         console.warn("❌ Failed to parse analysis data:", e)
       }
    }

    // 📄 Pre-populate Raw OCR text
    if (route.query.rawOcr) {
      rawChineseOcr.value = String(route.query.rawOcr)
    }

    scannedOnce.value = true // Enable post-scan logic
    applyAutoCategory()      // Match category based on name (now rules are loaded!)
    applyOtherStoreFallback() // Default to fallback store
  }

  ActivityLogService.log('add_product_start')

  // Coming back from a camera session that Android killed? Put the form back.
  const cameraRestore = props.editProduct ? null : await consumeCameraRestore('add-product')
  if (cameraRestore) await restoreAfterCameraKill(cameraRestore)
})

// refs moved to top

const handleTagInput = (e: any) => {
  const val = e.target.value
  if (val.endsWith(',')) {
    const tag = val.slice(0, -1).trim()
    if (tag && !form.value.tags.includes(tag)) {
      form.value.tags.push(tag)
    }
    tagInput.value = ''
  }
}

const addTag = (e?: any) => {
  if (e) e.preventDefault()
  const val = tagInput.value.trim().replace(/,/g, '')
  if (val && !form.value.tags.includes(val)) {
    form.value.tags.push(val)
  }
  tagInput.value = ''
}

const removeTag = (t: string) => {
  form.value.tags = form.value.tags.filter(tag => tag !== t)
}

// categoryRules moved to top

// central mapping
const statusDescriptions: Record<string, string> = {
  'Halal': 'Halal certified.',
  'Muslim-friendly': "Muslim-friendly ingredients, OK.",
  'Syubhah': 'Syubhah ingredients found.',
  'Haram': 'Haram ingredients found.'
}

// Track if user manually edits description
watch(() => form.value.description, (newDesc, oldDesc) => {
  // Only mark as user-typed if not from our own code
  if (!programmaticDescUpdate.value && newDesc !== oldDesc && scannedOnce.value) {
    userTouchedDescription.value = true
  }
})


// after your useOcrPipeline call
watch([autoStatus, productName, ingredientsText],
    ([newStatus, newName]) => {

      if (newStatus) {
        form.value.status = newStatus
        autoStatusApplied.value = true
        console.log("⚡ AutoStatus applied:", newStatus)
        scannedOnce.value = true   // ✅ mark scan complete here too
        if (!form.value.description?.trim()) {
          form.value.description = statusDescriptions[newStatus] ?? ""
        }
      }

      if (newName && !form.value.name.trim()) {
        form.value.name = newName
        console.log("🏷 AutoProductName applied:", newName)
      }

      applyAutoCategory()
    }
)

function applyAutoCategory() {
  if (form.value.name && !form.value.product_category_id) {
    const lower = form.value.name.toLowerCase()
    for (const keyword in categoryRules.value) {
      if (lower.includes(keyword)) {
        form.value.product_category_id = categoryRules.value[keyword]
        console.log(`📂 AutoCategory applied: "${form.value.product_category_id}" (matched "${keyword}")`)
        break
      }
    }
  }
}

/** 🏷️ Pre-fill tags based on Name (2 words), Category (1 word), and Smart Choice */
function prefillTags() {
  // Only prefill if tags are empty (avoid overwriting user input or during edit)
  if (form.value.tags.length > 0 || props.editProduct) return;

  const newTags: string[] = [];

  // 1. 2 words from name
  if (form.value.name) {
    // Split by non-alphanumeric/spaces, filter out very short words
    const words = form.value.name.split(/[^\w\u4e00-\u9fa5]+/).filter(w => w.length >= 1);
    if (words.length > 0) newTags.push(words[0]);
    if (words.length > 1) newTags.push(words[1]);
  }

  // 2. 1 word from category
  if (form.value.product_category_id) {
    const cat = categories.value.find(c => c.id === form.value.product_category_id);
    if (cat && cat.name) {
      const catWord = cat.name.split(/\s+/)[0];
      if (!newTags.includes(catWord)) {
        newTags.push(catWord);
        derivedCategoryTag.value = catWord; // 🏷️ Store for dynamic syncing
      }
    }
  }

  // 3. Smart choice
  let smartTag = '';
  if (ingredientHighlights.value.length > 0) {
    // Pick the first interesting highlight keyword
    smartTag = ingredientHighlights.value[0].keyword;
  } else if (form.value.name) {
    const words = form.value.name.split(/[^\w\u4e00-\u9fa5]+/).filter(w => w.length >= 1);
    if (words.length > 2) smartTag = words[2];
  }

  if (smartTag && !newTags.includes(smartTag)) {
    newTags.push(smartTag);
  }

  form.value.tags = [...new Set(newTags)].filter(t => !!t);
  derivedNameTags.value = newTags.slice(0, 2); // 🏷️ Store the name-based ones
  console.log("🏷️ Tags pre-filled:", form.value.tags);
}

/** 🏷️ Update only the tags derived from the name when the name changes */
function syncNameTags(newName: string) {
  if (props.editProduct || !newName) return;

  // 1. Extract new candidate tags from name
  const words = newName.split(/[^\w\u4e00-\u9fa5]+/).filter(w => w.length >= 1);
  const newNameTags = words.slice(0, 2);

  // 2. Remove tags that were previously derived from name (if they are still in form.tags)
  const filteredTags = form.value.tags.filter(t => !derivedNameTags.value.includes(t));

  // 3. Add new name-derived tags
  const updatedTags = [...filteredTags];
  newNameTags.forEach(nt => {
    if (!updatedTags.includes(nt)) {
      updatedTags.push(nt);
    }
  });

  // 4. Update state
  form.value.tags = updatedTags;
  derivedNameTags.value = newNameTags;
}

/** 🏷️ Update the tag derived from the category when it changes */
function syncCategoryTag(newCatId: number | null) {
  if (props.editProduct) return;

  // 1. Get new candidate tag from category
  const cat = categories.value.find(c => c.id === newCatId);
  const newCatWord = cat?.name ? cat.name.split(/\s+/)[0] : null;

  // 2. Remove old category-derived tag
  let updatedTags = [...form.value.tags];
  if (derivedCategoryTag.value) {
    updatedTags = updatedTags.filter(t => t !== derivedCategoryTag.value);
  }

  // 3. Add new category tag
  if (newCatWord && !updatedTags.includes(newCatWord)) {
    updatedTags.push(newCatWord);
  }

  // 4. Update state
  form.value.tags = updatedTags;
  derivedCategoryTag.value = newCatWord;
  console.log("🏷️ Tags synced with new category:", form.value.tags);
}

// Watch for manual name changes to update tags
watch(() => form.value.name, (newName) => {
  if (currentStep.value === STEP_DETAILS) {
    syncNameTags(newName);
  }
});

// Watch for category changes to update tags
watch(() => form.value.product_category_id, (newCatId) => {
  if (currentStep.value === STEP_DETAILS) {
    syncCategoryTag(newCatId);
  }
});

// Manual status change
watch(() => form.value.status, (newStatus) => {
  if (!newStatus) return
  if (isResettingForm.value) return   // 🚫 skip if resetting form
  if (!scannedOnce.value) return      // 🚫 only apply after first scan

  // Only overwrite if user hasn't typed their own description
  if (!userTouchedDescription.value) {
    programmaticDescUpdate.value = true
    form.value.description = statusDescriptions[newStatus] ?? ""
    nextTick(() => { programmaticDescUpdate.value = false })
  }
})

// Sync and restrict other stores option when regular stores are selected
watch(() => [...form.value.store_ids], (newVal, oldVal) => {
  const OTHER_STORES_ID = '2a013308-190c-4684-a607-3bc3d7817115'
  
  // Case 1: All stores deselected -> default back to Other Stores
  if (newVal.length === 0) {
    form.value.store_ids = [OTHER_STORES_ID]
    return
  }

  // Case 2: Other Stores is selected along with specific stores
  if (newVal.includes(OTHER_STORES_ID) && newVal.length > 1) {
    const added = newVal.filter(id => !oldVal.includes(id))
    
    if (added.includes(OTHER_STORES_ID)) {
      // User explicitly clicked Other Stores -> clear all specific stores
      form.value.store_ids = [OTHER_STORES_ID]
    } else {
      // User selected a specific store -> remove Other Stores
      form.value.store_ids = newVal.filter(id => id !== OTHER_STORES_ID)
    }
  }
})


async function checkBarcodeExists(barcode: string) {
  const { data } = await supabase
      .from("products")
      .select("id, name, status, photo_front_url")
      .eq("barcode", barcode)
      .maybeSingle()

  if (data) return data

  // This barcode may already have been merged into another product —
  // treat that the same as "already exists" so it isn't re-created.
  const { data: aliasData } = await supabase
      .from('product_barcodes')
      .select('products (id, name, status, photo_front_url)')
      .eq('barcode', barcode)
      .maybeSingle() as { data: any }
  const aliased = Array.isArray(aliasData?.products) ? aliasData?.products[0] : aliasData?.products

  return aliased || null
}

watch(() => form.value.barcode, async (newBarcode) => {
  console.log("🔍 Barcode watcher triggered with:", newBarcode);
  popular.value = null;
  if (!newBarcode) {
    barcodeValid.value = null;
    barcodeMessage.value = "";
    detectedProduct.value = null;
    autoAdvancePending.value = false;
    return;
  }

  try {
    // 🕊️ Safety: Wait a bit for the app to fully resume and auth state to settle
    // especially when coming back from the native camera.
    await new Promise(resolve => setTimeout(resolve, 500));
    
    barcodeLoading.value = true;

    // 1️⃣ Validate the barcode format/checksum offline first
    if (!isValidBarcodeFormat(newBarcode)) {
      barcodeValid.value = false;
      barcodeMessage.value = t('ui.addProduct.invalidBarcodeFormat');
      detectedProduct.value = null;
      barcodeLoading.value = false;
      autoAdvancePending.value = false;
      return;
    }

    // 2️⃣ Check duplicates in our own DB next (only when creating)
    if (!props.editProduct) {
      console.log("📡 Checking for existing product in DB...");
      const existingProduct = await checkBarcodeExists(newBarcode);

      if (existingProduct) {
        console.log("⚠️ Product already exists:", existingProduct.name);
        barcodeValid.value = false;
        barcodeMessage.value = t('ui.addProduct.productAlreadyExists');
        detectedProduct.value = {
          id: existingProduct.id,
          name: existingProduct.name,
          status: existingProduct.status,
          photo_front_url: existingProduct.photo_front_url,
        };
        barcodeLoading.value = false;
        autoAdvancePending.value = false;
        return;
      }
      detectedProduct.value = null;
    }

    // 3️⃣ If format is valid and it doesn't exist in our DB, mark it as valid!
    barcodeValid.value = true;
    barcodeMessage.value = t('ui.addProduct.validBarcode');
    if (!props.editProduct) {
      void checkPopularBarcode(newBarcode).then((answer) => {
        if (form.value.barcode === newBarcode) popular.value = answer
      })
    }

    // Auto-advance to next step
    if (currentStep.value === STEP_BARCODE) {
      console.log("🚀 Auto-advancing to next step...");
      autoAdvancePending.value = true
      setTimeout(() => {
        autoAdvancePending.value = false
        nextStep();
      }, 500);
    }
  } catch (err) {
    console.error("❌ Barcode validation error:", err);
    // Fallback: check format offline
    if (isValidBarcodeFormat(newBarcode)) {
      barcodeValid.value = true;
      barcodeMessage.value = t('ui.addProduct.barcodeAccepted');
    } else {
      barcodeValid.value = false;
      barcodeMessage.value = t('ui.addProduct.validationFailed');
    }
  } finally {
    barcodeLoading.value = false;
  }
});



// refs moved to top

function calculateReadingTime(text: string) {
  const wordsPerMinute = 200;
  const words = (text || '').trim().split(/\s+/).length;
  const minutes = words / wordsPerMinute;
  const seconds = minutes * 60;
  // Return minimum 3 seconds, or more based on reading speed
  return Math.max(3000, Math.ceil(seconds * 1000));
}

async function fetchRandomReflection() {
  try {
    const { data, error } = await supabase
        .from('loading_reflections')
        .select('*')
        .eq('is_active', true);

    if (error) throw error;
    if (data && data.length > 0) {
      loadingReflection.value = data[Math.floor(Math.random() * data.length)];
    }
  } catch (err) {
    console.error('Error fetching reflections:', err);
  }
}

// refs moved to top
const emit = defineEmits(['updated', 'close'])

let ingredientsInputDebounce: ReturnType<typeof setTimeout> | null = null

function handleIngredientsInput() {
  // ⏳ Flip the "analyzing" indicator on immediately so typing gets instant
  // feedback, even though the actual match is debounced below.
  checkingIngredients.value = true

  // 🔴 Live-analyze as the user types, instead of waiting for blur — debounced
  // so we're not re-matching against the highlight list on every keystroke.
  if (ingredientsInputDebounce) clearTimeout(ingredientsInputDebounce)
  ingredientsInputDebounce = setTimeout(() => {
    recheckHighlights()
  }, 400)
}

// This field only ever holds English text (typed manually, or the translated
// OCR result) — unlike ScanIngredientsView.vue it has no separate Chinese
// field. The shared useOcrPipeline recheck helpers key their matching mode
// off a single `detectedLanguage` ref though, which can still be left as
// 'chinese'/'mixed' from an earlier scan; re-running them here to reflect a
// manual edit could silently switch matching into the wrong mode. So this
// view does its own lightweight, always-English match against the cached
// highlight list instead of calling back into the OCR pipeline.
function recheckHighlights() {
  checkingIngredients.value = true
  try {
    const raw = form.value.ingredients.trim()
    if (!raw || !allHighlights.value.length) {
      ingredientHighlights.value = []
      return
    }

    const parts = raw.split(/\s*,\s*/).map(x => x.trim()).filter(Boolean)
    const highlights = [...allHighlights.value].sort((a, b) => b.keyword.length - a.keyword.length)
    const found: IngredientHighlight[] = []

    for (const part of parts) {
      const normalized = part.replace(/[^a-z0-9]/gi, '').toLowerCase()
      if (!normalized) continue

      for (const h of highlights) {
        const variants = h.keyword?.split('|').map(v => v.trim()) ?? []
        for (const variant of variants) {
          const normVariant = variant.replace(/[^a-z0-9]/gi, '').toLowerCase()
          if (!normVariant) continue

          let isMatch = false
          try {
            if (/[[\]|\\]/.test(variant)) {
              isMatch = new RegExp(variant, 'i').test(normalized)
            } else {
              isMatch = normalized.includes(normVariant)
            }
          } catch (e) {
            console.warn('⚠️ Invalid regex in keyword:', variant, e)
          }

          if (isMatch && !found.some(f => f.matchedVariant?.includes(normVariant))) {
            found.push({ ...h, matchedVariant: variant })
          }
        }
      }
    }

    // Keep the OCR bounding boxes for keywords that are still matched, so the
    // highlight overlay survives blur/typing rechecks (this match works on text only).
    const boxesByKeyword = new Map(
      ingredientHighlights.value
        .filter((h: IngredientHighlight) => h.boxes?.length)
        .map((h: IngredientHighlight) => [h.keyword, h.boxes] as const)
    )
    ingredientHighlights.value = found.map((h: IngredientHighlight) =>
      boxesByKeyword.has(h.keyword) ? { ...h, boxes: boxesByKeyword.get(h.keyword) } : h
    )

    const hasHaram = found.some(h => extractIonColor(h.color) === 'danger')
    const hasSyubhah = found.some(h => extractIonColor(h.color) === 'warning')
    autoStatus.value = hasHaram ? 'Haram' : hasSyubhah ? 'Syubhah' : 'Muslim-friendly'
  } finally {
    checkingIngredients.value = false
  }
}

function handleBack() {
  if (props.editProduct) {
    emit("close")
  } else {
    if (window.history.length > 1) {
      router.back()
    } else {
      router.push("/search")
    }
  }
}

const fetchCategories = async () => {
  const { data, error } = await supabase
      .from("product_categories")
      .select("id, name")
      .order("name")

  if (!error && data) {
    categories.value = data
  }
}

const fetchCategoryRules = async () => {
  const {data, error} = await supabase
      .from("category_rules")
      .select("keyword, category_id")

  if (!error && data) {
    categoryRules.value = data.reduce((acc, row) => {
      acc[row.keyword.toLowerCase()] = row.category_id  // ✅ numeric FK
      return acc
    }, {} as Record<string, number>)
  }
}


// Android can kill the app while the camera is open. Save what the user has
// entered first so it can be restored (see useCameraRestore).
async function getPhotoWithDraft(target: 'front' | 'back' | 'ingredients', options: ImageOptions) {
  if (!props.editProduct) {
    // Only plain camera URIs survive a restart; blob: URLs and edited images do not.
    const keepUri = (preview: string | null, original: string | null) =>
        preview && preview === original && !preview.startsWith('blob:') ? preview : null
    await saveCameraDraft('add-product', target, route.fullPath, {
      form: form.value,
      currentStep: currentStep.value,
      ocrFailedOnce: ocrFailedOnce.value,
      manualIngredientsMode: manualIngredientsMode.value,
      scannedOnce: scannedOnce.value,
      rawChineseOcr: rawChineseOcr.value,
      frontUri: keepUri(frontPreview.value, originalFrontPreview.value),
      backUri: keepUri(backPreview.value, originalBackPreview.value),
    })
  }
  try {
    return await Camera.getPhoto(options)
  } finally {
    await clearCameraDraft()
  }
}

async function applyIngredientsPhoto(webPath: string) {
  const blob = await fetch(webPath).then(r => r.blob())
  const file = new File([blob], `ingredients-${Date.now()}.jpg`, { type: 'image/jpeg' })
  originalFile.value = file
  ActivityLogService.log('add_product_ocr_start', { method: 'camera' })
  openCropper(file)
}

async function applyFrontPhoto(webPath: string) {
  frontPreview.value = webPath || null
  frontFile.value = await resizeImage(webPath || '')
  originalFrontPreview.value = frontPreview.value
  originalFrontFile.value = frontFile.value
}

async function applyBackPhoto(webPath: string) {
  backPreview.value = webPath || null
  backFile.value = await resizeImage(webPath || '')
  originalBackPreview.value = backPreview.value
  originalBackFile.value = backFile.value
}

// Re-apply the form after Android killed the app during a camera session.
async function restoreAfterCameraKill(restore: CameraRestore) {
  const saved = restore.draft.state as any
  // Never reopen the live scanner on top of a restored form.
  scanning.value = false
  autoOpenedScan.value = false
  if (typeof saved.currentStep === 'number') currentStep.value = saved.currentStep
  if (saved.form) form.value = { ...form.value, ...saved.form }
  ocrFailedOnce.value = !!saved.ocrFailedOnce
  manualIngredientsMode.value = !!saved.manualIngredientsMode
  scannedOnce.value = !!saved.scannedOnce
  rawChineseOcr.value = saved.rawChineseOcr || ''
  try {
    if (saved.frontUri) await applyFrontPhoto(saved.frontUri)
    if (saved.backUri) await applyBackPhoto(saved.backUri)
    if (restore.photoUri) {
      if (restore.draft.target === 'front') await applyFrontPhoto(restore.photoUri)
      else if (restore.draft.target === 'back') await applyBackPhoto(restore.photoUri)
      else if (restore.draft.target === 'ingredients') await applyIngredientsPhoto(restore.photoUri)
    }
  } catch (err) {
    console.warn('Could not restore photo after camera session:', err)
    setError(t('addProduct.cameraError') || t('ui.addProduct.failedToCaptureImage'))
  }
}

async function scanIngredientsWithCamera() {
  try {
    const image = await getPhotoWithDraft('ingredients', {
      quality: 90,
      allowEditing: false,
      resultType: CameraResultType.Uri,
      source: CameraSource.Camera,
      direction: CameraDirection.Rear,
    })
    await applyIngredientsPhoto(image.webPath!)
  } catch (err: any) {
    if (err?.message?.includes('cancel') || String(err).includes('cancel') || String(err).includes('cancelled')) {
      console.log('📷 Camera capture was cancelled by the user.');
      return;
    }
    console.error('❌ Camera capture failed:', err);
    setError(t('addProduct.cameraError') || t('ui.addProduct.failedToCaptureImage'));
  }
}

function scanIngredientsFromGallery() {
  const input = document.createElement("input")
  input.type = "file"
  input.accept = "image/*"
  input.onchange = (e: Event) => {
    const target = e.target as HTMLInputElement
    if (target.files && target.files[0]) {
      originalFile.value = target.files[0]
      ActivityLogService.log('add_product_ocr_start', { method: 'gallery' })
      openCropper(target.files[0])
    }
  }
  input.click()
}

// refs moved to top

// Live scanning itself (native transparent-camera trick + web html5-qrcode)
// lives in BarcodeScanOverlay.vue / useLiveBarcodeScanner — this view just
// opens/closes it and reacts to what it reports.
function startBarcodeScan() {
  if (scanning.value) {
    // 🛑 Already open → close it. Remember this was a deliberate stop so
    // re-entering the view (e.g. switching tabs and back) doesn't silently
    // reopen the camera on the user again.
    userStoppedScanner.value = true
    scanning.value = false
    return
  }
  // A manual (re)open via the "Camera" button, not the instant auto-open —
  // closing this one with X should just return to this step, not leave the page.
  autoOpenedScan.value = false
  scanning.value = true
}

async function onBarcodeOverlayDetected(scannedBarcode: string) {
  autoOpenedScan.value = false
  scanning.value = false
  // Force Vue reactivity: clear first, then set after nextTick (the watcher
  // that validates the barcode only fires on an actual value change).
  form.value.barcode = ''
  await nextTick()
  form.value.barcode = scannedBarcode
  scannedOnce.value = true
}

// X pressed on the overlay. If this was the instant auto-opened scan (see
// `scanning`'s initial value), the user never asked to be on Add Product's
// manual-entry step at all — leave the page entirely, back to Search.
// Otherwise (they reopened the camera themselves), just fall back to the
// Barcode step they were already on.
function onBarcodeOverlayClose() {
  if (autoOpenedScan.value) {
    scanning.value = false
    router.back()
    return
  }
  userStoppedScanner.value = true
  scanning.value = false
}

function onBarcodeOverlayError(msg: string) {
  autoOpenedScan.value = false
  scanning.value = false
  setError(msg)
}

// "Manual Entry" tapped on the live scan overlay itself — close the camera
// and drop the user onto the barcode input already on the Barcode step.
async function onBarcodeOverlayManualEntry() {
  autoOpenedScan.value = false
  userStoppedScanner.value = true
  scanning.value = false
  await nextTick()
  barcodeInput.value?.$el?.setFocus?.()
}

// "Upload from Gallery" tapped on the live scan overlay — close the camera
// first (scanBarcodeFromGallery bails out early while scanning is still true)
// then hand off to the same gallery picker the Barcode step button uses.
async function onBarcodeOverlayGallery() {
  autoOpenedScan.value = false
  userStoppedScanner.value = true
  scanning.value = false
  await nextTick()
  await scanBarcodeFromGallery()
}

const scanningFromGallery = ref(false)

async function scanBarcodeFromGallery() {
  if (scanningFromGallery.value || scanning.value) return
  scanningFromGallery.value = true

  try {
    const scannedBarcode = await pickAndDecodeBarcodeFromGallery()

    if (scannedBarcode) {
      await Haptics.impact({ style: ImpactStyle.Medium })
      form.value.barcode = ''
      await nextTick()
      form.value.barcode = scannedBarcode
      scannedOnce.value = true
    } else {
      setError(t('addProduct.noBarcodeInImage') || 'No barcode found in that image.')
    }
  } catch (err: any) {
    console.error('❌ Gallery barcode scan failed:', err)
    setError(err.message || t('addProduct.cameraError') || 'Failed to read the selected image.')
  } finally {
    scanningFromGallery.value = false
  }
}

const isUnmounted = false
onUnmounted(() => {
  // BarcodeScanOverlay (v-if="scanning") stops its own camera in its own
  // onUnmounted when this view tears down — nothing to do here for it.
  if (cropperSrc.value) URL.revokeObjectURL(cropperSrc.value)
  if (croppedPreviewUrl.value) URL.revokeObjectURL(croppedPreviewUrl.value)
  if (ingredientsInputDebounce) clearTimeout(ingredientsInputDebounce)
})

async function takeFrontPicture() {
  if (isUnmounted) return;
  try {
    const image = await getPhotoWithDraft('front', {
      quality: 90,
      allowEditing: false,
      resultType: CameraResultType.Uri,
      source: CameraSource.Camera,
      direction: CameraDirection.Rear   // 👈 force front camera
    });

    if (isUnmounted) return;
    await applyFrontPhoto(image.webPath || '');

  } catch (error: any) {
    if (error?.message?.includes('cancel') || String(error).includes('cancel') || String(error).includes('cancelled')) {
      console.log('📷 Front photo capture was cancelled by the user.');
      return;
    }
    console.error('Error taking front photo:', error);
    setError('❌ Failed to capture front image.');
  }
}

async function takeBackPicture() {
  if (isUnmounted) return;
  try {
    const image = await getPhotoWithDraft('back', {
      quality: 90,
      allowEditing: false,
      resultType: CameraResultType.Uri,
      source: CameraSource.Camera,
      direction: CameraDirection.Rear   // 👈 force back camera
    });

    if (isUnmounted) return;
    await applyBackPhoto(image.webPath || '');

  } catch (error: any) {
    if (error?.message?.includes('cancel') || String(error).includes('cancel') || String(error).includes('cancelled')) {
      console.log('📷 Back photo capture was cancelled by the user.');
      return;
    }
    console.error('Error taking back photo:', error);
    setError('❌ Failed to capture back image.');
  }
}

function uploadFrontFromGallery() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/*';
  input.onchange = (event: Event) => {
    const target = event.target as HTMLInputElement;
    if (target.files && target.files[0]) {
      const file = target.files[0];

      const reader = new FileReader();
      reader.onload = async () => {
        frontPreview.value = reader.result as string;
        frontFile.value = await resizeImage(reader.result as string);
        originalFrontPreview.value = frontPreview.value;
        originalFrontFile.value = frontFile.value;
      };
      reader.readAsDataURL(file);
    }
  };
  input.click();
}

function uploadBackFromGallery() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/*';
  input.onchange = (event: Event) => {
    const target = event.target as HTMLInputElement;
    if (target.files && target.files[0]) {
      const file = target.files[0];

      const reader = new FileReader();
      reader.onload = async () => {
        backPreview.value = reader.result as string;
        backFile.value = await resizeImage(reader.result as string);
        originalBackPreview.value = backPreview.value;
        originalBackFile.value = backFile.value;
      };
      reader.readAsDataURL(file);
    }
  };
  input.click();
}

function applyQuickDescription(text: string) {
  form.value.description = text;
}

// Contributor submissions often arrive as ALL CAPS (scanned off packaging) or
// all lowercase. Title-cases each word while leaving acronyms like "MSG" or
// "E621" alone, so users don't have to retype them by hand.
function toTitleCase(text: string): string {
  // If the whole string is shouted in caps (e.g. "UNKOWN PRODUCT"), there's no
  // acronym to protect — title-case every word. Only preserve individual
  // all-caps words (like "MSG" or "E621") when they sit inside otherwise
  // mixed-case text, where they're more likely deliberate acronyms.
  const letters = text.replace(/[^A-Za-zÀ-ÖØ-öø-ÿ]/g, '')
  const isAllCaps = letters.length > 1 && letters === letters.toUpperCase()

  return text.replace(/[A-Za-zÀ-ÖØ-öø-ÿ0-9]+(?:['’][A-Za-z]+)?/g, (word) => {
    if (!isAllCaps && word.length > 1 && word === word.toUpperCase() && /[A-Z]/.test(word)) {
      return word
    }
    return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()
  })
}

function fixNameCasing() {
  if (!form.value.name) return
  form.value.name = toTitleCase(form.value.name)
}

function fixIngredientsCasing() {
  if (!form.value.ingredients) return
  form.value.ingredients = toTitleCase(form.value.ingredients)
}

/* ---------------- Status / description consistency check ----------------
   Cheap, synchronous, no API call — the description often gets set via the
   quick-insert chips above, but if the status is changed later without
   re-applying a chip (or a custom description is typed), the two can
   silently drift apart, e.g. status "Muslim-friendly" with a leftover
   'Syubhah ingredients found.' description. Flags only an explicit
   contradiction (a DIFFERENT status's keyword appearing in the text), never
   a bare absence of confirmation, to avoid nagging on legitimate custom text. */
type StatusKey = 'Halal' | 'Muslim-friendly' | 'Syubhah' | 'Haram'

const STATUS_KEYWORD_PATTERNS: Record<StatusKey, RegExp> = {
  'Halal': /\bhalal\b/i,
  'Muslim-friendly': /muslim[\s-]?friendly/i,
  'Syubhah': /\bsyubhah\b/i,
  'Haram': /\bharam\b/i,
}

const STATUS_TO_QUICK_KEY: Record<StatusKey, keyof typeof quickDescriptions> = {
  'Halal': 'halal',
  'Muslim-friendly': 'muslimFriendly',
  'Syubhah': 'syubhah',
  'Haram': 'haram',
}

const descriptionStatusConflicts = computed<StatusKey[]>(() => {
  const status = form.value.status as StatusKey | undefined
  const description = form.value.description as string | undefined
  if (!status || !description?.trim() || !(status in STATUS_KEYWORD_PATTERNS)) return []
  return (Object.keys(STATUS_KEYWORD_PATTERNS) as StatusKey[])
    .filter(key => key !== status && STATUS_KEYWORD_PATTERNS[key].test(description))
})

function fixDescriptionToMatchStatus() {
  const status = form.value.status as StatusKey | undefined
  if (!status || !(status in STATUS_TO_QUICK_KEY)) return
  applyQuickDescription(quickDescriptions[STATUS_TO_QUICK_KEY[status]])
}

/** Offline check for barcode format and checksum (used at validation & submit time) */

async function saveProductStores(
    productId: string,
    storeIds: string[],
    userId: string
) {
  try {
    if (storeIds.length > 0) {
      const links = storeIds.map(storeId => ({
        product_id: productId,
        store_id: storeId,   // already string
        added_by: userId,
      }))

      const { error: upsertError } = await supabase
          .from("product_stores")
          .upsert(links, { onConflict: "product_id,store_id" })

      if (upsertError) throw upsertError

      const { error: deleteError } = await supabase
          .from("product_stores")
          .delete()
          .eq("product_id", productId)
          .not("store_id", "in", `(${storeIds.join(",")})`)

      if (deleteError) throw deleteError
    } else {
      await supabase
          .from("product_stores")
          .delete()
          .eq("product_id", productId)
    }

    console.log("✅ Stores synced safely:", storeIds)
  } catch (err) {
    console.error("❌ Failed to save product_stores:", err)
    throw err
  }
}



async function handleConfirmCrop() {
  try {
    closedMidScan.value = false
    scanSucceeded.value = false
    peekTouched.value = false
    // Never draw the previous photo's text marks over the new one
    ocrWords.value = []
    ocrImageWidth.value = 0
    ocrImageHeight.value = 0

    await fetchRandomReflection()
    const reflectionStart = Date.now()

    await confirmCrop({ keepOverlay: true })

    // 🕊 Ensure reflection shown minimum time
    const reflectionElapsed = Date.now() - reflectionStart
    const minReflectionTime = calculateReadingTime(loadingReflection.value?.text_en || '')

    if (reflectionElapsed < minReflectionTime) {
      await new Promise(r => setTimeout(r, minReflectionTime - reflectionElapsed))
    }

    // 🛡️ A real back photo may have been captured even when no ingredients
    // list could actually be read from it (e.g. a screenshot, or the wrong
    // side of the package) — the pipeline leaves both text fields empty in
    // that case. Don't let that silently pass as a successful scan.
    if (!ingredientsText.value?.trim() && !ingredientsTextZh.value?.trim()) {
      ocrFailedOnce.value = true
      ActivityLogService.log('add_product_ocr_failed', { barcode: form.value.barcode, reason: 'no_ingredients_detected' })
      setError(t('addProduct.noIngredientsDetected') || t('ui.addProduct.couldnTDetectAnIngredientsList'))
      return
    }

    // Cover the screen in the verdict colour, then swap to the results underneath
    await playVerdictTransition(autoStatus.value)
    closeScanOverlay(true)
    scanSucceeded.value = true
    await nextTick()
    contentRef.value?.$el.scrollToTop(0)
  } catch (err: any) {
    ocrFailedOnce.value = true
    ActivityLogService.log('add_product_ocr_failed', { barcode: form.value.barcode, reason: 'error', error_message: err?.message })
    setError(err.message || 'OCR failed')
  } finally {
    // Safety net: never leave the overlay stuck open
    closeScanOverlay(true)
  }
}

async function handleSubmit() {
  loading.value = true
  errorMsg.value = ''
  showErrorToast.value = false

  try {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
      setError(t('ui.addProduct.youMustBeLoggedInTo'))
      loading.value = false
      return
    }

    // fetch role from profiles table
    const { data: profile } = await supabase
        .from('user_roles')  // or 'profiles'
        .select('role')
        .eq('user_id', user.id)
        .single()

    setUserRole(user.id, profile?.role || 'user')

    const {
      barcode
    } = form.value

    if (limitPass.value && barcode !== limitPass.value) return setError(t('ui.addProduct.youHaveReachedYourDailyLimit'))

    if (!isValidBarcodeFormat(form.value.barcode)) {
      setError(t('ui.addProduct.invalidBarcodeFormat'));
      loading.value = false;
      return;
    }

    if (!form.value.name.trim()) return setError(t('ui.addProduct.productNameIsRequired'))
    if (!form.value.status) return setError(t('ui.addProduct.productStatusIsRequired'))
    if (!form.value.ingredients.trim()) return setError(t('ui.addProduct.ingredientsAreRequired'))
    if (!form.value.product_category_id) return setError(t('ui.addProduct.productCategoryIsRequired'))
    if (!form.value.description.trim()) return setError(t('ui.addProduct.descriptionIsRequired'))

    if (!props.editProduct && !frontFile.value) return setError(t('ui.addProduct.frontImageIsRequired'))
    if (!props.editProduct && !manualIngredientsMode.value && !backFile.value) return setError(t('ui.addProduct.backImageIsRequired'))

    const { store_ids, ...productData } = form.value
    // Only keep the free-text store name when "Other Stores" is the selection
    const otherStoreName = store_ids.includes(OTHER_STORES_ID_UI)
      ? form.value.other_store_name.trim().slice(0, 100)
      : ''
    productData.other_store_name = otherStoreName || (null as unknown as string)

    let frontUrl = props.editProduct?.photo_front_url || ''
    let backUrl  = props.editProduct?.photo_back_url || ''

    // Perceptual hash of the front photo, for the admin review queue's
    // duplicate detector (find_similar_products). Only computed when a new
    // front photo is actually being uploaded — an edit that doesn't touch
    // the photo leaves the existing stored hash untouched. Best-effort: a
    // hashing failure shouldn't block the submission.
    let imageHash: string | undefined
    if (frontFile.value) {
      try {
        imageHash = await computeImageHash(frontFile.value)
      } catch (err) {
        console.warn('⚠️ Failed to compute image hash:', err)
      }
    }

    if (frontFile.value) {
      const {
        error
      } = await supabase.storage
          .from('product-images')
          .upload(`${barcode}/front.jpg`, frontFile.value, {
            upsert: true
          })

      if (error) {
        setError(t('ui.addProduct.failedToUploadFrontImage'));
        return;
      }

      const {
        data: publicUrl
      } = supabase.storage
          .from('product-images')
          .getPublicUrl(`${barcode}/front.jpg`)

      frontUrl = `${publicUrl.publicUrl.split('?')[0]}?v=${Date.now()}`
      console.log('Front image uploaded:', frontUrl)
      await uploadProductFrontThumb(barcode, frontFile.value)
    }

    if (backFile.value) {
      const {
        error
      } = await supabase.storage
          .from('product-images')
          .upload(`${barcode}/back.jpg`, backFile.value, {
            upsert: true
          })

      if (error) {
        setError(t('ui.addProduct.failedToUploadBackImage'));
        return;
      }

      const {
        data: publicUrl
      } = supabase.storage
          .from('product-images')
          .getPublicUrl(`${barcode}/back.jpg`)

      backUrl = `${publicUrl.publicUrl.split('?')[0]}?v=${Date.now()}`
      console.log('Back image uploaded:', backUrl)
    }

    // --- 🔹 Update vs. Create ---
    if (props.editProduct) {
      // Admins control the published state via the toggle; non-admin edits
      // always go back to unapproved and require a fresh review.
      const finalApproved = isAdmin.value ? form.value.approved : false
      // Only stamp approved_at when this edit newly publishes the product —
      // keep the original timestamp if it was already approved, so editing a
      // live product doesn't make it reappear as "new" in notifications.
      const finalApprovedAt = finalApproved
        ? (props.editProduct.approved ? props.editProduct.approved_at : new Date().toISOString())
        : null

      // UPDATE product
      await saveProductEdit(props.editProduct.id, {
        ...productData,
        photo_front_url: frontUrl,
        photo_back_url: backUrl,
        ...(imageHash !== undefined ? { image_hash: imageHash } : {}),
        updated_at: new Date().toISOString(),
        updated_by: user.id,
        approved: finalApproved,
        approved_by: finalApproved ? user.id : null,
        approved_at: finalApprovedAt,
        is_rejected: false,
        rejection_reason: null
      })

      // 🟢 Always replace stores
      await saveProductStores(
          props.editProduct.id,
          store_ids,  // 👈 convert string[] → number[]
          user.id
      )

      toastMessage.value = t('ui.addProduct.productUpdatedSuccessfully')

      await notifyEvent(
          "update_product",
          "✏️ Product Updated",
          `${form.value.name} (${form.value.status})\nBarcode: ${form.value.barcode}`,
          frontUrl || backUrl,
          {
            barcode: form.value.barcode,
            status: form.value.status,
            isNative: true, // 👈 important for mobile deep link
          }
      );

      emit("updated")
    } else {
      // CREATE
      const { data: newProduct, error: insertError } = await supabase
          .from("products")
          .insert([{
            ...productData,
            barcode,
            photo_front_url: frontUrl,
            photo_back_url: backUrl,
            image_hash: imageHash ?? null,
            added_by: user.id,
            // Every new product waits for review, admins' own included (the DB enforces it too).
            approved: false,
            created_at: new Date().toISOString(),
          }])
          .select("id")
          .single()

      if (insertError || !newProduct) {
        throw insertError || new Error("❌ Failed to create product, no data returned")
      }

      // 🟢 Insert stores fresh
      await saveProductStores(newProduct.id, store_ids, user.id)

      // 🎁 Award scan bonus quota for contributing a product
      await awardScanBonus(1);

      toastMessage.value = t('ui.addProduct.productSubmittedAndAwaitingApproval')

      const userEmail = user?.email || 'Unknown'
      const userName = user?.user_metadata?.name || user?.user_metadata?.full_name || 'Unknown'

      // 🔔 Notify Discord and push to Admin accounts; the public announcement goes out on approval
      await notifyEvent(
          "product_needs_review",
          "🔍 Product Needs Review",
          `${form.value.name} (${form.value.status})\nBarcode: ${form.value.barcode}\nSubmitted by: ${userName} (${userEmail})\nAwaiting approval.`,
          frontUrl || backUrl,
          {
            barcode: form.value.barcode,
            status: form.value.status,
            isNative: true,
            added_by: userEmail,
            user_id: user?.id,
            target_role: 'admin'
          },
          ['discord', 'onesignal']
      );

      // ✅ Log first, reset after
      await ActivityLogService.log("add_product_success", {
        barcode: barcode,
        name: productData.name,
        status: productData.status
      })

      // reset form
      form.value = { barcode: '', name: '', status: 'Muslim-friendly',
        product_category_id: null, ingredients: '', description: '', store_ids: [], other_store_name: '', tags: [], approved: false }
      // Free the photo previews, then clear the label photo and everything read from it
      // (without this the last captured photo and its results stay on screen for the next product).
      for (const url of new Set([frontPreview.value, backPreview.value, originalFrontPreview.value, originalBackPreview.value])) {
        if (url?.startsWith('blob:')) URL.revokeObjectURL(url)
      }
      frontFile.value = null; backFile.value = null
      frontPreview.value = null; backPreview.value = null
      originalFrontFile.value = null; originalBackFile.value = null
      originalFrontPreview.value = null; originalBackPreview.value = null
      originalFile.value = null
      closeCropper()
      resetCropperOcr()
      ingredientHighlights.value = []; barcodeValid.value = null; barcodeMessage.value = ''
      
      // Reset wizard state
      detectedProduct.value = null
      scannedOnce.value = false
      rawChineseOcr.value = ''
      autoStatusApplied.value = false
      userTouchedDescription.value = false
      ocrFailedOnce.value = false
      manualIngredientsMode.value = false
      currentStep.value = STEP_BARCODE
      scrollToTop()

      await awardAndCelebrate("add_product", 10000)
    }

    showToast.value = true

  } catch (err: any) {
    console.error('Submission error:', err)
    ActivityLogService.log('add_product_failed', { barcode: form.value.barcode, error_message: err?.message })
    setError(err.message || t('ui.addProduct.anUnexpectedErrorOccurred'))
  } finally {
    loading.value = false
  }
}
</script>

<style scoped>
.popular-note {
  margin: 0 0 8px;
  border: 1px solid var(--ion-color-carrot);
  box-shadow: none;
}

.popular-note p {
  margin: 4px 0 0;
}

.rejection-banner {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  background: rgba(var(--ion-color-danger-rgb), 0.1);
  border: 1px solid rgba(var(--ion-color-danger-rgb), 0.3);
  border-radius: 12px;
  padding: 12px 14px;
  margin-bottom: 16px;
}

.rejection-banner-icon {
  font-size: 20px;
  color: var(--ion-color-danger);
  flex-shrink: 0;
  margin-top: 2px;
}

.rejection-banner-text strong {
  display: block;
  font-size: 0.9rem;
  color: var(--ion-color-danger);
  margin-bottom: 2px;
}

.rejection-banner-text p {
  margin: 0;
  font-size: 0.85rem;
  color: var(--ion-text-color);
  line-height: 1.4;
}

ion-toast {
  transform: translateY(-55px);
}

ion-item {
  --background: transparent;
}

</style>

<style scoped>
.form-container {
  display: flex;
  flex-direction: column;
  gap: 16px;
  background-color: var(--ion-background-color); /* Base background for form content */
  padding-bottom: 32px;
}

.details-wizard-step {
  padding-top: 8px;
}

.form-section {
  margin-bottom: 8px;
}

.form-section ion-list-header {
  padding-inline-start: 16px;
  min-height: 32px;
  margin-bottom: 4px;
}

.form-section ion-list-header ion-label {
  font-size: 13px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  color: var(--ion-color-medium);
}

.input-card {
  margin: 0 12px;
  border-radius: 16px;
  box-shadow: var(--card-shadow);
  background: var(--ion-card-background, white);
  border: 1px solid var(--ion-color-light-shade);
}

.input-card ion-item {
  --background-active: transparent;
  --ripple-color: transparent;
}

.preview-label {
  display: block;
  font-size: 14px;
  font-weight: 600;
  margin-bottom: 8px;
  color: var(--ion-color-medium);
}

.highlight-image-hint {
  margin: 6px 0 0;
  font-size: 12px;
  color: var(--ion-color-medium);
}

.preview-container {
  margin-top: 10px;
  position: relative;
  display: inline-block;
}

.large-preview-img {
  max-height: 320px;
  width: auto;
  border-radius: 12px;
  border: 1px solid var(--ion-color-light-shade);
  box-shadow: 0 4px 12px rgba(0,0,0,0.1);
}

.preview-actions-overlay {
  position: absolute;
  top: 8px;
  right: 8px;
  display: flex;
  gap: 8px;
}

.preview-action-btn {
  --padding-start: 8px;
  --padding-end: 8px;
  --border-radius: 20px;
  height: 32px;
  margin: 0;
  box-shadow: 0 2px 8px rgba(0,0,0,0.2);
}



.full-width-select {
  width: 100%;
}

.analysis-indicators {
  margin-top: -8px;
  margin-bottom: 8px;
}

.mini-progress {
  height: 4px;
  border-radius: 2px;
  margin-top: 4px;
}

.analyzing-label {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 6px 0 0;
  font-size: 12px;
  color: var(--ion-color-primary);
}

.highlights-preview {
  background: var(--ion-color-light-tint);
  border-top: 1px solid var(--ion-color-light-shade);
}

.compact-chip {
  height: 24px;
  font-size: 11px;
  font-weight: 600;
  margin: 2px;
}

.toggle-friendly-btn {
  --padding-start: 0;
  font-size: 12px;
  height: 24px;
}

.friendly-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 4px;
}

.accordion-header {
  --background: transparent;
  font-size: 14px;
}

.raw-ocr-text {
  display: block;
  font-family: monospace;
  font-size: 12px;
  background: var(--ion-color-light);
  padding: 12px;
  border-radius: 8px;
  word-break: break-all;
  max-height: 120px;
  overflow-y: auto;
  color: var(--ion-color-medium);
}

.quick-scroll-container {
  display: flex;
  overflow-x: auto;
  gap: 8px;
  padding-bottom: 8px;
  -webkit-overflow-scrolling: touch;
  scrollbar-width: none; /* Firefox */
}

.quick-scroll-container::-webkit-scrollbar {
  display: none; /* Chrome/Safari */
}

.quick-btn {
  flex-shrink: 0;
  --border-radius: 8px;
  font-size: 11px;
  margin: 0;
}

.fix-case-under {
  display: flex;
  align-items: center;
  gap: 4px;
  width: fit-content;
  margin: 4px 16px 8px auto;
  padding: 0;
  border: none;
  background: none;
  font: inherit;
  font-size: 12px;
  font-weight: 700;
  color: var(--ion-color-carrot, var(--ion-color-primary));
  cursor: pointer;
}

.fix-case-under ion-icon {
  font-size: 14px;
}

/* Status/description mismatch banner — advisory-styled but reflects a hard
   contradiction, not a tiered match/close/mismatch score. */
.ocr-check-banner {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px 12px;
  border-radius: 12px;
  font-size: 13px;
  margin-top: 8px;
  margin-bottom: 12px;
  border: 1px solid var(--ion-color-medium);
  background: rgba(var(--ion-color-medium-rgb), 0.08);
  color: var(--ion-color-medium-shade);
}

.ocr-check-banner--mismatch {
  border-color: var(--ion-color-danger);
  background: rgba(var(--ion-color-danger-rgb), 0.08);
  color: var(--ion-color-danger-shade);
}

.ocr-check-banner-header {
  display: flex;
  align-items: center;
  gap: 6px;
}

.ocr-check-banner-header span {
  flex-grow: 1;
}

.photo-grid {
  display: flex;
  gap: 12px;
  padding: 0 12px;
}

.photo-card {
  flex: 1;
  margin: 0;
  border-radius: 16px;
  border: 1px dashed var(--ion-color-medium-shade);
  background: var(--ion-item-background, var(--card-bg, #fff));
  color: var(--ion-text-color, #000);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  transition: all 0.2s ease;
}

.photo-card.has-photo {
  border-style: solid;
  border-color: var(--ion-color-carrot-tint);
}

.photo-card-header {
  display: flex;
  justify-content: center;
  align-items: center;
  padding: 10px 12px;
  background: var(--ion-background-color, rgba(244, 245, 248, 0.7));
  border-bottom: 1px solid var(--ion-item-border-color, rgba(0, 0, 0, 0.05));
}

.photo-title {
  font-size: 13px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  color: var(--ion-text-color, var(--ion-color-dark));
  margin: 0;
}

.placeholder-actions {
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 100%;
  padding: 0 16px;
}

.placeholder-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  width: 100%;
  height: 38px;
  border-radius: 12px;
  border: 1px solid var(--ion-item-border-color, rgba(0, 0, 0, 0.12));
  background: var(--ion-item-background, var(--card-inner-bg, #fff));
  color: var(--ion-text-color, #222);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s ease;
  box-shadow: 0 2px 6px rgba(0,0,0,0.03);
}

.placeholder-btn:hover {
  background: var(--ion-background-color, #eee);
  border-color: var(--ion-color-carrot);
  color: var(--ion-color-carrot);
  transform: translateY(-1px);
}

.photo-preview-wrap {
  position: relative;
  height: 180px;
  width: 100%;
  overflow: hidden;
}

.photo-controls {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px 10px;
  background: var(--ion-background-color, #f8f9fa);
  border-top: 1px solid var(--ion-item-border-color, rgba(0, 0, 0, 0.05));
}

.control-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  width: 100%;
  height: 34px;
  border-radius: 10px;
  border: none;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.2s ease;
}

.ai-progress-container {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  width: 100%;
  padding: 0 8px;
  gap: 3px;
}

.ai-progress-text {
  font-size: 11px;
  font-weight: 700;
  color: white;
  text-shadow: 0 1px 2px rgba(0,0,0,0.2);
}

.ai-bar {
  --background: rgba(255, 255, 255, 0.3);
  --progress-background: white;
  height: 4px;
  border-radius: 4px;
  width: 100%;
}

.control-btn.ai-btn {
  background: var(--ion-color-carrot, #ff6b00);
  color: white;
  box-shadow: 0 2px 8px rgba(255, 107, 0, 0.3);
}

.control-btn.ai-btn:hover {
  filter: brightness(1.1);
}

.control-row {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
}

.control-sub-btn {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  height: 32px;
  border-radius: 8px;
  border: 1px solid var(--ion-item-border-color, rgba(0, 0, 0, 0.12));
  background: var(--ion-item-background, var(--card-inner-bg, #fff));
  color: var(--ion-text-color, #222);
  font-size: 16px;
  cursor: pointer;
  transition: all 0.2s ease;
}

.control-sub-btn:hover {
  background: var(--ion-background-color, #eee);
}

.control-sub-btn.danger {
  color: var(--ion-color-danger, #ef4444);
  background: rgba(239, 68, 68, 0.15);
  border-color: rgba(239, 68, 68, 0.3);
}

.control-sub-btn.danger:hover {
  background: var(--ion-color-danger, #ef4444);
  color: white;
}

.control-sub-btn.warning {
  color: var(--ion-color-warning, #f59e0b);
  background: rgba(245, 158, 11, 0.15);
  border-color: rgba(245, 158, 11, 0.3);
}

.control-sub-btn.warning:hover {
  background: var(--ion-color-warning, #f59e0b);
  color: white;
}

.btn-spinner {
  width: 18px;
  height: 18px;
  color: inherit;
}

.thumbnail-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.photo-placeholder {
  height: 160px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.detected-product {
  --background: var(--ion-color-light);
  margin: 12px 16px;
  border-radius: 12px;
  border: 1px solid var(--ion-color-carrot-tint);
}

/* 🟢 Step Indicator */
ion-header {
  overflow: visible;
}

#step-indicator {
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding: 12px 16px 16px;
  background: var(--ion-background-color);
  border-bottom: 1px solid var(--ion-color-light);
}

.step-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
}

.step-item.active .step-label {
  color: var(--ion-color-carrot);
  font-weight: 600;
}

.step-dot {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: var(--ion-color-light);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 16px;
  color: var(--ion-color-medium);
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
}

.step-item.active .step-dot {
  background: var(--ion-color-carrot);
  color: white;
  box-shadow: 0 4px 12px rgba(216, 98, 13, 0.3);
  transform: scale(1.1);
}

.step-label {
  font-size: 11px;
  color: var(--ion-color-medium);
  text-transform: uppercase;
  letter-spacing: 0.5px;
  white-space: nowrap;
}

.step-line {
  height: 2px;
  width: 32px;
  background: var(--ion-color-light);
  margin: 16px 2px 0;
  transition: background 0.3s ease;
}

.step-line.active {
  background: var(--ion-color-carrot);
}

.barcode-valid {
  --border-color: var(--ion-color-success) !important;
}

.barcode-invalid {
  --border-color: var(--ion-color-danger) !important;
}

.quick-scroll-container {
  display: flex;
  overflow-x: auto;
  gap: 8px;
  padding-bottom: 8px;
}

.quick-scroll-container::-webkit-scrollbar {
  display: none;
}

ion-toast {
  transform: translateY(-55px);
}

ion-item {
  --background: transparent;
}

ion-content::part(scroll) {
  padding-bottom: 100px;
}

.keyboard-open ion-footer {
  margin-bottom: 300px;
}

/* 🛠️ Smart Cropping Ratios */
.ratio-toolbar {
  display: flex;
  justify-content: center; /* 🎯 Center buttons */
  gap: 8px;
  overflow-x: auto;
  padding-top: 12px;
  padding-bottom: 8px;
  scrollbar-width: none;
  background: var(--ion-background-color);
}
.ratio-toolbar::-webkit-scrollbar {
  display: none;
}
.ratio-btn {
  --padding-start: 12px;
  --padding-end: 12px;
  --border-radius: 20px;
  height: 32px;
  font-size: 13px;
  margin: 0;
  flex-shrink: 0;
  text-transform: none;
}

/* Mandatory height for vue-advanced-cropper to function */
.cropper {
  height: 60vh;
  width: 100%;
  background: #000;
  touch-action: none; /* 🚫 Prevent browser scroll interference */
}

/* 🔒 Lock scrolling when cropper is open */
.modal-no-scroll {
  --overflow: hidden;
}

.fullscreen-swiper {
  width: 100%;
  height: 100%;
  background: black;
}

.fullscreen-swiper img {
  width: 100%;
  height: auto;
  max-height: 100%;
  object-fit: contain;
}

/* Full-screen results on the ingredients step */
.form-container.immersive {
  margin: 0;
  padding: 0;
}
.results-sheet {
  position: relative;
  z-index: 2;
  display: flex;
  flex-direction: column;
  margin-top: -24px;
  padding: 20px 16px 24px;
  background: var(--ion-background-color);
  border-radius: var(--radius-xl, 24px) var(--radius-xl, 24px) 0 0;
}
/* The captured back photo comes after the status and ingredients */
.results-peek {
  display: flow-root;
}
.results-name {
  margin: 12px 0 8px;
  font-size: 22px;
  font-weight: 700;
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
.retake-btn {
  position: absolute;
  z-index: 2;
  left: 16px;
  bottom: 64px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 14px;
  border: 0;
  border-radius: 999px;
  background: var(--ion-color-carrot);
  color: var(--ion-color-carrot-contrast);
  font-size: 13px;
  font-weight: 700;
}
.back-thumb {
  position: absolute;
  z-index: 2;
  right: 16px;
  bottom: 112px;
  width: 70px;
  height: 96px;
  padding: 0;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 2px solid #fff;
  border-radius: 10px;
  background: #222;
  color: #fff;
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.5);
}
.back-thumb.empty {
  border-style: dashed;
}
.back-thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.back-thumb > ion-icon {
  font-size: 24px;
  margin-bottom: 20px;
}
.back-thumb span {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  padding: 3px 2px;
  background: rgba(0, 0, 0, 0.65);
  font-size: 9px;
  font-weight: 700;
  line-height: 1.2;
}
.results-nav-row {
  display: flex;
  gap: 8px;
  padding: 4px 16px;
}
.results-nav-row ion-button {
  flex: 1;
}
</style>

