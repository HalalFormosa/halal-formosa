<template>
  <!-- Full-bleed hero: a blurred copy of the photo runs up behind the transparent
       header and fills the space around it. The photo itself starts below the
       header so no ingredient line is hidden. -->
  <div
      class="results-hero"
      :style="height ? { height: `calc(${height}px - var(--ion-safe-area-bottom, 0px))` } : undefined"
  >
    <div class="results-hero-bg" :style="{ backgroundImage: `url(${src})` }"></div>
    <div class="results-hero-inner">
      <IngredientHighlightImage
          :src="src"
          :ocr-image-width="ocrImageWidth"
          :ocr-image-height="ocrImageHeight"
          :highlights="highlights"
          zoomable
          fill
          expandable
          :expand-label="$t('scanIngredients.scan.viewFullscreen')"
          @expand="$emit('expand')"
      />
    </div>
    <p class="results-hero-hint">🔍 {{ $t('scanIngredients.scan.tapForFullscreen') }}</p>
    <slot />
  </div>
</template>

<script setup lang="ts">
import IngredientHighlightImage from '@/components/scan/IngredientHighlightImage.vue'
import type { IngredientHighlight } from '@/types/Ingredient'

defineProps<{
  src: string
  ocrImageWidth: number
  ocrImageHeight: number
  highlights: IngredientHighlight[]
  /** Measured by useImmersiveResults */
  height?: number
}>()
defineEmits<{ expand: [] }>()
</script>

<style scoped>
.results-hero {
  --sheet-overlap: 24px;
  position: relative;
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  /* Used until the height is measured */
  height: 62vh;
  overflow: hidden;
  background: #111;
  /* Keeps the photo clear of the header above and the sheet below */
  padding: var(--results-header-height, calc(var(--ion-safe-area-top, 0px) + 56px)) 0 var(--sheet-overlap);
}

.results-hero-hint {
  position: relative;
  z-index: 1;
  margin: 0;
  padding: 6px 12px;
  text-align: center;
  font-size: 12px;
  color: #fff;
}

.results-hero-bg {
  position: absolute;
  inset: -24px;
  background-size: cover;
  background-position: center;
  filter: blur(22px) brightness(0.55);
  transform: scale(1.1);
}

.results-hero-inner {
  position: relative;
  z-index: 1;
  flex: 1;
  min-height: 0;
}
</style>
