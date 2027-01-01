<template>
  <s v-if="was" class="original-price">
    <span class="sr-only">{{ $t('store.originalPrice') }} </span>{{ $t('store.twd') }}{{ was.toLocaleString() }}
  </s>
</template>

<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{ product: { price?: number | string | null; original_price?: number | string | null } }>()

/** Only a real discount is shown: the original price must be higher than what the buyer pays. */
const was = computed(() => {
  const original = Number(props.product.original_price)
  return original > Number(props.product.price) ? original : 0
})
</script>

<style scoped>
.original-price { display: block; font-size: 0.8rem; line-height: 1.2; color: var(--ion-color-medium); }
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
</style>
