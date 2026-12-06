<template>
  <!-- Fullscreen photo, with the same highlights, pinch and double-tap -->
  <ion-modal class="photo-viewer" :is-open="isOpen" @didDismiss="$emit('close')">
    <!-- A native ad banner draws above the web view, so start below its slot -->
    <div class="photo-viewer-body" :style="{ '--viewer-ad-height': adHeight }">
      <IngredientHighlightImage
          v-if="src"
          :src="src"
          :ocr-image-width="ocrImageWidth"
          :ocr-image-height="ocrImageHeight"
          :highlights="highlights"
          zoomable
          fill
      />
      <button type="button" class="photo-viewer-close" :aria-label="$t('scanIngredients.scan.closeFullscreen')" @click="$emit('close')">
        <ion-icon :icon="closeOutline" />
      </button>
    </div>
  </ion-modal>
</template>

<script setup lang="ts">
import { IonIcon, IonModal } from '@ionic/vue'
import { closeOutline } from 'ionicons/icons'
import IngredientHighlightImage from '@/components/scan/IngredientHighlightImage.vue'
import type { IngredientHighlight } from '@/types/Ingredient'

withDefaults(defineProps<{
  isOpen: boolean
  src?: string | null
  ocrImageWidth: number
  ocrImageHeight: number
  highlights: IngredientHighlight[]
  adHeight?: string
}>(), { src: null, adHeight: '0px' })
defineEmits<{ close: [] }>()
</script>

<style scoped>
.photo-viewer {
  --width: 100%;
  --height: 100%;
  --border-radius: 0;
  --background: #000;
}

.photo-viewer-body {
  position: relative;
  box-sizing: border-box;
  height: 100%;
  background: #000;
  padding: calc(var(--ion-safe-area-top, 0px) + var(--viewer-ad-height, 0px) + 72px) 0 var(--ion-safe-area-bottom, 0px);
}

.photo-viewer-close {
  position: absolute;
  top: calc(var(--ion-safe-area-top, 0px) + var(--viewer-ad-height, 0px) + 14px);
  right: 16px;
  width: 46px;
  height: 46px;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 0;
  border-radius: 50%;
  background: var(--ion-color-carrot);
  color: var(--ion-color-carrot-contrast);
  font-size: 26px;
  cursor: pointer;
}
</style>
