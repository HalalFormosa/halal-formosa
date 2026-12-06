<template>
  <div>
    <ion-modal :is-open="open && !showLimit" @didDismiss="emit('dismiss')" :initial-breakpoint="0.6" :breakpoints="[0, 0.6, 0.85]" class="save-product-sheet">
      <ion-content class="ion-padding">
        <div class="sheet-head">
          <img v-if="productPhoto" :src="getOptimizedImageUrl(productPhoto, 120, 120, 'cover')" alt="" class="sheet-thumb" />
          <div class="sheet-title">
            <h3>{{ $t('search.details.saveToFolder') }}</h3>
            <span v-if="productName" class="sheet-sub">{{ productName }}</span>
          </div>
        </div>

        <ion-item lines="full">
          <ion-input
            v-model="newFolderName"
            :placeholder="$t('search.details.newCollectionPlaceholder')"
            :aria-label="$t('search.details.newCollectionPlaceholder')"
            @keyup.enter="createAndSave"
          ></ion-input>
          <ion-button fill="clear" slot="end" :aria-label="$t('discover.save.createFolder')" @click="createAndSave">
            <ion-icon :icon="addOutline"></ion-icon>
          </ion-button>
        </ion-item>

        <ion-list class="ion-margin-top">
          <ion-list-header>{{ $t('search.details.yourCollections') }}</ion-list-header>
          <ion-item v-for="folder in folders" :key="folder.id" button @click="save(folder.id)">
            <ion-icon :icon="folderOutline" slot="start"></ion-icon>
            <ion-label>{{ folder.name }}</ion-label>
          </ion-item>
          <p v-if="folders.length === 0" class="ion-text-center ion-padding">{{ $t('search.details.noCollections') }}</p>
        </ion-list>

        <div v-if="!isDonor" class="usage">
          <div class="usage-row">
            <span>{{ $t('discover.save.usageLabel') }}</span>
            <span>{{ $t('discover.save.usage', { used: Math.min(totalSaved, FREE_SAVE_LIMIT), limit: FREE_SAVE_LIMIT }) }}</span>
          </div>
          <div class="usage-bar" aria-hidden="true"><div class="usage-fill" :style="{ width: usagePct + '%' }"></div></div>
          <span class="usage-pro">{{ $t('discover.save.proLine') }}</span>
        </div>
      </ion-content>
    </ion-modal>

    <save-limit-sheet
      v-model:open="showLimit"
      kind="item"
      @upgraded="onUpgraded"
      @manage="goManage"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { IonModal, IonContent, IonItem, IonInput, IonButton, IonIcon, IonList, IonListHeader, IonLabel } from '@ionic/vue'
import { addOutline, folderOutline } from 'ionicons/icons'
import { supabase } from '@/plugins/supabaseClient'
import { isDonor } from '@/composables/useSubscriptionStatus'
import { useSavedItems, type SaveSource } from '@/composables/useSavedItems'
import { FREE_SAVE_LIMIT } from '@/constants/savedLimits'
import { getOptimizedImageUrl } from '@/utils/imageHelpers'
import SaveLimitSheet from '@/components/SaveLimitSheet.vue'

/**
 * The "save to folder" sheet shared by Product details and the Discover feed. When a free user is at the limit it shows
 * the Pro limit sheet instead. Emits `saved` with the outcome so the page can show its own toast.
 */
const props = defineProps<{
  open: boolean
  productId: string
  productName?: string
  productPhoto?: string | null
  barcode?: string
  source: SaveSource
}>()
const emit = defineEmits<{
  (e: 'saved', result: 'saved' | 'already_saved' | 'error'): void
  (e: 'dismiss'): void
}>()

const router = useRouter()
const { folders, totalSaved, load, requestSave, createFolder, saveToFolder } = useSavedItems()
const newFolderName = ref('')
const showLimit = ref(false)
const userId = ref<string | null>(null)
const usagePct = computed(() => Math.min(100, (totalSaved.value / FREE_SAVE_LIMIT) * 100))

watch(() => props.open, async (open) => {
  if (!open) return
  const { data } = await supabase.auth.getSession()
  userId.value = data.session?.user?.id ?? null
  if (!userId.value) { emit('dismiss'); return }
  await load(userId.value, props.productId)
  if (requestSave(props.productId, isDonor.value) === 'limit_reached') showLimit.value = true
})

// The limit sheet closing without an upgrade ends the save attempt; after an upgrade the folder list takes over.
let upgraded = false
watch(showLimit, (v, was) => {
  if (!was || v) return
  if (upgraded) upgraded = false
  else emit('dismiss')
})

async function save(folderId: string) {
  if (!userId.value) return
  const result = await saveToFolder(userId.value, props.productId, folderId, props.source, props.barcode)
  emit('saved', result)
  emit('dismiss')
}

async function createAndSave() {
  if (!userId.value) return
  const folder = await createFolder(userId.value, newFolderName.value)
  if (!folder) return
  newFolderName.value = ''
  await save(folder.id)
}

// Pro was just bought from the limit sheet: carry on saving in the folder list once it has closed.
function onUpgraded() {
  upgraded = true
}

function goManage() {
  router.push('/profile/saved-items')
}
</script>

<style scoped>
.sheet-head { display: flex; align-items: center; gap: 12px; margin-bottom: 8px; }
.sheet-thumb { width: 52px; height: 52px; border-radius: 10px; object-fit: cover; flex-shrink: 0; }
.sheet-title h3 { margin: 0; font-size: 18px; font-weight: 800; }
.sheet-sub { font-size: 13px; color: var(--ion-color-medium); }
.usage { margin-top: 16px; padding: 12px 14px; border-radius: 16px; background: var(--ion-color-light, #f7f7f8); display: flex; flex-direction: column; gap: 8px; }
.usage-row { display: flex; justify-content: space-between; font-size: 13px; font-weight: 600; }
.usage-bar { height: 6px; border-radius: 3px; background: rgba(0, 0, 0, 0.1); }
.usage-fill { height: 100%; border-radius: 3px; background: var(--ion-color-carrot); }
.usage-pro { font-size: 13px; color: var(--ion-color-medium); }
</style>
