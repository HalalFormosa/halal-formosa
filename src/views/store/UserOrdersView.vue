<template>
  <ion-page>
    <ion-header>
      <app-header :title="$t('store.myOrders')" :showBack="true" icon="none">
        <template #end>
          <ion-button @click="toggleDarkPalette(!isDark)" class="theme-toggle-btn" :aria-label="$t('marketplace.orders.toggleTheme')">
            <ion-icon :icon="isDark ? sunnyOutline : moonOutline" slot="icon-only" />
          </ion-button>
        </template>
      </app-header>
    </ion-header>

    <ion-content :fullscreen="true">
      <div class="user-orders-wrapper" style="position: relative; min-height: 100%; background: var(--ion-background-color);">
        <ion-refresher slot="fixed" @ionRefresh="doRefresh($event)">
          <ion-refresher-content />
        </ion-refresher>

        <div class="status-chips">
          <ion-chip
            v-for="s in statusFilters" :key="s.value"
            :class="['modern-category-chip', { selected: selectedFilter === s.value }]"
            @click="selectedFilter = s.value"
          >
            <ion-icon :icon="s.icon" class="chip-status-icon" />
            {{ s.label }}
          </ion-chip>
        </div>

        <!-- What I bought: completed orders, items and money spent (like a running receipt). -->
        <div v-if="!loading && spent.orders > 0" class="spent-card">
          <div><span class="spent-value">{{ spent.orders }}</span><span class="spent-label">{{ $t('marketplace.receipt.ordersDone') }}</span></div>
          <div><span class="spent-value">{{ spent.items }}</span><span class="spent-label">{{ $t('marketplace.receipt.itemsBought') }}</span></div>
          <div><span class="spent-value">{{ $t('store.twd') }}{{ formatPrice(spent.total) }}</span><span class="spent-label">{{ $t('marketplace.receipt.totalSpent') }}</span></div>
        </div>

        <div class="orders-list" v-if="!loading && filteredOrders.length > 0">
          <div v-for="order in filteredOrders" :key="order.id" :id="'order-' + order.id" class="order-card" @click="toggleExpand(order.id)">
            <div class="order-header">
              <div class="order-id-col">
                <span v-if="unreviewedIds.includes(order.id)" class="review-due"><i class="red-dot" />{{ $t('marketplace.review.rate') }}</span>
                <span class="order-store" v-if="order.merchant_stores">
                  <ion-icon :icon="storefrontOutline" class="store-icon" />
                  {{ localized(order.merchant_stores.name_zh, order.merchant_stores.name) }}
                </span>
                <span class="order-id">#{{ order.id.slice(0, 8).toUpperCase() }}</span>
                <span class="order-date">{{ formatDate(order.created_at) }}</span>
              </div>
              <div class="order-status-col">
                <ion-badge :color="statusColor(order.status)" class="status-badge">
                  <ion-icon :icon="statusIcon(order.status)" class="badge-icon" />
                  {{ statusLabel(order.status) }}
                </ion-badge>
                <span class="order-total">{{ $t('store.twd') }}{{ formatPrice(order.total_amount) }}</span>
              </div>
            </div>

            <div class="status-timeline" v-if="!['cancelled', 'rejected'].includes(order.status)">
              <div v-for="step in timelineFor(order)" :key="step.key"
                :class="['timeline-step', { active: step.reached, current: step.current }]">
                <div class="timeline-dot" />
                <span class="timeline-text">{{ step.label }}</span>
              </div>
              <div class="timeline-line" />
            </div>

            <!-- What the buyer should do now: always visible, no need to expand -->
            <div class="next-hint" v-if="nextHint(order)">
              <ion-icon :icon="informationCircleOutline" />
              <span>{{ nextHint(order) }}</span>
            </div>

            <!-- Finished orders: the receipt is one tap away, no need to expand -->
            <ion-button v-if="order.status === 'completed'" size="small" expand="block" fill="outline" color="carrot" class="receipt-btn" @click.stop="router.push('/store/receipt/' + order.id)">
              <ion-icon :icon="receiptOutline" slot="start" />
              {{ $t('marketplace.chatOrder.viewReceipt') }}
            </ion-button>

            <transition name="slide-down">
              <div v-if="expandedId === order.id" class="order-details" @click.stop>
                <div class="items-section">
                  <div v-for="item in order.store_order_items" :key="item.id" class="order-item-row clickable" @click="navigateToProduct(item.product_id)">
                    <div class="item-img-wrap" v-if="item.store_products?.images?.[0]">
                      <img :src="item.store_products.images[0]" :alt="item.store_products?.name" />
                    </div>
                    <div class="item-info">
                      <span class="item-name">{{ localized(item.store_products?.name_zh, item.store_products?.name) || $t('marketplace.orders.product') }}<template v-if="item.size"> ({{ item.size }})</template></span>
                      <span class="item-qty-price">×{{ item.quantity }} · {{ $t('store.twd') }}{{ formatPrice(item.unit_price * item.quantity) }}</span>
                    </div>
                  </div>
                </div>

                <div class="detail-row" v-if="order.payment_method">
                  <ion-icon :icon="cashOutline" />
                  <span>{{ $t('marketplace.payment.' + order.payment_method) }}</span>
                </div>
                <div class="detail-row" v-if="order.delivery_method">
                  <ion-icon :icon="cubeOutline" />
                  <span>{{ deliveryLabel(order.delivery_method) }}</span>
                </div>
                <div class="detail-row" v-if="order.shipping_fee">
                  <ion-icon :icon="receiptOutline" />
                  <span>{{ $t('store.shippingFee') }}: {{ $t('store.twd') }}{{ formatPrice(order.shipping_fee) }}</span>
                </div>
                <div class="detail-row" v-if="order.shipping_address">
                  <ion-icon :icon="locationOutline" />
                  <span>{{ order.shipping_address }}</span>
                </div>
                <div class="detail-row" v-if="order.pickup_slot">
                  <ion-icon :icon="calendarOutline" />
                  <span>{{ order.pickup_slot }}</span>
                </div>
                <div class="detail-row" v-if="order.merchant_stores?.pickup_note && !order.shipping_address">
                  <ion-icon :icon="locationOutline" />
                  <span>{{ order.merchant_stores.pickup_note }}</span>
                </div>
                <div class="detail-row tracking-row" v-if="order.tracking_number">
                  <ion-icon :icon="barcodeOutline" />
                  <span>{{ $t('store.trackingNumber') }}: <strong>{{ order.tracking_number }}</strong><span v-if="order.courier_name"> · {{ order.courier_name }}</span></span>
                </div>
                <div class="detail-row" v-if="order.seller_note">
                  <ion-icon :icon="chatbubbleOutline" />
                  <span>{{ $t('marketplace.orders.sellerNote') }}: {{ order.seller_note }}</span>
                </div>
                <div class="detail-row" v-if="order.cancel_reason">
                  <ion-icon :icon="closeOutline" />
                  <span>{{ order.cancel_reason }}</span>
                </div>

                <!-- Bank transfer: details only after the seller accepted -->
                <div v-if="order.payment_method === 'bank_transfer' && ['accepted', 'payment_sent'].includes(order.status)" class="bank-box">
                  <h4>{{ $t('marketplace.orders.bankTitle') }}</h4>
                  <div v-if="bankLoading[order.id]" class="ion-text-center"><ion-spinner name="dots" /></div>
                  <template v-else-if="bankDetails[order.id]">
                    <div class="bank-line"><span>{{ $t('marketplace.bank.bankCode') }}</span><strong>{{ bankDetails[order.id]!.bank_code }} {{ bankDetails[order.id]!.bank_name || '' }}</strong></div>
                    <div class="bank-line" v-if="bankDetails[order.id]!.branch_name"><span>{{ $t('marketplace.bank.branch') }}</span><strong>{{ bankDetails[order.id]!.branch_name }}</strong></div>
                    <div class="bank-line"><span>{{ $t('marketplace.bank.accountName') }}</span><strong>{{ bankDetails[order.id]!.account_name }}</strong></div>
                    <div class="bank-line">
                      <span>{{ $t('marketplace.bank.accountNumber') }}</span>
                      <strong class="mono">{{ bankDetails[order.id]!.account_number }}</strong>
                      <ion-button size="small" fill="clear" color="carrot" @click="copy(bankDetails[order.id]!.account_number)">{{ $t('marketplace.orders.copy') }}</ion-button>
                    </div>
                    <div class="bank-line"><span>{{ $t('marketplace.orders.amount') }}</span><strong>{{ $t('store.twd') }}{{ formatPrice(bankDetails[order.id]!.amount) }}</strong></div>
                    <p class="field-hint">{{ $t('marketplace.orders.bankWarning') }}</p>
                  </template>
                  <p v-else class="field-hint">{{ $t('marketplace.orders.bankMissing') }}</p>

                  <div v-if="order.status === 'accepted'" class="paid-form">
                    <ion-item class="form-item" lines="full">
                      <ion-input v-model="paidReference[order.id]" :label="$t('marketplace.orders.reference')" :placeholder="$t('marketplace.orders.referenceHint')" label-placement="stacked" :maxlength="30" />
                    </ion-item>
                    <label class="proof-picker">
                      <input type="file" accept="image/*" @change="onProofPicked(order.id, $event)" />
                      <ion-icon :icon="imageOutline" />
                      {{ proofFile[order.id]?.name || $t('marketplace.orders.addScreenshot') }}
                    </label>
                    <ion-button expand="block" color="carrot" class="black-text" :disabled="busyId === order.id" @click="markPaid(order)">
                      <ion-spinner v-if="busyId === order.id" name="crescent" slot="start" />
                      {{ $t('marketplace.orders.iHavePaid') }}
                    </ion-button>
                  </div>
                  <p v-else class="field-hint">{{ $t('marketplace.orders.paymentSentAt', { ref: order.payment_reference }) }}</p>
                </div>

                <div class="order-actions">
                  <ion-button v-if="order.status === 'delivered'" size="small" color="carrot" class="black-text" :disabled="busyId === order.id" @click="confirmReceived(order)">
                    <ion-icon :icon="checkmarkCircleOutline" slot="start" />
                    {{ $t('marketplace.chatOrder.received') }}
                  </ion-button>
                  <ion-button v-if="order.status !== 'completed'" size="small" fill="outline" color="medium" @click="router.push('/store/receipt/' + order.id)">
                    <ion-icon :icon="receiptOutline" slot="start" />
                    {{ $t('marketplace.chatOrder.receipt') }}
                  </ion-button>
                  <ion-button v-if="order.merchant_stores?.user_id" size="small" fill="outline" color="carrot" @click="messageSeller(order)">
                    <ion-icon :icon="chatbubbleOutline" slot="start" />
                    {{ $t('marketplace.orders.messageSeller') }}
                  </ion-button>
                  <ion-button v-if="['awaiting_seller', 'accepted'].includes(order.status)" size="small" fill="outline" color="danger" :disabled="busyId === order.id" @click="cancelOrder(order)">
                    <ion-icon :icon="closeOutline" slot="start" />
                    {{ $t('marketplace.orders.cancel') }}
                  </ion-button>
                  <!-- Old ECPay orders made before 2.2 -->
                  <ion-button v-if="order.status === 'pending' && !order.payment_method && ECPAY_ENABLED" size="small" color="carrot" :disabled="purchasesDisabled || submittingId === order.id" @click="payNow(order.id)">
                    {{ purchasesDisabled ? $t('store.purchasesDisabled') : $t('store.payNow') }}
                  </ion-button>
                </div>
              </div>
            </transition>
          </div>
        </div>

        <div v-if="loading" class="orders-list">
          <div v-for="n in 3" :key="n" class="order-card skeleton-card">
            <div class="order-header">
              <ion-skeleton-text animated style="width: 40%; height: 16px;" />
              <ion-skeleton-text animated style="width: 25%; height: 16px;" />
            </div>
            <ion-skeleton-text animated style="width: 100%; height: 8px; margin-top: 12px; border-radius: 4px;" />
          </div>
        </div>

        <div v-if="!loading && filteredOrders.length === 0" class="empty-state">
          <ion-icon :icon="bagHandleOutline" class="empty-icon" />
          <p>{{ $t('store.noOrders') }}</p>
          <ion-button fill="outline" color="carrot" @click="$router.push('/store')" class="shop-btn">
            {{ $t('store.backToStore') }}
          </ion-button>
        </div>
      </div>
    </ion-content>
  </ion-page>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, nextTick, reactive } from 'vue'
import {
  IonPage, IonHeader, IonContent, IonChip, IonBadge, IonButton, IonIcon, IonRefresher, IonRefresherContent,
  IonSkeletonText, IonSpinner, IonItem, IonInput, toastController, alertController
} from '@ionic/vue'
import {
  locationOutline, receiptOutline, bagHandleOutline, timeOutline, cardOutline, cubeOutline, checkmarkCircleOutline,
  closeOutline, storefrontOutline, moonOutline, sunnyOutline, calendarOutline, barcodeOutline, informationCircleOutline,
  chatbubbleOutline, cashOutline, imageOutline, hourglassOutline, thumbsUpOutline
} from 'ionicons/icons'
import AppHeader from '@/components/AppHeader.vue'
import { supabase } from '@/plugins/supabaseClient'
import { ActivityLogService } from '@/services/ActivityLogService'
import { useI18n } from 'vue-i18n'
import { useTheme } from '@/composables/useTheme'
import { useRouter, useRoute } from 'vue-router'
import { useEcpayPayment } from '@/composables/useEcpayPayment'
import { useStoreChat } from '@/composables/useStoreChat'
import {
  ORDER_SELECT, ECPAY_ENABLED, buyerCancelOrder, buyerConfirmReceived, buyerMarkPaymentSent, getOrderPaymentDetails, marketplaceErrorMessage,
  uploadPaymentProof, type PaymentDetails
} from '@/services/MarketplaceService'
import { useUnreviewedOrders } from '@/composables/useUnreviewedOrders'

const { unreviewedIds, refreshUnreviewed } = useUnreviewedOrders()
const { t, locale } = useI18n()
const router = useRouter()
const route = useRoute()
const { isDark, toggleDarkPalette } = useTheme()
const { initiatePayment, submittingOrderId: submittingId } = useEcpayPayment()
const { getOrCreateConversation } = useStoreChat()

// Old ECPay orders can only be paid once ECPay is on (it shows as "Coming soon" until then).
const purchasesDisabled = computed(() => import.meta.env.VITE_STORE_UNDER_CONSTRUCTION === 'true' || !ECPAY_ENABLED)
const loading = ref(true)
const orders = ref<any[]>([])
const expandedId = ref<string | null>(null)
const selectedFilter = ref<'all' | 'active' | 'completed' | 'closed'>('all')
const busyId = ref<string | null>(null)

const bankDetails = reactive<Record<string, PaymentDetails | null>>({})
const bankLoading = reactive<Record<string, boolean>>({})
const paidReference = reactive<Record<string, string>>({})
const proofFile = reactive<Record<string, File | null>>({})

const ACTIVE = ['pending', 'awaiting_seller', 'accepted', 'payment_sent', 'paid', 'ready', 'shipped', 'delivered']
const CLOSED = ['cancelled', 'rejected']

const statusFilters = computed(() => [
  { value: 'all' as const, label: t('store.allCategories'), icon: receiptOutline },
  { value: 'active' as const, label: t('marketplace.orders.filterActive'), icon: timeOutline },
  { value: 'completed' as const, label: t('store.orderCompleted'), icon: checkmarkCircleOutline },
  { value: 'closed' as const, label: t('marketplace.orders.filterClosed'), icon: closeOutline },
])

const filteredOrders = computed(() => orders.value.filter(o => {
  if (selectedFilter.value === 'active') return ACTIVE.includes(o.status)
  if (selectedFilter.value === 'completed') return o.status === 'completed'
  if (selectedFilter.value === 'closed') return CLOSED.includes(o.status)
  return true
}))

const RANK: Record<string, number> = { pending: 0, awaiting_seller: 0, accepted: 1, payment_sent: 2, paid: 3, ready: 4, shipped: 4, delivered: 4.5, completed: 5 }

const spent = computed(() => {
  const done = orders.value.filter(o => o.status === 'completed')
  return {
    orders: done.length,
    items: done.reduce((n, o) => n + (o.store_order_items || []).reduce((m: number, i: any) => m + Number(i.quantity || 0), 0), 0),
    total: done.reduce((n, o) => n + Number(o.total_amount || 0), 0),
  }
})

function timelineFor(order: any) {
  const rank = RANK[order.status] ?? 0
  const steps = order.payment_method === 'bank_transfer'
    ? [{ key: 'sent', r: 0 }, { key: 'accepted', r: 1 }, { key: 'paid', r: 3 }, { key: 'onTheWay', r: 4 }, { key: 'done', r: 5 }]
    : order.payment_method === 'cash'
      ? [{ key: 'sent', r: 0 }, { key: 'accepted', r: 1 }, { key: 'onTheWay', r: 4 }, { key: 'done', r: 5 }]
      : [{ key: 'sent', r: 0 }, { key: 'paid', r: 3 }, { key: 'onTheWay', r: 4 }, { key: 'done', r: 5 }]
  const currentIdx = steps.reduce((acc, s, i) => (s.r <= rank ? i : acc), 0)
  return steps.map((s, i) => ({ key: s.key, label: t('marketplace.timeline.' + s.key), reached: s.r <= rank, current: i === currentIdx }))
}

function nextHint(order: any): string {
  const transfer = order.payment_method === 'bank_transfer'
  switch (order.status) {
    case 'awaiting_seller': return t('marketplace.orders.hintAwaiting')
    case 'accepted': return transfer ? t('marketplace.orders.hintPayNow') : t('marketplace.orders.hintCash')
    case 'payment_sent': return t('marketplace.orders.hintChecking')
    case 'paid': return t('marketplace.orders.hintPaid')
    case 'ready': return t('marketplace.orders.hintReady')
    case 'shipped': return t('marketplace.orders.hintShipped')
    case 'delivered': return t('marketplace.orders.hintDelivered')
    case 'rejected': return t('marketplace.orders.hintRejected')
    default: return ''
  }
}

function formatPrice(price: number) { return Number(price).toLocaleString() }

function localized(zh: string | null | undefined, en: string | null | undefined): string {
  return (locale.value === 'zh' ? zh || en : en || zh) || ''
}

function formatDate(d: string) {
  return new Date(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
}

function statusColor(status: string) {
  const map: Record<string, string> = {
    pending: 'warning', awaiting_seller: 'warning', accepted: 'tertiary', payment_sent: 'warning', paid: 'success',
    ready: 'success', shipped: 'tertiary', delivered: 'warning', completed: 'medium', cancelled: 'danger', rejected: 'danger'
  }
  return map[status] || 'medium'
}

function statusIcon(status: string) {
  const map: Record<string, string> = {
    pending: timeOutline, awaiting_seller: hourglassOutline, accepted: thumbsUpOutline, payment_sent: timeOutline, paid: cardOutline,
    ready: checkmarkCircleOutline, shipped: cubeOutline, completed: checkmarkCircleOutline, cancelled: closeOutline, rejected: closeOutline
  }
  return map[status] || receiptOutline
}

function statusLabel(status: string) {
  return t('marketplace.status.' + status)
}

const LEGACY_DELIVERY: Record<string, string> = {
  home_delivery: 'Home Delivery / 宅配到府', '7eleven': '7-Eleven / 7-ELEVEN 取貨', family_mart: 'FamilyMart / 全家取貨',
  hi_life: 'Hi-Life / 萊爾富取貨', ok_mart: 'OK Mart / OK超商取貨',
}
function deliveryLabel(method: string): string {
  return LEGACY_DELIVERY[method] || t('marketplace.delivery.' + method)
}

async function toast(message: string, color = 'success') {
  const el = await toastController.create({ message, duration: 2500, color, position: 'bottom' })
  el.present()
}

async function loadBankDetails(order: any) {
  if (order.payment_method !== 'bank_transfer' || !['accepted', 'payment_sent'].includes(order.status)) return
  if (order.id in bankDetails) return
  bankLoading[order.id] = true
  try {
    bankDetails[order.id] = await getOrderPaymentDetails(order.id)
  } catch {
    bankDetails[order.id] = null
  } finally {
    bankLoading[order.id] = false
  }
}

function toggleExpand(id: string) {
  expandedId.value = expandedId.value === id ? null : id
  const order = orders.value.find(o => o.id === id)
  if (expandedId.value && order) loadBankDetails(order)
}

function navigateToProduct(id: string) {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  router.push(`/store/product/${id}`)
}

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast(t('marketplace.orders.copied'))
  } catch { /* clipboard not available */ }
}

function onProofPicked(orderId: string, event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0] || null
  if (file && file.size > 5 * 1024 * 1024) {
    toast(t('marketplace.orders.screenshotTooBig'), 'warning')
    return
  }
  proofFile[orderId] = file
}

async function markPaid(order: any) {
  const ref = (paidReference[order.id] || '').trim()
  if (ref.length < 3) return toast(t('marketplace.errors.reference_required'), 'warning')
  busyId.value = order.id
  try {
    const file = proofFile[order.id]
    const path = file ? await uploadPaymentProof(order.id, file) : null
    await buyerMarkPaymentSent(order.id, ref, path)
    ActivityLogService.log('store_order_payment_sent', { order_id: order.id, has_proof: !!path })
    toast(t('marketplace.orders.paymentSentToast'))
    await fetchOrders()
  } catch (err) {
    toast(marketplaceErrorMessage(err), 'danger')
  } finally {
    busyId.value = null
  }
}

async function cancelOrder(order: any) {
  const alert = await alertController.create({
    header: t('marketplace.orders.cancelTitle'),
    message: t('marketplace.orders.cancelBody'),
    inputs: [{ name: 'reason', type: 'text', placeholder: t('marketplace.orders.cancelReason'), attributes: { maxlength: 300 } }],
    buttons: [
      { text: t('marketplace.orders.keep'), role: 'cancel' },
      { text: t('marketplace.orders.cancel'), role: 'destructive', cssClass: 'alert-danger' },
    ],
  })
  await alert.present()
  const { role, data } = await alert.onDidDismiss()
  if (role !== 'destructive') return
  busyId.value = order.id
  try {
    await buyerCancelOrder(order.id, data?.values?.reason)
    ActivityLogService.log('store_order_buyer_cancel', { order_id: order.id })
    toast(t('marketplace.orders.cancelled'))
    await fetchOrders()
  } catch (err) {
    toast(marketplaceErrorMessage(err), 'danger')
  } finally {
    busyId.value = null
  }
}

async function confirmReceived(order: any) {
  const alert = await alertController.create({
    header: t('marketplace.chatOrder.receivedTitle'),
    message: t('marketplace.chatOrder.receivedBody'),
    buttons: [{ text: t('common.cancel'), role: 'cancel' }, { text: t('marketplace.chatOrder.received'), role: 'confirm' }],
  })
  await alert.present()
  const { role } = await alert.onDidDismiss()
  if (role !== 'confirm') return
  busyId.value = order.id
  try {
    await buyerConfirmReceived(order.id)
    ActivityLogService.log('store_order_received', { order_id: order.id })
    toast(t('marketplace.chatOrder.thanks'))
    router.push('/store/receipt/' + order.id)
    await fetchOrders()
  } catch (err) {
    toast(marketplaceErrorMessage(err), 'danger')
  } finally {
    busyId.value = null
  }
}

async function messageSeller(order: any) {
  const convId = await getOrCreateConversation(order.merchant_stores.user_id)
  if (convId) router.push(`/store/chat/${convId}`)
  else toast(t('marketplace.errors.generic'), 'danger')
}

async function payNow(orderId: string) {
  if (purchasesDisabled.value) return
  ActivityLogService.log('store_pay_now_click', { order_id: orderId })
  try {
    await initiatePayment(orderId)
  } catch (err: any) {
    console.error('Payment failed:', err)
  }
}

async function fetchOrders() {
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) { loading.value = false; return }
  const { data, error } = await supabase
    .from('store_orders')
    .select(ORDER_SELECT)
    .eq('user_id', session.user.id)
    .order('created_at', { ascending: false })
    .limit(100)
  if (error) console.error('Orders load failed:', error.message)
  orders.value = data || []
  refreshUnreviewed(true)
  // Refresh bank details for orders whose state changed.
  for (const k of Object.keys(bankDetails)) delete bankDetails[k]
  if (expandedId.value) {
    const open = orders.value.find(o => o.id === expandedId.value)
    if (open) loadBankDetails(open)
  }
  loading.value = false
}

async function doRefresh(event: any) {
  await fetchOrders()
  event.target.complete()
}

onMounted(async () => {
  ActivityLogService.log('store_orders_page_open')
  await fetchOrders()
  const focus = typeof route.query.order === 'string' ? route.query.order : null
  if (focus && orders.value.some(o => o.id === focus)) {
    toggleExpand(focus)
    await nextTick()
    document.getElementById('order-' + focus)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
})
</script>

<style scoped>

/* List & Wrapper */
.user-orders-wrapper {
  background: var(--ion-background-color);
  -webkit-tap-highlight-color: transparent;
}

.status-chips {
  display: flex;
  gap: 6px;
  overflow-x: auto;
  padding: 10px 16px;
  -webkit-overflow-scrolling: touch;
}
.status-chips::-webkit-scrollbar { display: none; }

.modern-category-chip {
  --background: var(--ion-color-step-50, #f4f5f8);
  --color: var(--ion-text-color);
  font-size: 0.78rem;
  font-weight: 500;
  border-radius: 20px;
  flex-shrink: 0;
  transition: all 0.2s ease;
}
.modern-category-chip.selected {
  --background: var(--ion-color-carrot);
  --color: #fff;
  font-weight: 600;
}
.chip-status-icon { margin-right: 4px; font-size: 16px; }

.orders-list {
  padding: 0 16px 24px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.order-card {
  background: var(--card-bg);
  border-radius: 16px;
  padding: 14px 16px;
  box-shadow: var(--card-shadow);
  border: 1px solid var(--card-border);
  cursor: pointer;
  transition: transform 0.15s, background-color 0.1s;
}
.order-card:active {
  transform: scale(0.98);
}

.order-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
}

.order-id-col {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.order-id {
  font-weight: 700;
  font-size: 0.92rem;
  font-family: monospace;
  color: var(--ion-text-color);
}
.order-date {
  font-size: 0.72rem;
  color: var(--ion-color-medium);
}

.order-status-col {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 4px;
}
.status-badge {
  font-size: 0.7rem;
  border-radius: 10px;
  padding: 3px 8px;
  text-transform: capitalize;
  font-weight: 600;
  display: flex;
  align-items: center;
  gap: 4px;
}
.badge-icon { font-size: 14px; }
.timeline-icon { font-size: 18px; margin: 4px 0; }
.order-total {
  font-size: 1rem;
  font-weight: 700;
  color: var(--ion-color-carrot);
}

/* Timeline */
.status-timeline {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 14px 0 4px;
  position: relative;
  padding: 0 4px;
}

.timeline-line {
  position: absolute;
  top: 50%;
  left: 20px;
  right: 20px;
  height: 3px;
  background: var(--ion-color-light-shade, #e0e0e0);
  border-radius: 2px;
  z-index: 0;
  transform: translateY(-50%);
}

.timeline-step {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  z-index: 1;
}

.timeline-dot {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: var(--ion-color-light-shade, #e0e0e0);
  transition: all 0.3s ease;
  border: 2px solid var(--ion-background-color);
}

.timeline-step.active .timeline-dot {
  background: var(--ion-color-success);
}

.timeline-step.current .timeline-dot {
  background: var(--ion-color-carrot);
  box-shadow: 0 0 0 4px rgba(var(--ion-color-carrot-rgb), 0.2);
  animation: pulse 2s infinite;
}

@keyframes pulse {
  0%, 100% { box-shadow: 0 0 0 4px rgba(var(--ion-color-carrot-rgb), 0.2); }
  50% { box-shadow: 0 0 0 8px rgba(var(--ion-color-carrot-rgb), 0.1); }
}

.timeline-emoji {
  font-size: 14px;
  line-height: 1;
}

.timeline-text {
  font-size: 0.65rem;
  font-weight: 500;
  color: var(--ion-color-medium);
  transition: color 0.3s;
}

.timeline-step.active .timeline-text {
  color: var(--ion-color-success);
  font-weight: 600;
}

.timeline-step.current .timeline-text {
  color: var(--ion-color-carrot);
  font-weight: 700;
}

/* Expanded */
.order-details {
  border-top: 1px solid var(--card-border);
  margin-top: 12px;
  padding-top: 12px;
}

.pay-now-section {
  margin-bottom: 16px;
}

.pay-now-section ion-button {
  --border-radius: 12px;
  font-weight: 700;
  height: 44px;
  margin: 0;
}

.items-section {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 10px;
}

.order-item-row {
  display: flex;
  align-items: center;
  gap: 10px;
}

.item-img-wrap {
  width: 44px;
  height: 44px;
  border-radius: 10px;
  overflow: hidden;
  flex-shrink: 0;
}
.item-img-wrap img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.item-info {
  display: flex;
  flex-direction: column;
}
.item-name {
  font-size: 0.85rem;
  font-weight: 600;
  color: var(--ion-text-color);
}
.item-qty-price {
  font-size: 0.75rem;
  color: var(--ion-color-medium);
}

.detail-row {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  font-size: 0.82rem;
  color: var(--ion-color-medium);
  margin-bottom: 6px;
}
.detail-row ion-icon {
  font-size: 16px;
  flex-shrink: 0;
  margin-top: 1px;
}

/* Transitions */
.slide-down-enter-active, .slide-down-leave-active { transition: all 0.25s ease; }
.slide-down-enter-from, .slide-down-leave-to { opacity: 0; max-height: 0; overflow: hidden; }

/* Empty */
.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 60px 20px;
  color: var(--ion-color-medium);
}
.empty-icon {
  font-size: 64px;
  margin-bottom: 16px;
  opacity: 0.5;
}
.shop-btn {
  margin-top: 16px;
  --border-radius: 12px;
  font-weight: 600;
}

.item-store {
  font-size: 0.72rem;
  color: var(--ion-color-carrot);
  font-weight: 600;
  display: flex;
  align-items: center;
  gap: 3px;
  margin: 1px 0;
}

.store-icon {
  font-size: 12px;
}

.order-item-row.clickable:active {
  background: rgba(var(--ion-text-color-rgb), 0.08);
  border-radius: 8px;
}

.theme-toggle-btn {
  --color: var(--ion-color-carrot);
  font-size: 20px;
}

.skeleton-card {
  opacity: 0.6;
}

/* Dark mode overrides handled by variables.css but specific ones here */
.ion-palette-dark .order-card {
  box-shadow: var(--card-shadow);
}

.tracking-row {
  background: rgba(var(--ion-color-carrot-rgb), 0.06);
  padding: 6px 8px;
  border-radius: 8px;
  margin: 4px 0;
}

.cod-badge {
  font-weight: 700;
  color: var(--ion-color-success);
}

/* Marketplace 2.2 */
.modern-category-chip.selected { --color: #000; }
.order-store { display: flex; align-items: center; gap: 4px; font-size: 0.8rem; font-weight: 700; color: var(--ion-text-color); }
.next-hint {
  display: flex; gap: 8px; align-items: flex-start; margin-top: 10px; padding: 8px 10px; border-radius: 10px;
  background: rgba(var(--ion-color-carrot-rgb), 0.08); font-size: 0.8rem; color: var(--ion-text-color);
}
.next-hint ion-icon { font-size: 16px; flex-shrink: 0; color: var(--ion-color-carrot); margin-top: 1px; }
.receipt-btn { margin: 12px 0 0; }
.bank-box { margin: 10px 0; padding: 12px; border-radius: 12px; border: 1px solid var(--card-border); background: var(--ion-background-color); }
.bank-box h4 { margin: 0 0 8px; font-size: 0.9rem; font-weight: 700; color: var(--ion-text-color); }
.bank-line { display: flex; align-items: center; gap: 8px; font-size: 0.84rem; padding: 3px 0; color: var(--ion-color-medium); }
.bank-line span { min-width: 92px; }
.bank-line strong { color: var(--ion-text-color); }
.bank-line ion-button { margin: 0 0 0 auto; }
.mono { font-family: monospace; letter-spacing: 0.5px; }
.field-hint { font-size: 0.78rem; color: var(--ion-color-medium); margin: 6px 0 0; }
.paid-form { margin-top: 10px; display: flex; flex-direction: column; gap: 8px; }
.form-item { --padding-start: 0; --inner-padding-end: 0; --background: transparent; }
.proof-picker {
  display: flex; align-items: center; gap: 8px; padding: 10px 12px; border-radius: 10px; border: 1px dashed var(--ion-color-medium);
  font-size: 0.82rem; color: var(--ion-text-color); cursor: pointer;
}
.proof-picker input { display: none; }
.black-text { --color: #000; font-weight: 700; }
.order-actions { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
.spent-card { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin: 0 16px 12px; padding: 12px; border-radius: 14px; background: var(--card-bg, var(--ion-card-background, #fff)); box-shadow: var(--card-shadow); border: 1px solid var(--card-border, transparent); text-align: center; }
.spent-card > div { display: flex; flex-direction: column; gap: 2px; }
.spent-value { font-weight: 800; font-size: 1rem; color: var(--ion-text-color); font-variant-numeric: tabular-nums; }
.spent-label { font-size: 0.7rem; color: var(--ion-color-medium); }
.black-text { --color: #000; font-weight: 700; }
.review-due { display: flex; align-items: center; gap: 6px; font-size: 0.75rem; font-weight: 700; color: var(--ion-color-danger); }
.red-dot { width: 9px; height: 9px; border-radius: 50%; background: var(--ion-color-danger); }
</style>
