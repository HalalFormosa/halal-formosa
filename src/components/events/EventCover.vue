<template>
  <img
    v-if="path && failedPath !== path" :src="EventsService.coverUrl(path)" :alt="alt"
    loading="lazy" decoding="async" @error="failedPath = path"
  />
  <slot v-else />
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { EventsService } from '@/services/EventsService'

// Shows an event's uploaded cover, or the slot when there is none or it fails to load.
defineProps<{ path: string | null; alt: string }>()
// keyed by path: Ionic keeps the page alive, so another event's cover must get its own try
const failedPath = ref<string | null>(null)
</script>
