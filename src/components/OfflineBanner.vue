<template>
  <transition name="offline-bar-slide">
    <div v-if="isOffline" class="offline-banner" role="status" aria-live="polite">
      <ion-icon :icon="cloudOfflineOutline" class="offline-banner-icon" />
      <span class="offline-banner-text">{{ $t('common.offlineMessage') }}</span>
    </div>
  </transition>
</template>

<script setup lang="ts">
import { IonIcon } from '@ionic/vue'
import { cloudOfflineOutline } from 'ionicons/icons'
import { isOffline } from '@/utils/connectivity'
</script>

<style scoped>
.offline-banner {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  width: 100%;
  padding: calc(6px + env(safe-area-inset-top, 0px)) 12px 6px;
  background: var(--ion-color-dark, #222428);
  color: #ffffff;
  font-size: 12px;
  font-weight: 600;
  line-height: 1.3;
  letter-spacing: 0.01em;
  flex-shrink: 0;
  z-index: 9998;
}

.offline-banner-icon {
  font-size: 14px;
  flex-shrink: 0;
  opacity: 0.9;
}

.offline-banner-text {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.offline-bar-slide-enter-active,
.offline-bar-slide-leave-active {
  transition: opacity 0.2s ease, transform 0.2s ease;
}

.offline-bar-slide-enter-from,
.offline-bar-slide-leave-to {
  opacity: 0;
  transform: translateY(-100%);
}
</style>
