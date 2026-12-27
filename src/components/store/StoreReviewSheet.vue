<template>
  <!-- Rate a product: used on the product page and from the receipt's "Rate your order". -->
  <ion-modal :is-open="!!product" @didDismiss="$emit('close')" :initial-breakpoint="0.6" :breakpoints="[0, 0.6, 0.85]">
    <ion-header class="ion-no-border">
      <ion-toolbar>
        <ion-title>{{ existing ? $t('store.editReview') : $t('store.writeReview') }}</ion-title>
        <ion-buttons slot="end">
          <ion-button :aria-label="$t('common.close')" @click="$emit('close')">
            <ion-icon :icon="closeOutline" />
          </ion-button>
        </ion-buttons>
      </ion-toolbar>
    </ion-header>
    <ion-content class="ion-padding review-content">
      <p v-if="product" class="review-product">{{ localized(product.name_zh, product.name) }}</p>
      <h3>{{ $t('store.yourRating') }}</h3>
      <div class="star-buttons">
        <button
          v-for="star in 5"
          :key="star"
          type="button"
          :class="['star-btn', { 'star-active': star <= rating }]"
          :aria-label="`${star} / 5`"
          :aria-pressed="star === rating"
          @click="rating = star"
        >★</button>
      </div>
      <h3>{{ $t('store.yourComment') }}</h3>
      <ion-textarea v-model="comment" :aria-label="$t('store.yourComment')" :placeholder="$t('store.yourComment')" :rows="4" class="review-textarea" />
      <ion-button expand="block" color="carrot" class="submit-btn" data-testid="review-submit" :disabled="rating === 0 || saving" @click="submit">
        <ion-spinner v-if="saving" name="crescent" />
        <template v-else>{{ $t('store.submitReview') }}</template>
      </ion-button>
    </ion-content>
  </ion-modal>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import { IonModal, IonHeader, IonToolbar, IonTitle, IonButtons, IonButton, IonIcon, IonContent, IonTextarea, IonSpinner, toastController } from '@ionic/vue'
import { closeOutline } from 'ionicons/icons'
import { useI18n } from 'vue-i18n'
import { ActivityLogService } from '@/services/ActivityLogService'
import { marketplaceErrorMessage, saveReview, type MyReview } from '@/services/MarketplaceService'
import { useUnreviewedOrders } from '@/composables/useUnreviewedOrders'

const props = defineProps<{
  /** The product to rate; null keeps the sheet closed. */
  product: { id: string; name?: string | null; name_zh?: string | null } | null
  existing: MyReview | null
  userId: string | null
}>()
const emit = defineEmits<{ (e: 'close'): void; (e: 'saved', productId: string): void }>()

const { t, locale } = useI18n()
const rating = ref(0)
const comment = ref('')
const saving = ref(false)

watch(() => props.product?.id, (id) => {
  if (!id) return
  rating.value = props.existing?.rating ?? 0
  comment.value = props.existing?.comment ?? ''
}, { immediate: true })

function localized(zh?: string | null, en?: string | null) {
  return (locale.value === 'zh' ? zh || en : en || zh) || ''
}

async function submit() {
  if (!props.product || !props.userId || rating.value === 0 || saving.value) return
  const productId = props.product.id
  const isEdit = !!props.existing
  saving.value = true
  try {
    await saveReview({ userId: props.userId, productId, rating: rating.value, comment: comment.value.trim() || null, existingId: props.existing?.id })
    ActivityLogService.log('store_review_saved', { product_id: productId, rating: rating.value, edit: isEdit })
    emit('saved', productId)
    useUnreviewedOrders().refreshUnreviewed(true)
    emit('close')
    await toast(isEdit ? t('store.reviewUpdated') : t('store.reviewSubmitted'), 'success')
  } catch (err) {
    // The sheet stays open, so nothing the user wrote is lost.
    await toast(marketplaceErrorMessage(err), 'danger')
  } finally {
    saving.value = false
  }
}

async function toast(message: string, color: string) {
  const el = await toastController.create({ message, duration: 2500, color, position: 'bottom' })
  await el.present()
}
</script>

<style scoped>
.review-content { --background: var(--ion-background-color); }
.review-product { margin: 0 0 16px; font-size: 0.9rem; color: var(--ion-color-medium); }
h3 { margin: 0 0 10px; font-size: 0.95rem; font-weight: 700; color: var(--ion-text-color); }
.star-buttons { display: flex; gap: 4px; margin-bottom: 20px; }
.star-btn { min-width: 44px; min-height: 44px; padding: 0; border: 0; background: none; font-size: 2.1rem; line-height: 1; color: rgba(128, 128, 128, 0.45); cursor: pointer; }
.star-btn.star-active { color: #f5a623; }
.review-textarea { --background: var(--card-bg); --padding-start: 14px; --padding-end: 14px; border: 1px solid var(--card-border); border-radius: var(--radius-md); }
.submit-btn { --color: #000; margin-top: 18px; font-weight: 700; text-transform: none; letter-spacing: 0; }
</style>
