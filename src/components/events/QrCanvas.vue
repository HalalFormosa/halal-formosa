<template>
  <img v-if="src" :src="src" class="qr" :alt="alt" :width="size" :height="size" data-testid="qr-image" />
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import QRCode from 'qrcode'

const props = withDefaults(defineProps<{ value: string; size?: number; alt?: string }>(), { size: 240, alt: '' })
const src = ref('')

watch(() => props.value, async (v) => {
  if (!v) { src.value = ''; return }
  try {
    // High contrast, quiet zone kept: it is scanned from another phone in a hall, not on paper.
    src.value = await QRCode.toDataURL(v, { width: props.size * 2, margin: 4, errorCorrectionLevel: 'M', color: { dark: '#000000', light: '#ffffff' } })
  } catch (e) {
    console.warn('[events] qr', e)
    src.value = ''
  }
}, { immediate: true })
</script>

<style scoped>
.qr { display: block; border-radius: 12px; background: #fff; max-width: 100%; height: auto; }
</style>
