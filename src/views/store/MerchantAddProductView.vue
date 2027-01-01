<template>
  <ion-page>
    <ion-header>
      <app-header
        :title="isEdit ? $t('store.adminEditProduct') : $t('store.adminAddProduct')"
        :showBack="true"
        icon="none"
      />
    </ion-header>

    <ion-content :fullscreen="true">
      <div v-if="isUnderConstruction" slot="fixed" class="under-construction-overlay">
        <div class="construction-card">
          <ion-icon :icon="constructOutline" class="construction-icon" />
          <h2>{{ $t('store.construction.title') }}</h2>
          <p>{{ $t('store.construction.message') }}</p>
        </div>
      </div>

      <div class="form-wrapper" style="position: relative; min-height: 100%;">
        
        <!-- Basic Information -->
        <div class="section-title">{{ $t('master.basicInfo') }}</div>
        <div class="form-card">
          <div class="innovative-field">
            <ion-icon :icon="bagHandleOutline" class="field-icon" />
            <ion-item class="form-item" lines="none">
              <ion-input v-model="form.name" :label="$t('store.productName')" label-placement="stacked"
                :placeholder="$t('store.productName')" required />
            </ion-item>
          </div>

          <div class="innovative-field">
            <ion-icon :icon="languageOutline" class="field-icon" />
            <ion-item class="form-item" lines="none">
              <ion-input v-model="form.name_zh" :label="$t('store.productNameZh')" label-placement="stacked"
                :placeholder="$t('store.productNameZh')" />
            </ion-item>
          </div>
        </div>

        <!-- Category & Pricing -->
        <div class="section-title">{{ $t('store.categories') }} & {{ $t('store.price') }}</div>
        <div class="form-card">
          <div class="innovative-field">
            <ion-icon :icon="gridOutline" class="field-icon" />
            <ion-item class="form-item" lines="none">
              <ion-select v-model="form.category_id" :label="$t('store.categories')" label-placement="stacked"
                interface="action-sheet" :placeholder="$t('store.allCategories')">
                <ion-select-option v-for="cat in categories" :key="cat.id" :value="cat.id">
                  {{ cat.emoji }} {{ localized(cat.name_zh, cat.name) }}
                </ion-select-option>
              </ion-select>
            </ion-item>
          </div>

          <div class="innovative-field price-input-field">
            <div class="currency-prefix">NT$</div>
            <ion-item class="form-item" lines="none">
              <ion-input v-model.number="form.price" :label="$t('store.price')" label-placement="stacked"
                type="number" min="0" step="1" placeholder="0" required />
            </ion-item>
          </div>

          <div class="innovative-field">
            <ion-icon :icon="pricetagOutline" class="field-icon" />
            <ion-item class="form-item" lines="none">
              <ion-input v-model="form.original_price" :label="$t('store.originalPriceOptional')" label-placement="stacked"
                type="number" min="0" step="1" inputmode="numeric" :helper-text="$t('store.originalPriceHint')" />
            </ion-item>
          </div>

          <div class="innovative-field">
            <ion-icon :icon="cubeOutline" class="field-icon" />
            <ion-item class="form-item" lines="none">
              <ion-input v-if="!form.sizes.length" v-model.number="form.stock_quantity" :label="$t('store.stockQuantity')" label-placement="stacked"
                type="number" min="0" step="1" placeholder="0" />
              <ion-input v-else :value="sizeTotal" :label="$t('store.stockQuantity')" label-placement="stacked" readonly />
            </ion-item>
          </div>
        </div>

        <!-- Sizes (optional) -->
        <div class="section-title">{{ $t('store.sizes') }}</div>
        <div class="form-card sizes-card">
          <p class="sizes-hint">{{ $t('store.sizesHint') }}</p>
          <div v-for="(row, i) in form.sizes" :key="i" class="size-row">
            <ion-input v-model="row.size" class="size-name" fill="outline" :maxlength="20" :aria-label="$t('store.size')" :placeholder="$t('store.size')" />
            <ion-input v-model="row.stock" class="size-stock" fill="outline" type="number" min="0" step="1" inputmode="numeric" :aria-label="$t('store.stockQuantity')" :placeholder="$t('store.stockQuantity')" />
            <ion-button fill="clear" color="danger" :aria-label="$t('store.removeSize')" @click="form.sizes.splice(i, 1)">
              <ion-icon :icon="closeCircleOutline" slot="icon-only" />
            </ion-button>
          </div>
          <ion-button v-if="form.sizes.length < 20" fill="clear" color="carrot" @click="form.sizes.push({ size: '', stock: 0 })">
            <ion-icon :icon="addOutline" slot="start" />
            {{ $t('store.addSize') }}
          </ion-button>
        </div>

        <!-- Halal Proof (Conditional) -->
        <transition name="fade">
          <div v-if="needsHalalProof" class="halal-section">
            <div class="section-title mandatory">{{ $t('merchant.products.halalProof') }}</div>
            <div class="form-card halal-proof-card">
              <p class="halal-hint">{{ $t('merchant.products.halalProofHint') }}</p>
              
              <div class="proof-grid">
                <div v-for="(proof, i) in form.halal_proof" :key="proof" class="image-thumb" data-testid="proof-thumb">
                  <button type="button" class="proof-open" :aria-label="$t('ui.merchantProduct.proof', { i: i + 1 })" @click="openProof(proof)">
                    <img v-if="proofUrls[proof] && !isPdf(proof)" :src="proofUrls[proof]" alt="" />
                    <ion-icon v-else :icon="documentTextOutline" aria-hidden="true" />
                  </button>
                  <ion-button fill="clear" size="small" class="remove-img" @click="form.halal_proof.splice(i, 1)">
                    <ion-icon :icon="closeCircleOutline" />
                  </ion-button>
                </div>
                <div v-if="form.halal_proof.length < 5" class="add-image-btn" @click="triggerHalalUpload">
                  <ion-icon :icon="shieldCheckmarkOutline" />
                  <span>{{ $t('common.add') }}</span>
                </div>
                <input type="file" ref="halalInput" @change="onHalalSelected" style="display: none" accept="image/*,application/pdf" multiple />
              </div>

              <div class="halal-disclaimer">
                <ion-icon :icon="alertCircleOutline" />
                <span>{{ $t('merchant.products.halalProofPlaceholder') }}</span>
              </div>
              <div class="halal-disclaimer">
                <ion-icon :icon="lockClosedOutline" />
                <span>{{ $t('merchant.products.halalProofPrivate') }}</span>
              </div>
            </div>
          </div>
        </transition>

        <!-- Media & Description -->
        <div class="section-title">{{ $t('store.images') }}</div>
        <div class="form-card media-card">
          <div class="images-grid">
            <div v-for="(img, i) in form.images" :key="i" class="image-thumb">
              <img :src="img" :alt="$t('ui.merchantProduct.image', { i: i + 1 })" />
              <ion-button fill="clear" size="small" class="clean-img" @click="cleanImageIndex(i)" :disabled="cleaningIndex === i" :title="$t('ui.merchantProduct.removeBackground')">
                <ion-spinner v-if="cleaningIndex === i" name="crescent"></ion-spinner>
                <ion-icon v-else :icon="colorWandOutline" />
              </ion-button>
              <ion-button fill="clear" size="small" class="remove-img" @click="form.images.splice(i, 1)">
                <ion-icon :icon="closeCircleOutline" />
              </ion-button>
            </div>
            <div v-if="form.images.length < 8" class="add-image-btn" @click="triggerImageUpload">
              <ion-icon :icon="addOutline" />
              <span>{{ $t('common.add') }}</span>
            </div>
            <div class="add-image-btn url-btn" @click="addImageUrl">
              <ion-icon :icon="languageOutline" />
              <span>URL</span>
            </div>
            <input type="file" ref="imageInput" @change="onImagesSelected" style="display: none" accept="image/*" multiple />
          </div>
        </div>

        <div class="section-title">{{ $t('store.description') }}</div>
        <div class="form-card">
          <ion-item class="form-item no-icon" lines="none">
            <ion-textarea v-model="form.description" :label="$t('store.description')" label-placement="stacked"
              :rows="4" :placeholder="$t('store.descriptionPlaceholder')" />
          </ion-item>

          <ion-item class="form-item no-icon" lines="none">
            <ion-textarea v-model="form.description_zh" :label="$t('store.descriptionZh')" label-placement="stacked"
              :rows="4" :placeholder="$t('store.descriptionZh')" />
          </ion-item>
        </div>

        <!-- Advanced -->
        <div class="section-title">{{ $t('master.advanced') }}</div>
        <div class="form-card toggle-card">
          <ion-item class="form-item" lines="none">
            <ion-toggle v-model="form.is_featured" justify="space-between">
              <div class="toggle-label">
                <ion-icon :icon="starOutline" />
                <span>{{ $t('store.isFeatured') }}</span>
              </div>
            </ion-toggle>
          </ion-item>
          <ion-item class="form-item" lines="none">
            <ion-toggle v-model="form.is_active" justify="space-between">
              <div class="toggle-label">
                <ion-icon :icon="eyeOutline" />
                <span>{{ $t('store.isActive') }}</span>
              </div>
            </ion-toggle>
          </ion-item>
        </div>

        <div class="section-title">{{ $t('store.tags') }}</div>
        <div class="form-card">
          <div class="innovative-field">
            <ion-icon :icon="pricetagOutline" class="field-icon" />
            <ion-item class="form-item" lines="none">
              <ion-input v-model="tagsInput" :label="$t('store.tags')" label-placement="stacked"
                :placeholder="$t('ui.merchantProduct.eGHalalSnack')" />
            </ion-item>
          </div>
        </div>
        
        <!-- Safety Padding -->
        <div style="height: 100px;"></div>
      </div>
    </ion-content>

    <ion-footer v-if="!isUnderConstruction">
      <ion-toolbar class="save-footer" mode="md">
        <ion-button expand="block" color="carrot" class="save-btn" @click="saveProduct" :disabled="submitting">
          <ion-spinner v-if="submitting" name="crescent" slot="start" />
          {{ submitting ? $t('store.saving') : $t('store.saveProduct') }}
        </ion-button>
      </ion-toolbar>
    </ion-footer>
  </ion-page>
</template>

<script setup lang="ts">
import { ref, reactive, onMounted, computed, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  IonPage, IonHeader, IonContent, IonFooter, IonToolbar, IonButton, IonIcon,
  IonItem, IonInput, IonTextarea, IonSelect, IonSelectOption, IonToggle,
  IonSpinner, IonBadge, toastController, alertController, actionSheetController
} from '@ionic/vue'
import { 
  addOutline, closeCircleOutline, constructOutline, bagHandleOutline, 
  languageOutline, gridOutline, cubeOutline,
  shieldCheckmarkOutline, alertCircleOutline, starOutline, eyeOutline,
  pricetagOutline, colorWandOutline, documentTextOutline, lockClosedOutline
} from 'ionicons/icons'
import AppHeader from '@/components/AppHeader.vue'
import { supabase } from '@/plugins/supabaseClient'
import { isFoodCategory } from '@/utils/halalProof'
import { cleanSizes, productSizes } from '@/utils/sizes'
import { deleteHalalProof, halalProofUrls, uploadHalalProof } from '@/services/MarketplaceService'
import { useI18n } from 'vue-i18n'
import { useSellerStores } from '@/composables/useSellerStores'
import { useImageResizer } from '@/composables/useImageResizer'
import { useBackgroundRemoval } from '@/composables/useBackgroundRemoval'
import { Capacitor } from '@capacitor/core'
import { Camera, CameraResultType, CameraSource } from '@capacitor/camera'
import { saveCameraDraft, clearCameraDraft, consumeCameraRestore } from '@/composables/useCameraRestore'
import { openImageViewer } from '@/utils/openImageViewer'

const { t, locale } = useI18n()
const { resizeImage } = useImageResizer()
const { removeAndAddWhiteBg } = useBackgroundRemoval()
const route = useRoute()
const router = useRouter()

const isUnderConstruction = false
const isEdit = computed(() => !!route.params.id)
const categories = ref<any[]>([])
const submitting = ref(false)
const tagsInput = ref('')
const { stores, storeId, loadStores } = useSellerStores()
const cleaningIndex = ref<number | null>(null)

const imageInput = ref<HTMLInputElement | null>(null)
const halalInput = ref<HTMLInputElement | null>(null)

const form = reactive({
  name: '',
  name_zh: '',
  category_id: null as number | null,
  price: 0,
  original_price: '' as number | string,
  stock_quantity: 0,
  sizes: [] as { size: string; stock: number | string }[],
  description: '',
  description_zh: '',
  images: [] as string[],
  halal_proof: [] as string[],
  is_featured: false,
  is_active: true
})

/** Links to look at the proof files. form.halal_proof itself only holds references. */
const proofUrls = ref<Record<string, string>>({})
/** Every proof file this form has seen, to delete the removed ones after saving. */
const seenProofs = new Set<string>()

/** Sizes are only written for a product that has or had them. */
let hadSizes = false
let hadOriginalPrice = false
const sizeTotal = computed(() => cleanSizes(form.sizes).reduce((n, s) => n + s.stock, 0))

const needsHalalProof = computed(() =>
  categories.value.some(c => c.id === form.category_id) && isFoodCategory(form.category_id))

function localized(zh: string | null | undefined, en: string | null | undefined): string {
  if (locale.value === 'zh') return zh || en || ''
  return en || zh || ''
}

async function fetchCategories() {
  const { data } = await supabase
    .from('store_product_categories')
    .select('*')
    .eq('is_active', true)
    .order('sort_order')
  categories.value = data || []
}

async function fetchProduct() {
  if (!isEdit.value) return
  const { data } = await supabase
    .from('store_products')
    .select('*')
    .eq('id', route.params.id)
    .single()

  if (data) {
    form.name = data.name || ''
    form.name_zh = data.name_zh || ''
    form.category_id = data.category_id
    form.price = Number(data.price) || 0
    form.original_price = data.original_price ? Number(data.original_price) : ''
    hadOriginalPrice = !!data.original_price
    form.stock_quantity = data.stock_quantity || 0
    form.sizes = productSizes(data).map(s => ({ ...s }))
    hadSizes = form.sizes.length > 0
    form.description = data.description || ''
    form.description_zh = data.description_zh || ''
    form.images = data.images || []
    form.halal_proof = data.halal_proof || []
    form.is_featured = data.is_featured || false
    form.is_active = data.is_active ?? true
    tagsInput.value = (data.tags || []).join(', ')
    if (data.store_id) storeId.value = data.store_id
    form.halal_proof.forEach(p => seenProofs.add(p))
    await loadProofUrls()
  }
}

async function addImageUrl() {
  const alert = await alertController.create({
    header: t('common.add') + t('ui.merchantProduct.imageUrl'),
    inputs: [{ name: 'url', type: 'url', placeholder: 'https://...' }],
    buttons: [
      { text: t('common.cancel'), role: 'cancel' },
      {
        text: t('common.add'),
        handler: (data) => {
          if (data.url?.trim()) {
            form.images.push(data.url.trim())
          }
        }
      }
    ]
  })
  alert.present()
}

async function loadProofUrls() {
  try {
    proofUrls.value = await halalProofUrls(form.halal_proof)
  } catch (err) {
    console.warn('Could not load halal proof files', err)
  }
}

function isPdf(proof: string) {
  return /\.pdf$/i.test(proof) || /\.pdf(\?|$)/i.test(proofUrls.value[proof] || '')
}

/** Links expire, so ask for a new one each time. */
async function openProof(proof: string) {
  const url = (await halalProofUrls([proof]))[proof]
  if (url && !isPdf(proof)) openImageViewer(url)
  else if (url) window.open(url, '_blank')
  else showToast(t('marketplace.errors.generic'), 'danger')
}

async function addProofFile(file: File) {
  try {
    if (!storeId.value) throw new Error('no store')
    const proof = await uploadHalalProof(storeId.value, file)
    seenProofs.add(proof)
    form.halal_proof.push(proof)
    await loadProofUrls()
  } catch (err) {
    console.error('Halal proof upload failed', err)
    showToast(t('merchant.products.halalProofUploadFailed'), 'danger')
  }
}

// Image Upload & Processing Logic
async function cleanImageIndex(index: number) {
  const currentUrl = form.images[index];
  if (!currentUrl) return;

  cleaningIndex.value = index;
  const loadingToast = await toastController.create({
    message: t('ui.merchantProduct.removingBackground'),
    duration: 0,
    position: 'bottom'
  });
  await loadingToast.present();

  try {
    const { file } = await removeAndAddWhiteBg(currentUrl, `merchant_clean_${Date.now()}.jpg`);
    const newUrl = await uploadFileToSupabase(file);
    if (newUrl) {
      form.images[index] = newUrl;
      showToast(t('ui.merchantProduct.backgroundRemovedSuccessfully'), 'success');
    }
  } catch (err: any) {
    console.error('❌ Failed to clean image:', err);
    showToast(t('ui.merchantProduct.failedToRemoveBackground'), 'danger');
  } finally {
    loadingToast.dismiss();
    cleaningIndex.value = null;
  }
}

type PhotoTarget = 'image' | 'halal'

async function triggerImageUpload() {
  await chooseUpload('image')
}

async function chooseUpload(target: PhotoTarget) {
  const input = target === 'halal' ? halalInput.value : imageInput.value
  // On the phone, offer the native camera. A photo taken through a plain file
  // input is lost if Android kills the app meanwhile; Camera.getPhoto can be
  // restored (see useCameraRestore).
  if (!Capacitor.isNativePlatform()) {
    input?.click()
    return
  }
  const sheet = await actionSheetController.create({
    buttons: [
      { text: t('addProduct.camera'), data: 'camera' },
      { text: t('addProduct.photoActions.uploadPhoto', 'Upload'), data: 'file' },
      { text: t('common.cancel', 'Cancel'), role: 'cancel' }
    ]
  })
  await sheet.present()
  const { data } = await sheet.onDidDismiss()
  if (data === 'camera') await takeProductPhoto(target)
  else if (data === 'file') input?.click()
}

async function addImageFromUri(webPath: string, target: PhotoTarget = 'image') {
  const list = target === 'halal' ? form.halal_proof : form.images
  if (list.length >= (target === 'halal' ? 5 : 8)) return
  submitting.value = true
  try {
    const file = await resizeImage(webPath, 1200, 0.8)
    if (target === 'halal') return await addProofFile(file)
    const url = await uploadFileToSupabase(file)
    if (url) list.push(url)
  } catch (e) {
    console.warn('Could not add camera photo', e)
    showToast(`❌ ${t('store.saveFailed')}`, 'danger')
  } finally {
    submitting.value = false
  }
}

async function takeProductPhoto(target: PhotoTarget) {
  // Android can kill the app while the camera is open: keep the form so far.
  await saveCameraDraft('merchant-product', target, route.fullPath, {
    form: JSON.parse(JSON.stringify(form)),
    tagsInput: tagsInput.value
  })
  try {
    const photo = await Camera.getPhoto({
      resultType: CameraResultType.Uri,
      source: CameraSource.Camera,
      quality: 85,
      allowEditing: false
    })
    if (photo.webPath) await addImageFromUri(photo.webPath, target)
  } catch {
    /* cancelled */
  } finally {
    await clearCameraDraft()
  }
}

function triggerHalalUpload() {
  chooseUpload('halal')
}

/** Product pictures only: this bucket is public. Halal proof goes through addProofFile. */
async function uploadFileToSupabase(file: File) {
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) return null

  // Specific path requested by user: store/merchant/product/picture/
  const fileExt = file.name.split('.').pop()
  const fileName = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${fileExt}`
  const path = `store/merchant/product/picture/${fileName}`

  const { error: uploadError } = await supabase.storage
    .from('product-images')
    .upload(path, file)

  if (uploadError) {
    console.error('Upload error:', uploadError)
    return null
  }

  const { data: { publicUrl } } = supabase.storage
    .from('product-images')
    .getPublicUrl(path)

  return publicUrl
}

async function onImagesSelected(event: Event) {
  const input = event.target as HTMLInputElement
  if (!input.files?.length) return

  submitting.value = true
  const loadingToast = await toastController.create({
    message: t('store.saving') + '...',
    duration: 0,
    position: 'bottom'
  })
  loadingToast.present()

  try {
    for (const file of Array.from(input.files)) {
      if (form.images.length >= 8) break
      
      let uploadFile = file
      if (file.type.startsWith('image/')) {
        try {
          uploadFile = await resizeImage(file, 1200, 0.8)
        } catch (e) {
          console.warn('Resize failed, uploading original', e)
        }
      }
      
      const url = await uploadFileToSupabase(uploadFile)
      if (url) form.images.push(url)
    }
  } finally {
    loadingToast.dismiss()
    submitting.value = false
    input.value = '' // Reset
  }
}

async function onHalalSelected(event: Event) {
  const input = event.target as HTMLInputElement
  if (!input.files?.length) return

  submitting.value = true
  try {
    for (const file of Array.from(input.files)) {
      if (form.halal_proof.length >= 5) break
      await addProofFile(file)
    }
  } finally {
    submitting.value = false
    input.value = '' // Reset
  }
}

async function saveProduct() {
  // Validations
  if (!form.name.trim()) {
    showToast(t('store.errors.nameRequired'), 'warning')
    return
  }

  if (!form.price || form.price <= 0) {
    showToast(t('store.errors.priceRequired'), 'warning')
    return
  }

  const originalPrice = Number(form.original_price) || null
  if (originalPrice !== null && originalPrice <= form.price) {
    showToast(t('store.errors.originalPriceTooLow'), 'warning')
    return
  }

  if (needsHalalProof.value && form.halal_proof.length === 0) {
    showToast(t('merchant.products.halalProofError'), 'danger')
    return
  }

  submitting.value = true

  try {
    const { data: { session } } = await supabase.auth.getSession()
    if (!session) {
      router.push('/login')
      return
    }

    const tags = tagsInput.value
      .split(',')
      .map(s => s.trim())
      .filter(Boolean)

    const sizes = cleanSizes(form.sizes)

    const payload = {
      name: form.name.trim(),
      name_zh: form.name_zh.trim() || null,
      category_id: form.category_id,
      price: form.price,
      ...(originalPrice || hadOriginalPrice ? { original_price: originalPrice } : {}),
      stock_quantity: sizes.length ? sizeTotal.value : form.stock_quantity || 0,
      ...(sizes.length || hadSizes ? { sizes } : {}),
      description: form.description.trim() || null,
      description_zh: form.description_zh.trim() || null,
      images: form.images,
      halal_proof: form.halal_proof,
      is_featured: form.is_featured,
      is_active: form.is_active,
      tags: tags.length > 0 ? tags : null,
      updated_at: new Date().toISOString()
    }

    if (isEdit.value) {
      const { error } = await supabase
        .from('store_products')
        .update(payload)
        .eq('id', route.params.id)

      if (error) throw error
    } else {
      const { error } = await supabase
        .from('store_products')
        // A product belongs to the store's account, also when a community manager adds it.
        .insert({ ...payload, store_id: storeId.value, user_id: stores.value.find(s => s.id === storeId.value)?.user_id ?? session.user.id })

      if (error) throw error
    }

    await deleteHalalProof([...seenProofs].filter(p => !form.halal_proof.includes(p)))
    showToast(`✅ ${t('store.saveSuccess')}`, 'success')
    router.back()
  } catch (err: any) {
    showToast(`❌ ${err.message || t('store.saveFailed')}`, 'danger')
  } finally {
    submitting.value = false
  }
}

async function showToast(message: string, color: string) {
  const toast = await toastController.create({
    message,
    duration: color === 'danger' ? 3000 : 2000,
    color
  })
  toast.present()
}

onMounted(async () => {
  await fetchCategories()
  await loadStores()
  await fetchProduct()

  // Coming back from a camera session that Android killed? Put the form back.
  const restore = await consumeCameraRestore('merchant-product')
  if (restore) {
    const saved = restore.draft.state as any
    if (saved.form) Object.assign(form, saved.form)
    form.halal_proof.forEach(p => seenProofs.add(p))
    await loadProofUrls()
    if (typeof saved.tagsInput === 'string') tagsInput.value = saved.tagsInput
    if (restore.photoUri) await addImageFromUri(restore.photoUri, restore.draft.target === 'halal' ? 'halal' : 'image')
  }
})
</script>

<style scoped>
.form-wrapper {
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.section-title {
  font-size: 0.8rem;
  font-weight: 700;
  text-transform: uppercase;
  color: var(--ion-color-medium);
  margin: 16px 4px 8px;
  letter-spacing: 0.05em;
}

.section-title.mandatory::after {
  content: ' *';
  color: var(--ion-color-danger);
}

.form-card {
  background: var(--card-bg);
  border-radius: var(--radius-lg);
  padding: 8px 4px;
  box-shadow: var(--card-shadow);
  margin-bottom: 8px;
}

.innovative-field {
  display: flex;
  align-items: center;
  padding: 4px 12px;
}

.field-icon {
  font-size: 20px;
  margin-right: 12px;
  color: var(--ion-color-carrot);
  opacity: 0.8;
}

.form-item {
  --background: transparent;
  --padding-start: 0;
  --inner-padding-end: 0;
  width: 100%;
}

.form-item.no-icon {
    padding-left: 12px;
    padding-right: 12px;
}

/* Price breakdown */
.price-input-field {
  position: relative;
}

.currency-prefix {
  position: absolute;
  right: 16px;
  top: 50%;
  transform: translateY(0);
  font-weight: 700;
  color: var(--ion-color-medium);
  font-size: 0.9rem;
}

/* Sizes */
.sizes-card { padding: 8px 12px; }
.sizes-hint { margin: 4px 0 8px; font-size: 0.85rem; color: var(--ion-color-medium); }
.size-row { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; }
.size-name { flex: 1; }
.size-stock { width: 110px; flex: 0 0 110px; }

/* Halal Proof */
.halal-proof-card {
  border: 2px solid var(--ion-color-carrot-tint, #fff3e0);
}

.halal-hint {
  font-size: 0.85rem;
  padding: 0 12px;
  margin: 8px 0 16px;
  color: var(--ion-color-medium);
}

.proof-grid, .images-grid {
  display: flex;
  gap: 12px;
  padding: 0 12px 12px;
  flex-wrap: wrap;
}

.image-thumb {
  position: relative;
  width: 80px;
  height: 80px;
  border-radius: 14px;
  overflow: hidden;
  box-shadow: 0 2px 8px rgba(0,0,0,0.1);
}

.image-thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.proof-open {
  width: 100%;
  height: 100%;
  padding: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--ion-color-light);
  color: var(--ion-color-medium);
  font-size: 2rem;
}

.remove-img {
  position: absolute;
  top: -4px;
  right: -4px;
  --padding-start: 2px;
  --padding-end: 2px;
  color: var(--ion-color-danger);
  background: white;
  border-radius: 50%;
}

.clean-img {
  position: absolute;
  top: -4px;
  left: -4px;
  --padding-start: 2px;
  --padding-end: 2px;
  color: var(--ion-color-carrot);
  background: white;
  border-radius: 50%;
}

.add-image-btn {
  width: 80px;
  height: 80px;
  border-radius: 14px;
  border: 2px dashed var(--ion-color-medium);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  color: var(--ion-color-medium);
  font-size: 0.7rem;
  transition: all 0.2s;
}

.add-image-btn:active {
  background: rgba(0,0,0,0.05);
}

.url-btn {
  border-style: solid;
  border-width: 1px;
  background: rgba(var(--ion-color-carrot-rgb), 0.03);
}

.halal-disclaimer {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px;
  background: var(--ion-color-light);
  border-radius: 0 0 20px 20px;
  font-size: 0.75rem;
  color: var(--ion-color-step-600);
}

.halal-disclaimer ion-icon {
  flex-shrink: 0;
  font-size: 1rem;
}

.halal-disclaimer:not(:last-child) {
  padding-bottom: 0;
  border-radius: 0;
}

/* Toggles */
.toggle-label {
  display: flex;
  align-items: center;
  gap: 12px;
  font-weight: 500;
}

.toggle-label ion-icon {
  color: var(--ion-color-carrot);
  font-size: 20px;
}

/* Transitions */
.fade-enter-active, .fade-leave-active {
  transition: opacity 0.3s ease, transform 0.3s ease;
}
.fade-enter-from, .fade-leave-to {
  opacity: 0;
  transform: translateY(-10px);
}

/* Footer */
.save-footer {
  --background: var(--ion-background-color);
  --border-width: 0;
  padding: 8px 16px 24px;
}

.save-btn {
  --border-radius: 16px;
  height: 52px;
  font-weight: 700;
  margin: 0;
}

/* Dark mode */
.ion-palette-dark .form-card {
  background: var(--ion-color-step-100);
}
</style>
