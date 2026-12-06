<template>
  <!-- Full-screen overlay shown while a label photo is being read. Shared by
       Scan Ingredients and Add Product. -->
  <div class="ocr-overlay">
    <ScanProgressCard
      ref="cardRef"
      :image-url="imageUrl"
      :progress="progress"
      :words="words"
      :image-width="imageWidth"
      :image-height="imageHeight"
      :ingredients="ingredientNames"
      :known-count="knownCount"
    />

    <div v-if="reflection" class="reflection-box">
      <p v-if="reflection.text_ar" class="reflection-ar">{{ reflection.text_ar }}</p>
      <p class="reflection-en">"{{ reflection.text_en }}"</p>
      <small class="reflection-ref">— {{ reflection.reference }}</small>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import ScanProgressCard from '@/components/scan/ScanProgressCard.vue'
import type { OcrWord } from '@/types/Ingredient'

const props = defineProps<{
  imageUrl?: string | null
  /** 0..1 from the OCR pipeline */
  progress: number
  words?: OcrWord[]
  imageWidth?: number
  imageHeight?: number
  /** Translated ingredient list, split into the names the card drops in one by one */
  ingredientsText?: string
  knownCount?: number
  reflection?: { text_ar?: string | null; text_en?: string | null; reference?: string | null } | null
}>()

const ingredientNames = computed(() =>
  (props.ingredientsText || '')
    .split(/[,;，、]/)
    .map((s: string) => s.replace(/\(.*?\)/g, '').trim())
    .filter((s: string) => s.length > 1 && s.length < 40)
    .slice(0, 30)
)

const cardRef = ref<InstanceType<typeof ScanProgressCard> | null>(null)

/** Resolves once the scan animation has played out (see ScanProgressCard). */
defineExpose({ whenDone: () => cardRef.value?.whenDone() ?? Promise.resolve() })
</script>

<style scoped>
/* 🔹 OCR Loading Overlay */
.ocr-overlay {
  position: absolute;
  inset: 0;
  background: rgba(var(--ion-background-color-rgb, 247, 247, 248), 0.94);
  backdrop-filter: blur(10px);
  z-index: 9999;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  padding: 20px;
  overflow-y: auto;
  color: var(--ion-text-color);
  text-align: center;
}

.reflection-box {
  margin-top: 24px;
  max-width: 300px;
}

.reflection-ar {
  font-size: 20px;
  font-weight: 700;
  margin-bottom: 12px;
  line-height: 1.4;
}

.reflection-en {
  font-size: 15px;
  font-style: italic;
  line-height: 1.5;
  opacity: 0.9;
}

.reflection-ref {
  display: block;
  margin-top: 8px;
  font-size: 12px;
  opacity: 0.6;
}
</style>
