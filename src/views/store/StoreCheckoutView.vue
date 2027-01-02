<template>
  <ion-page>
    <ion-header>
      <app-header :title="$t('store.checkout')" :showBack="true" icon="none" />
    </ion-header>

    <ion-content :fullscreen="true">
      <div class="checkout-wrapper" style="position: relative; min-height: 100%;">
        <div v-if="isUnderConstruction" class="test-phase-banner" style="margin-bottom: 0;">
          <ion-icon :icon="warningOutline" class="test-phase-icon" />
          <span>{{ $t('store.testPhaseDisclaimer') }}</span>
        </div>

        <div v-if="loadingStores" class="ion-text-center ion-padding">
          <ion-spinner name="dots" />
        </div>

        <template v-else-if="currentStore">
          <!-- Pre-order (drop) -->
          <div v-if="dropRow" class="section-card drop-banner">
            <h3 class="section-title">{{ $t('marketplace.checkout.preorder') }}: {{ localized(dropRow.title_zh, dropRow.title) }}</h3>
            <p class="field-hint flush">{{ $t('marketplace.drop.closesIn', { time: timeLeft(dropRow.closes_at) }) }}</p>
          </div>

          <!-- One store per order -->
          <div v-if="storeGroups.length > 1 && !dropRow" class="section-card">
            <h3 class="section-title">{{ $t('marketplace.checkout.pickStoreTitle') }}</h3>
            <p class="field-hint flush">{{ $t('marketplace.checkout.pickStoreHint', { n: storeGroups.length }) }}</p>
            <div class="store-chips">
              <button
                v-for="g in storeGroups" :key="g.store.id" type="button"
                :class="['store-chip', { selected: g.store.id === currentStore.id }]"
                @click="selectedStoreId = g.store.id"
              >
                {{ localized(g.store.name_zh, g.store.name) }} · {{ g.items.length }}
              </button>
            </div>
          </div>

          <!-- Order summary -->
          <div class="section-card">
            <h3 class="section-title">
              <ion-icon :icon="storefrontOutline" class="title-icon" />
              {{ localized(currentStore.name_zh, currentStore.name) }}
            </h3>
            <ion-list lines="none">
              <ion-item v-for="item in currentItems" :key="cartLineKey(item)" class="order-item">
                <ion-thumbnail slot="start">
                  <img :src="item.image || '/favicon-32x32.png'" :alt="item.name" />
                </ion-thumbnail>
                <ion-label>
                  <h3>{{ item.name }}<template v-if="item.size"> ({{ item.size }})</template></h3>
                  <div class="item-stepper-row">
                    <span class="item-unit-price">{{ $t('store.twd') }}{{ formatPrice(item.price) }}</span>
                    <div class="quantity-stepper">
                      <ion-button fill="clear" color="medium" @click="updateQty(item.productId, item.quantity - 1, item.size)" class="stepper-btn" :aria-label="$t('marketplace.checkout.less')">
                        <ion-icon :icon="removeOutline" slot="icon-only" />
                      </ion-button>
                      <span class="quantity-text">{{ item.quantity }}</span>
                      <ion-button fill="clear" color="medium" @click="updateQty(item.productId, item.quantity + 1, item.size)" class="stepper-btn" :aria-label="$t('marketplace.checkout.more')">
                        <ion-icon :icon="addOutline" slot="icon-only" />
                      </ion-button>
                    </div>
                  </div>
                </ion-label>
                <div slot="end" class="item-actions">
                  <span class="item-total">{{ $t('store.twd') }}{{ formatPrice(item.price * item.quantity) }}</span>
                  <ion-button fill="clear" color="danger" @click="removeItem(item.productId, item.size)" class="remove-btn" :aria-label="$t('marketplace.checkout.remove')">
                    <ion-icon :icon="trashOutline" slot="icon-only" />
                  </ion-button>
                </div>
              </ion-item>
            </ion-list>
            <p class="field-hint flush">{{ $t('marketplace.checkout.priceNote') }}</p>
          </div>

          <!-- Payment -->
          <div class="section-card">
            <h3 class="section-title">{{ $t('marketplace.checkout.paymentTitle') }}</h3>
            <ion-radio-group v-model="selectedPayment">
              <ion-item v-for="m in paymentOptions" :key="m.key" class="choice-option" lines="none" :disabled="!m.available">
                <ion-icon :icon="m.icon" slot="start" class="choice-icon" />
                <ion-label class="ion-text-wrap">
                  <h3>{{ $t('marketplace.payment.' + m.key) }}</h3>
                  <p>{{ m.available ? $t('marketplace.payment.' + m.key + '_desc') : $t('marketplace.payment.comingSoon') }}</p>
                </ion-label>
                <ion-radio slot="end" :value="m.key" :disabled="!m.available" />
              </ion-item>
            </ion-radio-group>
            <p v-if="availablePayments.length === 0" class="field-hint flush">{{ $t('marketplace.checkout.noPayment') }}</p>
          </div>

          <!-- Delivery -->
          <div class="section-card">
            <h3 class="section-title">{{ $t('store.deliveryMethod') }}</h3>
            <p v-if="deliveryOptions.length === 0" class="field-hint flush">{{ $t('marketplace.checkout.noDelivery') }}</p>
            <ion-radio-group v-else v-model="selectedDelivery">
              <ion-item v-for="m in deliveryOptions" :key="m.key" class="choice-option" lines="none">
                <ion-icon :icon="m.icon" slot="start" class="choice-icon" />
                <ion-label class="ion-text-wrap">
                  <h3>
                    {{ $t('marketplace.delivery.' + m.key) }}
                    <span v-if="m.fee > 0" class="fee-tag">+{{ $t('store.twd') }}{{ formatPrice(m.fee) }}</span>
                    <span v-else class="fee-tag free">{{ $t('store.free') }}</span>
                  </h3>
                  <p>{{ $t('marketplace.delivery.' + m.key + '_desc') }}</p>
                </ion-label>
                <ion-radio slot="end" :value="m.key" />
              </ion-item>
            </ion-radio-group>
            <!-- Meet-up: fixed places to pick from, or a note that the place is agreed in the chat. -->
            <template v-if="selectedDelivery === 'cod_meetup'">
              <template v-if="meetPlaces.length">
                <p class="field-hint">{{ $t('marketplace.checkout.pickMeetPlace') }}</p>
                <ion-radio-group v-model="meetPlace">
                  <ion-item v-for="(p, i) in meetPlaces" :key="i" class="choice-option" lines="none">
                    <ion-icon :icon="locationOutline" slot="start" class="choice-icon" />
                    <ion-label class="ion-text-wrap">
                      <h3>{{ p.name }}</h3>
                      <p v-if="p.address">{{ p.address }}</p>
                      <p v-if="p.note">{{ p.note }}</p>
                      <a v-if="placeMapsUrl(p)" class="place-map" :href="placeMapsUrl(p)!" target="_blank" rel="noopener" @click.stop>{{ $t('marketplace.chatOrder.openMaps') }}</a>
                    </ion-label>
                    <ion-radio slot="end" :value="i" />
                  </ion-item>
                </ion-radio-group>
              </template>
              <p v-else class="field-hint">{{ $t('marketplace.checkout.flexibleMeet') }}</p>
            </template>
            <div v-if="currentStore.pickup_note && !needsAddress(selectedDelivery) && selectedDelivery !== 'cod_meetup'" class="pickup-note">
              <ion-icon :icon="informationCircleOutline" />
              <span>{{ currentStore.pickup_note }}</span>
            </div>
          </div>

          <!-- Buyer details -->
          <div class="section-card">
            <h3 class="section-title">{{ $t('store.buyerInfo') }}</h3>
            <ion-item class="form-item">
              <ion-input v-model="buyerName" label-placement="stacked" :maxlength="100" autocomplete="name">
                <div slot="label">{{ $t('store.buyerName') }} <span class="required-star">*</span></div>
              </ion-input>
            </ion-item>
            <ion-item class="form-item">
              <ion-input v-model="buyerPhone" label-placement="stacked" type="tel" :maxlength="30" autocomplete="tel">
                <div slot="label">{{ $t('store.buyerPhone') }} <span class="required-star">*</span></div>
              </ion-input>
            </ion-item>
            <ion-item class="form-item">
              <ion-input v-model="buyerEmail" :label="$t('marketplace.checkout.emailOptional')" label-placement="stacked" type="email" :maxlength="200" autocomplete="email" />
            </ion-item>
            <ion-item v-if="needsAddress(selectedDelivery)" class="form-item">
              <ion-textarea v-model="shippingAddress" label-placement="stacked" :rows="3" :maxlength="300" autocomplete="street-address">
                <div slot="label">{{ $t('store.shippingAddress') }} <span class="required-star">*</span></div>
              </ion-textarea>
            </ion-item>
            <ion-item v-else class="form-item">
              <ion-input v-model="pickupSlot" :label="$t('marketplace.checkout.pickupSlot')" :placeholder="$t('marketplace.checkout.pickupSlotHint')" label-placement="stacked" :maxlength="120" />
            </ion-item>
            <ion-item class="form-item">
              <ion-textarea v-model="note" :label="$t('store.note')" label-placement="stacked" :rows="2" :maxlength="500" />
            </ion-item>
          </div>

          <!-- Totals + what happens next -->
          <div class="section-card">
            <div class="fee-row">
              <span>{{ $t('store.cartSubtotal') }}</span>
              <span>{{ $t('store.twd') }}{{ formatPrice(subtotal) }}</span>
            </div>
            <div class="fee-row">
              <span>{{ $t('store.shippingFee') }}</span>
              <span>{{ fee > 0 ? $t('store.twd') + formatPrice(fee) : $t('store.free') }}</span>
            </div>
            <div class="total-row">
              <span>{{ $t('store.cartTotal') }}</span>
              <span class="total-price">{{ $t('store.twd') }}{{ formatPrice(subtotal + fee) }}</span>
            </div>
            <div class="next-steps">
              <h4>{{ $t('marketplace.checkout.nextTitle') }}</h4>
              <ol>
                <li>{{ $t('marketplace.checkout.next1') }}</li>
                <li>{{ selectedPayment === 'bank_transfer' ? $t('marketplace.checkout.next2Transfer') : $t('marketplace.checkout.next2Cash') }}</li>
                <li>{{ $t('marketplace.checkout.next3') }}</li>
              </ol>
              <p class="field-hint flush">{{ $t('marketplace.checkout.sellerResponsible') }}</p>
            </div>
          </div>
        </template>

        <div v-else class="empty-state">
          <ion-icon :icon="cartOutline" class="empty-icon" />
          <p>{{ $t('store.cartEmpty') }}</p>
          <ion-button fill="outline" color="carrot" @click="router.push('/store')">{{ $t('store.backToStore') }}</ion-button>
        </div>
      </div>
    </ion-content>

    <ion-footer v-if="currentStore">
      <ion-toolbar class="checkout-footer">
        <p v-if="planNote" class="store-full">{{ planNote }}</p>
        <ion-button
          expand="block" color="carrot" class="place-order-btn"
          @click="placeOrder"
          :disabled="isUnderConstruction || !!planNote || submitting || currentItems.length === 0 || !selectedPayment || !selectedDelivery"
        >
          <ion-spinner v-if="submitting" name="crescent" slot="start" />
          {{ isUnderConstruction ? $t('store.purchasesDisabled') : (submitting ? $t('store.saving') : $t('marketplace.checkout.sendOrder')) }}
        </ion-button>
      </ion-toolbar>
    </ion-footer>
  </ion-page>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import {
  IonPage, IonHeader, IonContent, IonFooter, IonToolbar, IonButton, IonList, IonItem, IonLabel,
  IonThumbnail, IonInput, IonTextarea, IonSpinner, IonIcon, IonRadio, IonRadioGroup, toastController
} from '@ionic/vue'
import {
  warningOutline, storefrontOutline, cartOutline, trashOutline, addOutline, removeOutline, cashOutline,
  businessOutline, cardOutline, peopleOutline, walkOutline, locationOutline, bicycleOutline, cubeOutline, informationCircleOutline
} from 'ionicons/icons'
import AppHeader from '@/components/AppHeader.vue'
import { supabase } from '@/plugins/supabaseClient'
import { getMyPrivateProfile } from '@/services/PrivateProfileService'
import { useStoreCart, cartLineKey, type CartItem } from '@/composables/useStoreCart'
import { ActivityLogService } from '@/services/ActivityLogService'
import { MERCHANT_STORE_PUBLIC_COLUMNS } from '@/utils/merchantStore'
import {
  DIRECT_DELIVERY_METHODS, DIRECT_PAYMENT_METHODS, type CodPlace, deliveryFee, needsAddress, placeMarketplaceOrder, placeMapsUrl,
  marketplaceErrorMessage, getDropItems, getStorePlanUsage, type StorePlanUsage, timeLeft, type DirectDeliveryMethod, type PaymentMethod
} from '@/services/MarketplaceService'
import { useI18n } from 'vue-i18n'

const { t, locale } = useI18n()
const router = useRouter()
const route = useRoute()
const { items: cartItems, removeItem, updateQty } = useStoreCart()

const isUnderConstruction = computed(() => import.meta.env.VITE_STORE_UNDER_CONSTRUCTION === 'true')

const buyerName = ref('')
const buyerEmail = ref('')
const buyerPhone = ref('')
const shippingAddress = ref('')
const pickupSlot = ref('')
const meetPlace = ref<number | null>(null)
const note = ref('')
const submitting = ref(false)

const loadingStores = ref(true)
const stores = ref<Record<string, any>>({})
/** product id -> { store id, current server price } */
const productInfo = ref<Record<string, { storeId: string; price: number }>>({})
const selectedStoreId = ref<string | null>(typeof route.query.store === 'string' ? route.query.store : null)
const dropId = computed(() => (typeof route.query.drop === 'string' ? route.query.drop : null))

const selectedPayment = ref<PaymentMethod | ''>('')
const selectedDelivery = ref<DirectDeliveryMethod | ''>('')

const storeGroups = computed(() => {
  const groups: Record<string, { store: any; items: CartItem[] }> = {}
  for (const item of cartItems.value) {
    const info = productInfo.value[item.productId]
    const store = info && stores.value[info.storeId]
    if (!store) continue
    ;(groups[store.id] ||= { store, items: [] }).items.push(item)
  }
  return Object.values(groups)
})

const currentGroup = computed(() =>
  storeGroups.value.find(g => g.store.id === selectedStoreId.value) || storeGroups.value[0] || null)
const currentStore = computed(() => currentGroup.value?.store || null)
// Fixed meeting places of the store (only when it uses fixed places).
// Must stay below currentStore: watch() reads it straight away.
const meetPlaces = computed<CodPlace[]>(() => {
  const st: any = currentStore.value
  return st?.cod_mode === 'fixed' && Array.isArray(st?.cod_places) ? st.cod_places : []
})
watch(meetPlaces, list => { meetPlace.value = list.length === 1 ? 0 : null })
// With a drop, only the drop's items go into this order; anything else stays in the cart.
const dropRow = ref<any>(null)
const dropProductIds = ref<Set<string> | null>(null)
const currentItems = computed(() => {
  const list = currentGroup.value?.items || []
  return dropProductIds.value ? list.filter(i => dropProductIds.value!.has(i.productId)) : list
})

// Show the server's current price, not the one saved in the cart when the item was added.
const subtotal = computed(() => currentItems.value.reduce((sum, i) => sum + (productInfo.value[i.productId]?.price ?? i.price) * i.quantity, 0))
const fee = computed(() => (currentStore.value && selectedDelivery.value ? deliveryFee(currentStore.value, selectedDelivery.value) : 0))

const PAYMENT_ICONS: Record<string, string> = { cash: cashOutline, bank_transfer: businessOutline, ecpay_cvs: storefrontOutline, ecpay_online: cardOutline }
const DELIVERY_ICONS: Record<string, string> = { pickup: walkOutline, cod_meetup: peopleOutline, seller_delivery: bicycleOutline, seller_ships: cubeOutline }

const availablePayments = computed<PaymentMethod[]>(() => {
  const methods: string[] = currentStore.value?.payment_methods || ['cash']
  return DIRECT_PAYMENT_METHODS.filter(m => methods.includes(m))
})
const paymentOptions = computed(() => [
  ...availablePayments.value.map(key => ({ key, icon: PAYMENT_ICONS[key], available: true })),
  // ECPay methods are listed so buyers know they are coming; they cannot be picked yet.
  { key: 'ecpay_cvs', icon: PAYMENT_ICONS.ecpay_cvs, available: false },
  { key: 'ecpay_online', icon: PAYMENT_ICONS.ecpay_online, available: false },
])

const deliveryOptions = computed(() => {
  const opts: string[] = Array.isArray(currentStore.value?.delivery_options) ? currentStore.value.delivery_options : []
  return DIRECT_DELIVERY_METHODS.filter(m => opts.includes(m)).map(key => ({ key, icon: DELIVERY_ICONS[key], fee: deliveryFee(currentStore.value, key) }))
})

// The store's monthly limit: say so before the buyer fills in the form, not after sending.
const plan = ref<StorePlanUsage | null>(null)
async function loadPlan() {
  const id = currentStore.value?.id
  const usage = id ? await getStorePlanUsage(id).catch(() => null) : null
  if (currentStore.value?.id === id) plan.value = usage
}
watch(() => currentStore.value?.id, () => { plan.value = null; loadPlan() }, { immediate: true })
const planNote = computed(() => {
  if (!plan.value) return ''
  if (plan.value.full) return t('marketplace.errors.monthly_limit')
  const count = currentItems.value.reduce((n, i) => n + i.quantity, 0)
  return count > plan.value.items_left ? t('marketplace.plan.itemsLeft', { n: plan.value.items_left }, plan.value.items_left) : ''
})

watch(currentStore, store => {
  if (!store) return
  if (!availablePayments.value.includes(selectedPayment.value as PaymentMethod)) selectedPayment.value = availablePayments.value[0] || ''
  if (!deliveryOptions.value.some(d => d.key === selectedDelivery.value)) selectedDelivery.value = (deliveryOptions.value[0]?.key as DirectDeliveryMethod) || ''
}, { immediate: true })

function formatPrice(price: number) {
  return Number(price).toLocaleString()
}

function localized(zh: string | null | undefined, en: string | null | undefined): string {
  return (locale.value === 'zh' ? zh || en : en || zh) || ''
}

async function toast(message: string, color = 'warning') {
  const el = await toastController.create({ message, duration: 3000, color, position: 'bottom' })
  el.present()
}

async function loadStores() {
  loadingStores.value = true
  try {
    const ids = cartItems.value.map(i => i.productId)
    if (ids.length === 0) return
    const { data: products } = await supabase.from('store_products').select('id, store_id, price').in('id', ids)
    const info: Record<string, { storeId: string; price: number }> = {}
    for (const p of products || []) if (p.store_id) info[p.id] = { storeId: p.store_id, price: Number(p.price) }
    productInfo.value = info
    const storeIds = [...new Set(Object.values(info).map(i => i.storeId))]
    if (storeIds.length === 0) return
    const { data: rows } = await supabase.from('merchant_stores').select(MERCHANT_STORE_PUBLIC_COLUMNS).in('id', storeIds).eq('is_active', true)
    stores.value = Object.fromEntries(((rows || []) as any[]).map(s => [s.id, s]))
    if (dropId.value) {
      const [{ data: d }, dropItems] = await Promise.all([
        supabase.from('store_drops').select('id, store_id, title, title_zh, closes_at, status').eq('id', dropId.value).maybeSingle(),
        getDropItems(dropId.value).catch(() => []),
      ])
      dropRow.value = d
      dropProductIds.value = d ? new Set(dropItems.map(i => i.product_id)) : null
      if (d) selectedStoreId.value = d.store_id
    }
  } catch (e) {
    console.error('Checkout: failed to load stores', e)
  } finally {
    loadingStores.value = false
  }
}

onMounted(async () => {
  const { data: { session } } = await supabase.auth.getSession()
  if (session?.user) {
    buyerEmail.value = session.user.email || ''
    buyerName.value = session.user.user_metadata?.full_name || session.user.user_metadata?.name || ''
    const privateProfile = await getMyPrivateProfile()
    if (privateProfile?.phone) buyerPhone.value = privateProfile.phone
  }
  await loadStores()
  ActivityLogService.log('store_checkout_page_open')
})

async function placeOrder() {
  if (isUnderConstruction.value || submitting.value || !currentStore.value) return
  if (!buyerName.value.trim() || buyerPhone.value.trim().length < 6) return toast(t('marketplace.checkout.needNamePhone'))
  if (needsAddress(selectedDelivery.value) && shippingAddress.value.trim().length < 5) return toast(t('marketplace.errors.address_required'))
  if (!selectedPayment.value || !selectedDelivery.value) return
  if (selectedDelivery.value === 'cod_meetup' && meetPlaces.value.length && meetPlace.value === null) return toast(t('marketplace.errors.meet_place_required'))

  submitting.value = true
  const store = currentStore.value
  const items = currentItems.value.map(i => ({ productId: i.productId, quantity: i.quantity, size: i.size }))
  try {
    const orderId = await placeMarketplaceOrder({
      storeId: store.id,
      items,
      paymentMethod: selectedPayment.value,
      deliveryMethod: selectedDelivery.value,
      buyerName: buyerName.value.trim(),
      buyerPhone: buyerPhone.value.trim(),
      buyerEmail: buyerEmail.value.trim(),
      shippingAddress: needsAddress(selectedDelivery.value) ? shippingAddress.value.trim() : null,
      pickupSlot: needsAddress(selectedDelivery.value) ? null : pickupSlot.value.trim(),
      note: note.value.trim(),
      dropId: dropRow.value ? dropId.value : null,
      meetPlace: selectedDelivery.value === 'cod_meetup' && meetPlaces.value.length ? meetPlace.value : null,
    })
    ActivityLogService.log('store_order_submit', { order_id: orderId, payment_method: selectedPayment.value, delivery_method: selectedDelivery.value })
    // Only this store's items leave the cart; items from other stores stay for their own checkout.
    for (const i of items) removeItem(i.productId, i.size)
    await toast(t('marketplace.checkout.sent'), 'success')
    // The order was posted into the chat with the seller: open it there.
    const { data: placed } = await supabase.from('store_orders').select('conversation_id').eq('id', orderId).maybeSingle()
    if ((placed as any)?.conversation_id) router.replace(`/store/chat/${(placed as any).conversation_id}`)
    else router.replace({ path: '/store/my-orders', query: { order: orderId } })
  } catch (err) {
    ActivityLogService.log('store_checkout_failed', { error_message: (err as any)?.message })
    toast(marketplaceErrorMessage(err), 'danger')
    // Prices or stock may have changed on the server: reload what we show.
    loadStores()
    loadPlan()
  } finally {
    submitting.value = false
  }
}
</script>

<style scoped>
.store-full { margin: 0 0 8px; text-align: center; font-size: 0.85rem; color: var(--ion-text-color); }
.checkout-wrapper {
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.section-card {
  background: #ffffff;
  border-radius: 16px;
  padding: 16px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.06);
}

.section-title {
  font-size: 1rem;
  font-weight: 700;
  margin: 0 0 12px;
  color: var(--ion-text-color);
}

.order-item {
  --padding-start: 0;
  --inner-padding-end: 0;
}

.order-item ion-thumbnail {
  --size: 48px;
  --border-radius: 10px;
}

.item-total {
  font-weight: 600;
  color: var(--ion-text-color);
  font-size: 0.9rem;
}

.item-actions {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  justify-content: center;
  gap: 4px;
}

.item-stepper-row {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 6px;
}

.item-unit-price {
  color: var(--ion-color-medium);
  font-size: 0.85rem;
}

.quantity-stepper {
  display: flex;
  align-items: center;
  background: var(--ion-color-light, #f4f5f8);
  border-radius: 8px;
  padding: 2px;
}

.ion-palette-dark .quantity-stepper {
  background: rgba(255, 255, 255, 0.05);
}

.stepper-btn {
  --padding-start: 4px;
  --padding-end: 4px;
  height: 24px;
  min-width: 24px;
  margin: 0;
}

.quantity-text {
  font-size: 0.85rem;
  font-weight: 600;
  min-width: 24px;
  text-align: center;
  color: var(--ion-text-color);
}

.remove-btn {
  --padding-start: 4px;
  --padding-end: 4px;
  height: 24px;
  margin: 0;
}

.total-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 12px 0 0;
  border-top: 1px solid var(--ion-color-light-shade, #e0e0e0);
  margin-top: 12px;
  font-weight: 600;
  font-size: 1rem;
}

.total-price {
  font-size: 1.2rem;
  font-weight: 800;
  color: var(--ion-color-carrot);
}

.form-item {
  --padding-start: 0;
  --inner-padding-end: 0;
  --background: transparent;
  margin-bottom: 4px;
}

.checkout-footer {
  --background: var(--ion-background-color);
  --border-width: 0;
  box-shadow: 0 -2px 12px rgba(0, 0, 0, 0.06);
}

.place-order-btn {
  margin: 8px 16px;
  --border-radius: 14px;
  font-weight: 600;
  font-size: 1rem;
  height: 50px;
}




/* Dark mode */
.ion-palette-dark .section-card {
  background: var(--ion-color-step-100, #1e1e1e);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.2);
}

.ion-palette-dark .total-row {
  border-top-color: rgba(255, 255, 255, 0.1);
}

.conditional-fields {
  padding: 8px 0 0;
}

.field-hint {
  font-size: 0.8rem;
  color: var(--ion-color-medium);
  padding: 6px 16px;
  margin: 0;
}

.delivery-option {
  --background: transparent;
  margin-bottom: 2px;
}

/* CVS Store Picker */
.pick-store-btn {
  margin: 8px 16px;
  --border-radius: 12px;
  font-weight: 600;
  height: 48px;
}

.cvs-store-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 16px;
  margin: 8px 0;
  background: rgba(var(--ion-color-carrot-rgb, 255, 152, 0), 0.08);
  border-radius: 14px;
  border: 1px solid rgba(var(--ion-color-carrot-rgb, 255, 152, 0), 0.2);
}

.cvs-store-header {
  display: flex;
  align-items: center;
  gap: 12px;
  flex: 1;
}

.cvs-store-icon {
  font-size: 28px;
  color: var(--ion-color-carrot);
  flex-shrink: 0;
}

.cvs-store-details h4 {
  margin: 0;
  font-size: 0.95rem;
  font-weight: 700;
  color: var(--ion-text-color);
}

.cvs-store-details p {
  margin: 2px 0 0;
  font-size: 0.78rem;
  color: var(--ion-color-medium);
}

.required-star {
  color: var(--ion-color-danger);
  margin-left: 2px;
  font-weight: bold;
}

/* Shipping fee tags */
.fee-tag {
  display: inline-block;
  margin-left: 6px;
  padding: 1px 6px;
  border-radius: 6px;
  font-size: 0.72rem;
  font-weight: 700;
  background: rgba(var(--ion-color-carrot-rgb, 255, 152, 0), 0.12);
  color: var(--ion-color-carrot);
}
.fee-tag.free {
  background: rgba(var(--ion-color-success-rgb, 45, 211, 111), 0.12);
  color: var(--ion-color-success);
}

/* Fee breakdown rows */
.fee-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 4px 0;
  font-size: 0.88rem;
  color: var(--ion-color-medium);
}

/* COD toggle */
.cod-option {
  margin: 8px 0 4px;
  background: rgba(var(--ion-color-success-rgb, 45, 211, 111), 0.06);
  border-radius: 12px;
  border: 1px solid rgba(var(--ion-color-success-rgb, 45, 211, 111), 0.15);
}

.cod-toggle-item {
  --background: transparent;
  --padding-start: 12px;
  --inner-padding-end: 12px;
}

/* Marketplace 2.2 */
.flush { padding: 0; margin: 4px 0 0; }
.drop-banner { border: 1px solid var(--ion-color-carrot); }
.title-icon { vertical-align: -3px; margin-right: 6px; color: var(--ion-color-carrot); }
.store-chips { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
.store-chip {
  border: 1px solid var(--ion-color-carrot);
  background: transparent;
  color: var(--ion-text-color);
  border-radius: 20px;
  padding: 6px 12px;
  font-size: 0.82rem;
  font-weight: 600;
}
.store-chip.selected { background: var(--ion-color-carrot); color: #000; }
.choice-option { --background: transparent; --padding-start: 0; --inner-padding-end: 0; margin-bottom: 2px; }
.choice-option h3 { font-weight: 600; margin: 0; font-size: 0.95rem; }
.choice-option p { color: var(--ion-color-medium); margin: 2px 0 0; font-size: 0.8rem; }
.choice-icon { font-size: 20px; margin-right: 10px; color: var(--ion-color-carrot); }
.pickup-note {
  display: flex; gap: 8px; align-items: flex-start; margin-top: 8px; padding: 10px 12px;
  border-radius: 12px; background: rgba(var(--ion-color-carrot-rgb), 0.08); font-size: 0.85rem; color: var(--ion-text-color);
}
.pickup-note ion-icon { font-size: 18px; flex-shrink: 0; color: var(--ion-color-carrot); }
.next-steps { margin-top: 14px; padding-top: 12px; border-top: 1px dashed var(--ion-color-light-shade, #e0e0e0); }
.next-steps h4 { margin: 0 0 6px; font-size: 0.9rem; font-weight: 700; color: var(--ion-text-color); }
.next-steps ol { margin: 0; padding-left: 18px; font-size: 0.84rem; color: var(--ion-text-color); line-height: 1.5; }
.empty-state { display: flex; flex-direction: column; align-items: center; padding: 60px 20px; color: var(--ion-color-medium); }
.empty-icon { font-size: 64px; margin-bottom: 16px; opacity: 0.5; }
.place-map { display: inline-block; margin-top: 4px; color: var(--ion-color-carrot); font-size: 13px; font-weight: 600; }
</style>
