<template>
  <!-- A full-screen picture inside the app, with pinch to zoom. -->
  <ion-content fullscreen class="image-viewer">
    <ion-button fill="solid" color="carrot" class="close-btn black-text" :aria-label="$t('common.close')" @click="modalController.dismiss()">
      <ion-icon slot="icon-only" :icon="closeOutline" />
    </ion-button>
    <Swiper :modules="[Zoom]" :zoom="true" class="viewer-swiper">
      <SwiperSlide>
        <div class="swiper-zoom-container"><img :src="src" alt="" /></div>
      </SwiperSlide>
    </Swiper>
  </ion-content>
</template>

<script setup lang="ts">
import { IonContent, IonButton, IonIcon, modalController } from '@ionic/vue'
import { closeOutline } from 'ionicons/icons'
import { Swiper, SwiperSlide } from 'swiper/vue'
import { Zoom } from 'swiper/modules'
import 'swiper/css'
import 'swiper/css/zoom'

defineProps<{ src: string }>()
</script>

<style scoped>
.image-viewer { --background: #000; }
.viewer-swiper { height: 100%; }
.viewer-swiper img { max-width: 100%; max-height: 100%; object-fit: contain; }
.close-btn { position: absolute; z-index: 2; top: calc(12px + var(--ion-safe-area-top, 0px)); right: 12px; --border-radius: 50%; width: 42px; height: 42px; --padding-start: 0; --padding-end: 0; --color: #000; }
</style>
