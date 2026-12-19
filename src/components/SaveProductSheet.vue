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

        <!-- Folders: tap one to save there. A tick marks the folders this product is already in. -->
        <div class="folder-list">
          <button
            v-for="folder in folders"
            :key="folder.id"
            type="button"
            class="folder-btn"
            :class="{ has: folder.productIds.includes(productId) }"
            @click="save(folder.id)"
          >
            <ion-icon :icon="folderOutline" class="folder-ic" aria-hidden="true" />
            <span class="folder-name">{{ folder.name }}</span>
            <ion-icon v-if="folder.productIds.includes(productId)" :icon="checkmark" class="folder-check" :aria-label="$t('discover.save.saved')" />
            <span v-else class="folder-count">{{ folder.count }}</span>
          </button>

          <div class="new-folder">
            <ion-icon :icon="addOutline" aria-hidden="true" />
            <input
              v-model="newFolderName"
              :placeholder="$t('search.details.newCollectionPlaceholder')"
              :aria-label="$t('search.details.newCollectionPlaceholder')"
              @keyup.enter="createAndSave"
            />
            <button v-if="newFolderName.trim()" type="button" class="new-folder-go" :aria-label="$t('discover.save.createFolder')" @click="createAndSave">
              <ion-icon :icon="checkmark" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div v-if="!isDonor" class="usage">
          <div class="usage-row">
            <span>{{ $t('discover.save.usageLabel') }}</span>
            <span>{{ $t('discover.save.usage', { used: Math.min(totalSaved, FREE_SAVE_LIMIT), limit: FREE_SAVE_LIMIT }) }}</span>
          </div>
          <div class="usage-bar" aria-hidden="true"><div class="usage-fill" :style="{ width: usagePct + '%' }"></div></div>
          <span class="usage-pro"><ion-icon :icon="star" class="pro-star" aria-hidden="true" />{{ $t('discover.save.proLine') }}</span>
        </div>

        <button type="button" class="done-btn" @click="emit('dismiss')">{{ $t('discover.save.done') }}</button>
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
import { IonModal, IonContent, IonIcon } from '@ionic/vue'
import { addOutline, folderOutline, checkmark, star } from 'ionicons/icons'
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
.folder-list { display: flex; flex-direction: column; gap: 8px; margin-top: 8px; }
.folder-btn { height: 56px; border-radius: 16px; border: 1px solid rgba(0, 0, 0, 0.08); background: var(--ion-card-background, #fff); color: inherit; font: inherit; display: flex; align-items: center; gap: 12px; padding: 0 14px; text-align: left; cursor: pointer; }
.folder-btn.has { border: 2px solid var(--ion-color-carrot); background: rgba(230, 126, 34, 0.08); }
.folder-ic { font-size: 22px; color: var(--ion-color-carrot); flex-shrink: 0; }
.folder-name { flex-grow: 1; font-size: 15px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.folder-count { font-size: 13px; color: var(--ion-color-medium); }
.folder-check { font-size: 20px; color: var(--ion-color-carrot-shade, #c96718); }
.new-folder { height: 52px; border-radius: 16px; border: 1px dashed rgba(0, 0, 0, 0.18); display: flex; align-items: center; gap: 10px; padding: 0 8px 0 14px; font-size: 20px; }
.new-folder input { flex-grow: 1; min-width: 0; border: 0; outline: none; background: transparent; color: inherit; font: inherit; font-size: 15px; }
.new-folder-go { width: 36px; height: 36px; border-radius: 50%; border: 0; background: var(--ion-color-carrot); color: #000; display: flex; align-items: center; justify-content: center; font-size: 18px; cursor: pointer; }
.pro-star { color: #ca8a04; font-size: 14px; margin-right: 6px; vertical-align: -2px; }
.done-btn { width: 100%; height: 52px; margin-top: 16px; border-radius: 999px; border: 0; background: var(--ion-color-carrot); color: #000; font: inherit; font-size: 16px; font-weight: 700; cursor: pointer; }
</style>
