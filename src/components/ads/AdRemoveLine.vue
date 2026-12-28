<template>
  <!-- "Remove ads" for the ad network's banner, which draws over the slot above and takes no link of ours.
       It only shows while a real banner is there; a house ad carries its own link. -->
  <div v-if="show" class="ad-remove-line">
    <button type="button" @click="onTap">{{ $t('home.removeAds') }}</button>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Capacitor } from '@capacitor/core'
import { loadedAdSpaceId } from '@/composables/useAdFallback'
import { isAdFree } from '@/composables/useSubscriptionStatus'
import { openRemoveAds } from '@/utils/removeAds'

const props = defineProps<{ spaceId: string }>()
const { t } = useI18n()
const show = computed(() => Capacitor.isNativePlatform() && !isAdFree.value && loadedAdSpaceId.value === props.spaceId)

function onTap() {
  void openRemoveAds('remove_ads_under_banner', t('profile.pro.nativeOnly'))
}
</script>

<style scoped>
/* The space above the link keeps it well clear of the banner, so nobody taps the ad by mistake.
   The status-bar height is added because the banner starts below the status bar. */
.ad-remove-line { display: flex; justify-content: flex-end; padding: 0 12px 2px; margin-top: calc(var(--ion-safe-area-top, 0px) + 4px); }
.ad-remove-line button { height: 22px; padding: 0 10px; border: 1px solid rgba(var(--ion-color-carrot-rgb), 0.6); border-radius: 999px; background: var(--ion-background-color); color: var(--hf-carrot-text); font: inherit; font-size: 11px; font-weight: 700; cursor: pointer; }
</style>
