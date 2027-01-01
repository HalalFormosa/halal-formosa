<template>
  <ion-page>
    <ion-header>
      <app-header :title="$t('store.adminOrders')" :showBack="true" icon="none" />
    </ion-header>

    <ion-content :fullscreen="true">
      <div v-if="isUnderConstruction" slot="fixed" class="under-construction-overlay">
        <div class="construction-card">
          <ion-icon :icon="constructOutline" class="construction-icon" />
          <h2>{{ $t('common.underConstruction') || 'Under Construction' }}</h2>
          <p>Admin order management is undergoing a scheduled update.</p>
        </div>
      </div>

      <div class="admin-orders-wrapper" style="position: relative; min-height: 100%;">

        <ion-refresher v-if="!isUnderConstruction" slot="fixed" @ionRefresh="doRefresh($event)">
          <ion-refresher-content />
        </ion-refresher>

      <!-- Status filter chips -->
      <div class="status-chips">
        <ion-chip
          v-for="s in statusFilters"
          :key="s.value"
          :class="['modern-category-chip', { 'selected': selectedStatus === s.value }]"
          @click="selectedStatus = s.value"
        >
          <ion-icon :icon="s.icon" class="chip-status-icon" />
          {{ s.label }}
          <ion-badge v-if="s.count > 0" :color="s.badgeColor" class="chip-badge">{{ s.count }}</ion-badge>
        </ion-chip>
      </div>

      <!-- Orders list -->
      <div class="orders-list" v-if="!loading && filteredOrders.length > 0">
        <div v-for="order in filteredOrders" :key="order.id" class="order-card" @click="toggleExpand(order.id)">
          <!-- Order header -->
          <div class="order-header">
            <div class="order-id-col">
              <span class="order-id">#{{ order.id.slice(0, 8).toUpperCase() }}</span>
              <span class="order-date">{{ formatDate(order.created_at) }}</span>
            </div>
            <div class="order-status-col">
              <ion-badge :color="statusColor(order.status)" class="status-badge">
                <ion-icon :icon="statusIcon(order.status)" class="badge-icon" />
                {{ $t(order.status === 'delivered' ? 'marketplace.seller.filterWaitingBuyer' : 'marketplace.status.' + order.status) }}
              </ion-badge>
              <span class="order-total">{{ $t('store.twd') }}{{ formatPrice(order.total_amount) }}</span>
            </div>
          </div>

          <!-- Buyer info -->
          <div class="buyer-row">
            <ion-icon :icon="personOutline" />
            <span>{{ order.buyer_name }}</span>
            <span class="buyer-email">{{ order.buyer_email }}</span>
          </div>
          <div v-if="order.payment_method" class="buyer-row pay-row">
            <ion-icon :icon="cashOutline" />
            <span>{{ $t('marketplace.payment.' + order.payment_method) }} · {{ $t('marketplace.delivery.' + order.delivery_method) }}</span>
          </div>

          <!-- Expanded details -->
          <transition name="slide-down">
            <div v-if="expandedId === order.id" class="order-details" @click.stop>
              <div v-if="order.buyer_phone" class="detail-row">
                <ion-icon :icon="callOutline" />
                <a :href="'tel:' + order.buyer_phone" class="tel-link">{{ order.buyer_phone }}</a>
              </div>
              <div v-if="order.pickup_slot" class="detail-row">
                <ion-icon :icon="calendarOutline" />
                <span>{{ order.pickup_slot }}</span>
              </div>
              <div v-if="order.shipping_address" class="detail-row">
                <ion-icon :icon="locationOutline" />
                <span>{{ order.shipping_address }}</span>
              </div>
              <div v-if="order.note" class="detail-row">
                <ion-icon :icon="chatbubbleOutline" />
                <span>{{ order.note }}</span>
              </div>

              <!-- Order items -->
              <div class="items-section">
                <div v-for="item in order.store_order_items" :key="item.id" class="order-item-row">
                  <span class="item-name">{{ localized(item.store_products?.name_zh, item.store_products?.name) || 'Product' }}<template v-if="item.size"> ({{ item.size }})</template></span>
                  <span class="item-qty">×{{ item.quantity }}</span>
                  <span class="item-price">{{ $t('store.twd') }}{{ formatPrice(item.unit_price * item.quantity) }}</span>
                </div>
              </div>

              <!-- Direct pay (2.2): transfer proof -->
              <div v-if="order.payment_method === 'bank_transfer' && order.payment_reference" class="logistics-section">
                <div class="logistics-header">
                  <ion-icon :icon="businessOutline" />
                  <strong>{{ $t('marketplace.seller.transferTitle') }}</strong>
                </div>
                <div class="detail-row">
                  <ion-icon :icon="receiptOutline" />
                  <span>{{ $t('marketplace.orders.reference') }}: <strong>{{ order.payment_reference }}</strong></span>
                </div>
                <div v-if="order.payment_sent_at" class="detail-row">
                  <ion-icon :icon="timeOutline" />
                  <span>{{ formatDate(order.payment_sent_at) }}</span>
                </div>
                <ion-button v-if="order.payment_proof_path" size="small" fill="outline" color="carrot" @click="openProof(order.payment_proof_path)">
                  <ion-icon :icon="imageOutline" slot="start" />
                  {{ $t('marketplace.seller.viewScreenshot') }}
                </ion-button>
                <p class="seller-hint">{{ $t('marketplace.seller.checkBankHint') }}</p>
              </div>
              <div v-if="order.seller_note" class="detail-row">
                <ion-icon :icon="chatbubbleOutline" />
                <span>{{ $t('marketplace.orders.sellerNote') }}: {{ order.seller_note }}</span>
              </div>
              <div v-if="order.cancel_reason" class="detail-row">
                <ion-icon :icon="closeOutline" />
                <span>{{ order.cancel_reason }}</span>
              </div>

              <!-- Logistics info for CVS orders -->
              <div v-if="order.delivery_method && isCvsMethod(order.delivery_method)" class="logistics-section">
                <div class="logistics-header">
                  <ion-icon :icon="cubeOutline" />
                  <strong>{{ $t('store.logistics') || 'Logistics' }}</strong>
                </div>
                <div v-if="order.cvs_store_name" class="detail-row">
                  <ion-icon :icon="storefrontOutline" />
                  <span>{{ order.cvs_store_name }} <span v-if="order.cvs_store_id" class="logistics-code">({{ order.cvs_store_id }})</span></span>
                </div>
                <div v-if="order.cvs_store_address" class="detail-row">
                  <ion-icon :icon="locationOutline" />
                  <span>{{ order.cvs_store_address }}</span>
                </div>
                <div v-if="order.logistics_id" class="detail-row">
                  <ion-icon :icon="barcodeOutline" />
                  <span>{{ $t('store.logisticsId') || 'Logistics ID' }}: {{ order.logistics_id }}</span>
                </div>
                <div v-if="order.cvs_payment_no" class="detail-row">
                  <ion-icon :icon="receiptOutline" />
                  <span>{{ $t('store.shippingNo') || 'Shipping No' }}: {{ order.cvs_payment_no }}<span v-if="order.cvs_validation_no"> / {{ order.cvs_validation_no }}</span></span>
                </div>
                <div v-if="order.logistics_status_msg" class="detail-row">
                  <ion-icon :icon="informationCircleOutline" />
                  <span>{{ order.logistics_status_msg }}</span>
                </div>

                <!-- Logistics action buttons -->
                <div class="logistics-actions">
                  <ion-button
                    v-if="!order.logistics_id && ['paid', 'shipped'].includes(order.status)"
                    size="small" fill="outline" color="primary"
                    @click.stop="handleCreateShipment(order.id)"
                    :disabled="logisticsLoading"
                  >
                    <ion-spinner v-if="logisticsLoading" name="dots" slot="start" />
                    <ion-icon v-else :icon="cubeOutline" slot="start" />
                    {{ $t('store.createShipment') || 'Create Shipment' }}
                  </ion-button>
                  <ion-button
                    v-if="order.logistics_id"
                    size="small" fill="outline" color="tertiary"
                    @click.stop="handlePrintLabel(order.id)"
                    :disabled="logisticsLoading"
                  >
                    <ion-icon :icon="printOutline" slot="start" />
                    {{ $t('store.printLabel') || 'Print Label' }}
                  </ion-button>
                </div>
              </div>

              <!-- Logistics info for HOME DELIVERY orders -->
              <div v-if="order.delivery_method && isHomeDelivery(order.delivery_method)" class="logistics-section home-delivery-section">
                <div class="logistics-header">
                  <ion-icon :icon="cubeOutline" />
                  <strong>🐱 {{ $t('store.homeDeliveryLogistics') || 'Home Delivery — Black Cat' }}</strong>
                </div>
                <div v-if="order.shipping_address" class="detail-row">
                  <ion-icon :icon="locationOutline" />
                  <span>{{ order.shipping_address }}</span>
                </div>
                <div v-if="order.buyer_phone" class="detail-row">
                  <ion-icon :icon="callOutline" />
                  <span>{{ order.buyer_phone }}</span>
                </div>
                <div v-if="order.is_cod" class="detail-row">
                  <ion-icon :icon="cardOutline" />
                  <span class="cod-badge">💰 {{ $t('store.codPayment') || 'Cash on Delivery (COD)' }}</span>
                </div>
                <div v-if="order.shipping_fee" class="detail-row">
                  <ion-icon :icon="receiptOutline" />
                  <span>{{ $t('store.shippingFee') || 'Shipping Fee' }}: {{ $t('store.twd') }}{{ formatPrice(order.shipping_fee) }}</span>
                </div>
                <div v-if="order.tracking_number" class="detail-row">
                  <ion-icon :icon="barcodeOutline" />
                  <span>{{ $t('store.trackingNumber') || 'Tracking Number' }}: <strong>{{ order.tracking_number }}</strong></span>
                </div>
                <div v-if="order.courier_name" class="detail-row">
                  <ion-icon :icon="informationCircleOutline" />
                  <span>{{ order.courier_name }}</span>
                </div>
                <div v-if="order.logistics_status_msg" class="detail-row">
                  <ion-icon :icon="informationCircleOutline" />
                  <span>{{ order.logistics_status_msg }}</span>
                </div>

                <!-- Ship via Black Cat button -->
                <div class="logistics-actions">
                  <ion-button
                    v-if="!order.logistics_id && ['paid', 'pending_cod'].includes(order.status)"
                    size="small" fill="solid" color="warning"
                    @click.stop="handleCreateHomeShipment(order.id)"
                    :disabled="logisticsLoading"
                  >
                    <ion-spinner v-if="logisticsLoading" name="dots" slot="start" />
                    <ion-icon v-else :icon="cubeOutline" slot="start" />
                    📦 {{ $t('store.shipViaTcat') || 'Ship via Black Cat' }}
                  </ion-button>
                  <ion-button
                    v-if="order.logistics_id"
                    size="small" fill="outline" color="tertiary"
                    @click.stop="handlePrintLabel(order.id)"
                    :disabled="logisticsLoading"
                  >
                    <ion-icon :icon="printOutline" slot="start" />
                    {{ $t('store.printLabel') || 'Print Label' }}
                  </ion-button>
                </div>
              </div>

              <!-- Direct pay actions -->
              <div v-if="isDirectPayOrder(order)" class="status-actions">
                <template v-if="order.status === 'awaiting_seller'">
                  <ion-button color="carrot" class="black-text" size="small" :disabled="updating" @click="decide(order, true)">
                    <ion-icon :icon="checkmarkCircleOutline" slot="start" />
                    {{ $t('marketplace.seller.accept') }}
                  </ion-button>
                  <ion-button color="danger" fill="outline" size="small" :disabled="updating" @click="decide(order, false)">
                    <ion-icon :icon="closeOutline" slot="start" />
                    {{ $t('marketplace.seller.reject') }}
                  </ion-button>
                </template>
                <ion-button
                  v-for="next in sellerNextStatuses(order)" :key="next"
                  :color="next === 'cancelled' || (order.status === 'payment_sent' && next === 'accepted') ? 'danger' : 'carrot'"
                  :fill="next === 'cancelled' || (order.status === 'payment_sent' && next === 'accepted') ? 'outline' : 'solid'"
                  :class="{ 'black-text': !(next === 'cancelled' || (order.status === 'payment_sent' && next === 'accepted')) }"
                  size="small" :disabled="updating" @click="moveOrder(order, next)"
                >
                  {{ actionLabel(order, next) }}
                </ion-button>
              </div>

              <!-- Status actions (orders made before 2.2) -->
              <div v-else-if="isGlobalAdmin" class="status-actions">
                <ion-button
                  v-for="action in getActions(order.status)"
                  :key="action.status"
                  :color="action.color"
                  size="small"
                  fill="outline"
                  @click.stop="updateOrderStatus(order.id, action.status)"
                  :disabled="updating"
                >
                  <ion-icon :icon="action.icon" slot="start" />
                  {{ action.label }}
                </ion-button>
              </div>
            </div>
          </transition>
        </div>
      </div>

      <!-- Skeleton -->
      <div v-if="loading" class="orders-list">
        <div v-for="n in 4" :key="n" class="order-card skeleton-card">
          <div class="order-header">
            <ion-skeleton-text animated style="width: 40%; height: 16px;" />
            <ion-skeleton-text animated style="width: 25%; height: 16px;" />
          </div>
          <ion-skeleton-text animated style="width: 60%; height: 14px; margin-top: 8px;" />
        </div>
      </div>

      <!-- Empty -->
      <div v-if="!loading && filteredOrders.length === 0" class="empty-state">
        <ion-icon :icon="receiptOutline" class="empty-icon" />
        <p>{{ $t('store.noOrders') }}</p>
      </div>
      </div>
    </ion-content>
  </ion-page>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { useRoute } from 'vue-router'
import {
  IonPage, IonHeader, IonContent, IonChip, IonBadge, IonButton, IonIcon,
  IonRefresher, IonRefresherContent, IonSkeletonText, IonSpinner, toastController
} from '@ionic/vue'
import {
  personOutline, callOutline, locationOutline, chatbubbleOutline, receiptOutline, constructOutline,
  timeOutline, cardOutline, cubeOutline, checkmarkCircleOutline, closeOutline,
  storefrontOutline, barcodeOutline, printOutline, informationCircleOutline,
  cashOutline, businessOutline, imageOutline, calendarOutline, hourglassOutline
} from 'ionicons/icons'
import { alertController } from '@ionic/vue'
import {
  ORDER_SELECT, isDirectPayOrder, sellerNextStatuses, merchantDecideOrder, merchantUpdateOrder,
  marketplaceErrorMessage, paymentProofUrl
} from '@/services/MarketplaceService'
import AppHeader from '@/components/AppHeader.vue'
import { supabase } from '@/plugins/supabaseClient'
import { useEcpayLogistics } from '@/composables/useEcpayLogistics'
import { useI18n } from 'vue-i18n'
import { openImageViewer } from '@/utils/openImageViewer'

const { t, locale } = useI18n()
const { createLogisticsOrder, createHomeDeliveryOrder, printShippingLabel, logisticsLoading } = useEcpayLogistics()

const CVS_METHODS = ['7eleven', 'family_mart', 'hi_life', 'ok_mart']
function isCvsMethod(method: string) { return CVS_METHODS.includes(method) }
function isHomeDelivery(method: string) { return method === 'home_delivery' }

const isUnderConstruction = false
const loading = ref(true)
const updating = ref(false)
const orders = ref<any[]>([])
const expandedId = ref<string | null>(null)
const ordersRoute = useRoute()
const selectedStatus = ref('all')

// Filter logic
const managedStoreIds = ref<string[]>([])
const isGlobalAdmin = ref(false)

async function resolvePermissions() {
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) return
  const uid = session.user.id

  const { data: roleData } = await supabase.from('user_roles').select('role').eq('user_id', uid).maybeSingle()
  isGlobalAdmin.value = roleData?.role === 'admin'

  // Stores this user runs: their own, plus stores of communities they manage.
  const [{ data: own }, { data: managed }] = await Promise.all([
    supabase.from('merchant_stores').select('id').eq('user_id', uid),
    supabase.from('community_managers').select('community_id').eq('user_id', uid),
  ])
  const ids = new Set<string>((own || []).map((s: any) => s.id))
  const communityIds = (managed || []).map((m: any) => m.community_id).filter(Boolean)
  if (communityIds.length > 0) {
    const { data: cs } = await supabase.from('merchant_stores').select('id').in('community_id', communityIds)
    for (const s of cs || []) ids.add((s as any).id)
  }
  managedStoreIds.value = [...ids]
}

const ACTIVE = ['accepted', 'paid', 'ready', 'shipped', 'delivered', 'pending', 'pending_cod']
const CLOSED = ['cancelled', 'rejected']

function matches(filter: string, status: string) {
  if (filter === 'all') return true
  if (filter === 'active') return ACTIVE.includes(status)
  if (filter === 'closed') return CLOSED.includes(status)
  return status === filter
}

const statusFilters = computed(() => {
  const count = (f: string) => orders.value.filter(o => matches(f, o.status)).length
  return [
    { value: 'all', label: t('store.allCategories'), icon: receiptOutline, count: 0, badgeColor: 'medium' },
    { value: 'awaiting_seller', label: t('marketplace.seller.filterNew'), icon: hourglassOutline, count: count('awaiting_seller'), badgeColor: 'warning' },
    { value: 'payment_sent', label: t('marketplace.seller.filterCheckPayment'), icon: cardOutline, count: count('payment_sent'), badgeColor: 'warning' },
    { value: 'delivered', label: t('marketplace.seller.filterWaitingBuyer'), icon: hourglassOutline, count: count('delivered'), badgeColor: 'tertiary' },
    { value: 'active', label: t('marketplace.orders.filterActive'), icon: cubeOutline, count: count('active'), badgeColor: 'tertiary' },
    { value: 'completed', label: t('store.orderCompleted'), icon: checkmarkCircleOutline, count: 0, badgeColor: 'medium' },
    { value: 'closed', label: t('marketplace.orders.filterClosed'), icon: closeOutline, count: 0, badgeColor: 'danger' },
  ]
})

const filteredOrders = computed(() => orders.value.filter(o => matches(selectedStatus.value, o.status)))

function formatPrice(price: number) { return Number(price).toLocaleString() }

function localized(zh: string | null | undefined, en: string | null | undefined): string {
  if (locale.value === 'zh') return zh || en || ''
  return en || zh || ''
}

function formatDate(d: string) {
  return new Date(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
}

function statusColor(status: string) {
  const map: Record<string, string> = {
    pending: 'warning', pending_cod: 'warning', awaiting_seller: 'warning', accepted: 'tertiary', payment_sent: 'warning',
    paid: 'success', ready: 'success', shipped: 'tertiary', delivered: 'tertiary', completed: 'medium', cancelled: 'danger', rejected: 'danger'
  }
  return map[status] || 'medium'
}

function statusIcon(status: string) {
  const map: Record<string, any> = { pending: timeOutline, pending_cod: timeOutline, paid: cardOutline, shipped: cubeOutline, completed: checkmarkCircleOutline, cancelled: closeOutline }
  return map[status] || receiptOutline
}

function getActions(status: string) {
  const actions: Record<string, Array<{ status: string; label: string; icon: any; color: string }>> = {
    pending: [
      { status: 'paid', label: 'Mark Paid', icon: cardOutline, color: 'success' },
      { status: 'cancelled', label: 'Cancel', icon: closeOutline, color: 'danger' }
    ],
    pending_cod: [
      { status: 'shipped', label: 'Mark Shipped (COD)', icon: cubeOutline, color: 'tertiary' },
      { status: 'cancelled', label: 'Cancel', icon: closeOutline, color: 'danger' }
    ],
    paid: [
      { status: 'shipped', label: 'Mark Shipped', icon: cubeOutline, color: 'tertiary' },
      { status: 'cancelled', label: 'Cancel', icon: closeOutline, color: 'danger' }
    ],
    shipped: [
      { status: 'completed', label: 'Mark Done', icon: checkmarkCircleOutline, color: 'success' }
    ]
  }
  return actions[status] || []
}

async function handleCreateShipment(orderId: string) {
  try {
    const result = await createLogisticsOrder(orderId)
    if (result?.success) {
      const toast = await toastController.create({
        message: `✅ Shipment created! Shipping No: ${result.cvs_payment_no || result.logistics_id}`,
        duration: 3000, color: 'success', position: 'bottom'
      })
      toast.present()
      // Refresh order data
      await fetchOrders()
    }
  } catch (err: any) {
    const toast = await toastController.create({
      message: `⚠️ ${err.message || 'Failed to create shipment'}`,
      duration: 3000, color: 'warning', position: 'bottom'
    })
    toast.present()
  }
}

async function handleCreateHomeShipment(orderId: string) {
  try {
    const result = await createHomeDeliveryOrder(orderId)
    if (result?.success) {
      const toast = await toastController.create({
        message: `✅ 📦 Shipped via Black Cat! Tracking: ${result.tracking_number || result.logistics_id}`,
        duration: 4000, color: 'success', position: 'bottom'
      })
      toast.present()
      await fetchOrders()
      await fetchCounts()
    }
  } catch (err: any) {
    const toast = await toastController.create({
      message: `⚠️ ${err.message || 'Failed to create home delivery shipment'}`,
      duration: 3000, color: 'warning', position: 'bottom'
    })
    toast.present()
  }
}

async function handlePrintLabel(orderId: string) {
  try {
    await printShippingLabel(orderId)
  } catch (err: any) {
    const toast = await toastController.create({
      message: `⚠️ ${err.message || 'Failed to get label'}`,
      duration: 3000, color: 'warning', position: 'bottom'
    })
    toast.present()
  }
}

function toggleExpand(id: string) {
  expandedId.value = expandedId.value === id ? null : id
}

async function fetchCounts() {
  // Counts come from the loaded orders (see statusFilters); kept for the legacy shipment buttons.
}

async function fetchOrders() {
  loading.value = true
  let query = supabase
    .from('store_orders')
    .select(ORDER_SELECT)
    .order('created_at', { ascending: false })
    .limit(200)

  if (!isGlobalAdmin.value) {
    if (managedStoreIds.value.length === 0) {
      orders.value = []
      loading.value = false
      return
    }
    query = query.in('store_id', managedStoreIds.value)
  }

  const { data, error } = await query
  if (error) console.error('Seller orders load failed:', error.message)
  orders.value = data || []
  loading.value = false
}

async function toast(message: string, color = 'success') {
  const el = await toastController.create({ message, duration: 2500, color, position: 'bottom' })
  el.present()
}

async function askText(header: string, message: string, placeholder: string, required = false): Promise<string | null> {
  const alert = await alertController.create({
    header, message,
    inputs: [{ name: 'text', type: 'text', placeholder, attributes: { maxlength: 300 } }],
    buttons: [{ text: t('marketplace.orders.keep'), role: 'cancel' }, { text: t('marketplace.seller.confirm'), role: 'confirm' }],
  })
  await alert.present()
  const { role, data } = await alert.onDidDismiss()
  if (role !== 'confirm') return null
  const text = String(data?.values?.text || '').trim()
  if (required && !text) {
    toast(t('marketplace.seller.needText'), 'warning')
    return null
  }
  return text
}

function actionLabel(order: any, next: string) {
  if (order.status === 'payment_sent' && next === 'paid') return t('marketplace.seller.confirmPayment')
  if (order.status === 'payment_sent' && next === 'accepted') return t('marketplace.seller.paymentNotFound')
  if (next === 'paid') return t('marketplace.seller.markPaid')
  // Handover: "We met" for meet-ups and pickups, "Delivered" otherwise. The buyer then taps Received.
  if (next === 'delivered') return t(['cod_meetup', 'pickup'].includes(order.delivery_method) ? 'marketplace.chatOrder.haveMet' : 'marketplace.chatOrder.delivered')
  if (order.status === 'delivered' && next === 'completed') return t('marketplace.seller.closeNoAnswer')
  return t('marketplace.seller.to_' + next)
}

async function decide(order: any, accept: boolean) {
  let note: string | null = ''
  if (!accept) {
    note = await askText(t('marketplace.seller.rejectTitle'), t('marketplace.seller.rejectBody'), t('marketplace.seller.reasonPlaceholder'), true)
    if (note === null) return
  }
  updating.value = true
  try {
    await merchantDecideOrder(order.id, accept, note)
    toast(accept ? t('marketplace.seller.accepted') : t('marketplace.seller.rejected'))
    await fetchOrders()
  } catch (err) {
    toast(marketplaceErrorMessage(err), 'danger')
  } finally {
    updating.value = false
  }
}

async function moveOrder(order: any, next: string) {
  const opts: { trackingNumber?: string; courierName?: string; note?: string } = {}
  if (next === 'shipped' && order.delivery_method === 'seller_ships') {
    const tracking = await askText(t('marketplace.seller.trackingTitle'), t('marketplace.seller.trackingBody'), t('store.trackingNumber'), true)
    if (tracking === null) return
    opts.trackingNumber = tracking
  } else if (next === 'cancelled' || (order.status === 'payment_sent' && next === 'accepted')) {
    const reason = await askText(actionLabel(order, next), t('marketplace.seller.tellBuyer'), t('marketplace.seller.reasonPlaceholder'), true)
    if (reason === null) return
    opts.note = reason
  }
  updating.value = true
  try {
    await merchantUpdateOrder(order.id, next, opts)
    toast(t('marketplace.seller.updated'))
    await fetchOrders()
  } catch (err) {
    toast(marketplaceErrorMessage(err), 'danger')
  } finally {
    updating.value = false
  }
}

async function openProof(path: string) {
  const url = await paymentProofUrl(path)
  if (url) openImageViewer(url)
  else toast(t('marketplace.errors.generic'), 'danger')
}

async function updateOrderStatus(orderId: string, newStatus: string) {
  updating.value = true
  const { error } = await supabase
    .from('store_orders')
    .update({ status: newStatus, updated_at: new Date().toISOString() })
    .eq('id', orderId)

  if (!error) {
    // Update locally
    const order = orders.value.find((o: any) => o.id === orderId)
    if (order) order.status = newStatus

    await fetchCounts()

    const toast = await toastController.create({
      message: `✅ Order updated to ${newStatus}`,
      duration: 1500,
      color: 'success'
    })
    toast.present()
  } else {
    const toast = await toastController.create({
      message: `❌ ${error.message}`,
      duration: 2000,
      color: 'danger'
    })
    toast.present()
  }
  updating.value = false
}

async function doRefresh(event: any) {
  await Promise.all([fetchOrders(), fetchCounts()])
  event.target.complete()
}


onMounted(async () => {
  await resolvePermissions()
  await fetchOrders()
  // Opened from an order card in the chat: show that order.
  const want = ordersRoute.query.order
  if (typeof want === 'string') expandedId.value = want
})
</script>

<style scoped>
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

.chip-emoji { margin-right: 4px; }

.chip-badge {
  font-size: 10px;
  margin-left: 4px;
  border-radius: 8px;
  padding: 2px 5px;
  min-width: 18px;
}



/* Orders list */

/* Orders list */
.orders-list {
  padding: 0 16px 24px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.order-card {
  background: var(--card-bg);
  border-radius: var(--radius-lg);
  padding: 14px 16px;
  box-shadow: var(--card-shadow);
  cursor: pointer;
  transition: transform 0.15s;
}

.order-card:active { transform: scale(0.98); }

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
.chip-status-icon { margin-right: 4px; font-size: 16px; }

.order-total {
  font-size: 1rem;
  font-weight: 700;
  color: var(--ion-color-carrot);
}

.buyer-row {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 10px;
  font-size: 0.82rem;
  color: var(--ion-text-color);
}

.buyer-row ion-icon {
  font-size: 14px;
  color: var(--ion-color-medium);
}

.buyer-email {
  color: var(--ion-color-medium);
  font-size: 0.75rem;
}

/* Expanded */
.order-details {
  border-top: 1px solid rgba(0, 0, 0, 0.06);
  margin-top: 12px;
  padding-top: 12px;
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

.items-section {
  margin: 12px 0;
  padding: 10px;
  background: rgba(0, 0, 0, 0.02);
  border-radius: 10px;
}

.order-item-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 0.82rem;
  padding: 4px 0;
}

.order-item-row + .order-item-row {
  border-top: 1px solid rgba(0, 0, 0, 0.04);
  padding-top: 6px;
}

.item-name {
  flex: 1;
  font-weight: 500;
  color: var(--ion-text-color);
}

.item-qty {
  margin: 0 8px;
  color: var(--ion-color-medium);
  font-size: 0.78rem;
}

.item-price {
  font-weight: 600;
  color: var(--ion-color-carrot);
}

.status-actions {
  display: flex;
  gap: 8px;
  margin-top: 10px;
  flex-wrap: wrap;
}

.status-actions ion-button {
  --border-radius: 10px;
  font-size: 0.78rem;
  font-weight: 600;
  text-transform: none;
}

/* Transitions */
.slide-down-enter-active,
.slide-down-leave-active {
  transition: all 0.25s ease;
}
.slide-down-enter-from,
.slide-down-leave-to {
  opacity: 0;
  max-height: 0;
  overflow: hidden;
}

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

/* Skeleton */
.skeleton-card {
  pointer-events: none;
}

/* Dark mode */
.ion-palette-dark .order-card {
  background: var(--ion-color-step-100, #1e1e1e);
  box-shadow: var(--card-shadow);
}

.ion-palette-dark .order-details {
  border-top-color: rgba(255, 255, 255, 0.08);
}

.ion-palette-dark .items-section {
  background: rgba(255, 255, 255, 0.04);
}

/* Logistics section */
.logistics-section {
  margin-top: 12px;
  padding: 12px;
  background: rgba(var(--ion-color-carrot-rgb), 0.06);
  border-radius: 12px;
  border: 1px solid rgba(var(--ion-color-carrot-rgb), 0.12);
}

.logistics-header {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 8px;
  font-size: 0.85rem;
  color: var(--ion-color-carrot);
}

.logistics-code {
  font-size: 0.75rem;
  color: var(--ion-color-medium);
}

.logistics-actions {
  display: flex;
  gap: 8px;
  margin-top: 8px;
  flex-wrap: wrap;
}

.logistics-actions ion-button {
  --border-radius: 10px;
  font-size: 0.76rem;
  font-weight: 600;
  text-transform: none;
}

.home-delivery-section {
  background: rgba(var(--ion-color-warning-rgb, 255, 196, 9), 0.06);
  border: 1px solid rgba(var(--ion-color-warning-rgb, 255, 196, 9), 0.15);
}

.home-delivery-section .logistics-header {
  color: var(--ion-color-warning-shade, #e0ac08);
}

.cod-badge {
  font-weight: 700;
  color: var(--ion-color-success);
}

/* Marketplace 2.2 */
.pay-row { margin-top: 2px; }
.tel-link { color: var(--ion-color-carrot); font-weight: 600; text-decoration: none; }
.black-text { --color: #000; font-weight: 700; }
.seller-hint { font-size: 0.78rem; color: var(--ion-color-medium); margin: 6px 0 0; }
</style>
