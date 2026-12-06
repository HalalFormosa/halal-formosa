<template>
  <!-- The photo that gets saved with the product, large, so each edit can be seen -->
  <ion-modal class="back-photo-editor" :is-open="isOpen" @didDismiss="$emit('close')">
    <!-- A native ad banner draws above the web view, so start below its slot -->
    <div class="editor-body" :style="{ '--viewer-ad-height': adHeight }">
      <div class="editor-header">
        <span>{{ $t('addProduct.backPhoto.title') }}</span>
        <button type="button" class="editor-close" :aria-label="$t('scanIngredients.scan.closeFullscreen')" @click="$emit('close')">
          <ion-icon :icon="closeOutline" />
        </button>
      </div>

      <div class="editor-stage">
        <img v-if="src" :src="src" :alt="$t('addProduct.backImage')" />
        <p v-else class="editor-empty">{{ $t('addProduct.backPhoto.empty') }}</p>
      </div>

      <div v-if="cleaning" class="editor-progress">
        <span>{{ progressStatus }}</span>
        <ion-progress-bar color="carrot" :value="progress / 100" />
      </div>

      <div v-if="src" class="editor-tools">
        <button type="button" :disabled="busy" @click="$emit('rotate')">
          <ion-spinner v-if="rotating" name="crescent" />
          <ion-icon v-else :icon="syncOutline" />
          <span>{{ $t('addProduct.photoActions.rotate') }}</span>
        </button>
        <button type="button" :disabled="busy" @click="$emit('clean')">
          <ion-spinner v-if="cleaning" name="crescent" />
          <ion-icon v-else :icon="colorWandOutline" />
          <span>{{ $t('addProduct.photoActions.cleanBg') }}</span>
        </button>
        <button type="button" :disabled="busy || !canRestore" @click="$emit('restore')">
          <ion-icon :icon="refreshOutline" />
          <span>{{ $t('addProduct.photoActions.restoreOriginal') }}</span>
        </button>
        <button type="button" class="danger" :disabled="busy" @click="$emit('remove')">
          <ion-icon :icon="trashOutline" />
          <span>{{ $t('addProduct.photoActions.remove') }}</span>
        </button>
      </div>
      <div v-else class="editor-tools">
        <button type="button" @click="$emit('camera')">
          <ion-icon :icon="cameraOutline" />
          <span>{{ $t('addProduct.photoActions.takePhoto') }}</span>
        </button>
        <button type="button" @click="$emit('upload')">
          <ion-icon :icon="cloudUploadOutline" />
          <span>{{ $t('addProduct.photoActions.uploadPhoto') }}</span>
        </button>
      </div>
    </div>
  </ion-modal>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { IonIcon, IonModal, IonProgressBar, IonSpinner } from '@ionic/vue'
import {
  cameraOutline, closeOutline, cloudUploadOutline, colorWandOutline,
  refreshOutline, syncOutline, trashOutline
} from 'ionicons/icons'

const props = withDefaults(defineProps<{
  isOpen: boolean
  src?: string | null
  rotating?: boolean
  cleaning?: boolean
  canRestore?: boolean
  progress?: number
  progressStatus?: string
  adHeight?: string
}>(), { src: null, progress: 0, progressStatus: '', adHeight: '0px' })
defineEmits<{ close: []; rotate: []; clean: []; restore: []; remove: []; camera: []; upload: [] }>()

// One edit at a time: both write to the same photo
const busy = computed(() => props.rotating || props.cleaning)
</script>

<style scoped>
.back-photo-editor {
  --width: 100%;
  --height: 100%;
  --border-radius: 0;
  --background: #000;
}
.editor-body {
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  height: 100%;
  background: #000;
  color: #fff;
  padding: calc(var(--ion-safe-area-top, 0px) + var(--viewer-ad-height, 0px)) 0 var(--ion-safe-area-bottom, 0px);
}
.editor-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 16px;
  font-size: 14px;
  font-weight: 700;
}
.editor-close {
  flex: none;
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
}
.editor-stage {
  flex: 1;
  min-height: 0;
  display: flex;
  align-items: center;
  justify-content: center;
}
.editor-stage img {
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
}
.editor-empty {
  padding: 0 32px;
  text-align: center;
  color: #bbb;
}
.editor-progress {
  padding: 8px 16px 0;
  font-size: 12px;
  text-align: center;
}
.editor-progress ion-progress-bar {
  margin-top: 6px;
}
.editor-tools {
  display: flex;
  gap: 8px;
  padding: 12px 16px 16px;
}
.editor-tools button {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 10px 4px;
  border: 0;
  border-radius: 12px;
  background: #222;
  color: #fff;
  font-size: 11px;
  font-weight: 600;
}
.editor-tools button:disabled {
  opacity: 0.4;
}
.editor-tools button.danger {
  color: var(--ion-color-danger);
}
.editor-tools ion-icon,
.editor-tools ion-spinner {
  width: 22px;
  height: 22px;
  font-size: 22px;
}
</style>
