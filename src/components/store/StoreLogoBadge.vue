<template>
  <!-- Says whose photo this is. White behind the logo so dark, transparent logos still show. -->
  <span v-if="src && !broken" class="store-logo-badge">
    <img :src="src" :alt="name || ''" loading="lazy" @error="broken = true" />
  </span>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'

const props = defineProps<{ src?: string | null; name?: string | null }>()
const broken = ref(false)
watch(() => props.src, () => { broken.value = false })
</script>

<style scoped>
.store-logo-badge { position: absolute; left: 8px; bottom: 8px; z-index: 2; width: 40px; height: 40px; border-radius: 50%; overflow: hidden; background: #fff; border: 1px solid rgba(0, 0, 0, 0.12); box-shadow: 0 2px 8px rgba(0, 0, 0, 0.25); pointer-events: none; }
.store-logo-badge img { width: 100%; height: 100%; object-fit: contain; display: block; }
</style>
