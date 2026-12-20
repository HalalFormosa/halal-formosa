<template>
  <!-- Order posted into the chat: who, what, how many, total, and the buttons for the next step. -->
  <div v-if="msg.kind === 'order'" class="chat-card order-card">
    <div class="card-head">
      <ion-icon :icon="receiptOutline" />
      <span>{{ $t('marketplace.chatOrder.title') }}</span>
      <span v-if="order" :class="['status-badge', order.status]">{{ $t(isSeller && order.status === 'delivered' ? 'marketplace.seller.filterWaitingBuyer' : 'marketplace.status.' + order.status) }}</span>
    </div>
    <p v-if="p.buyer_name" class="card-line"><strong>{{ p.buyer_name }}</strong></p>
    <p v-if="p.drop_title" class="card-sub">{{ $t('marketplace.chatOrder.preorder', { title: p.drop_title }) }}</p>
    <div class="lines">
      <div v-for="(it, i) in p.items || []" :key="i" class="line">
        <span class="line-name">{{ localized(it.name_zh, it.name) }}</span>
        <span class="line-qty">× {{ it.quantity }}</span>
        <span class="line-price">{{ $t('store.twd') }}{{ money(it.unit_price * it.quantity) }}</span>
      </div>
      <div v-if="p.fee > 0" class="line muted">
        <span class="line-name">{{ $t('marketplace.receipt.deliveryFee') }}</span>
        <span class="line-price">{{ $t('store.twd') }}{{ money(p.fee) }}</span>
      </div>
      <div class="line total">
        <span class="line-name">{{ $t('marketplace.receipt.total') }}</span>
        <span class="line-price">{{ $t('store.twd') }}{{ money(p.total) }}</span>
      </div>
    </div>
    <p class="card-sub">
      {{ $t('marketplace.payment.' + p.payment_method) }} · {{ $t('marketplace.delivery.' + p.delivery_method) }}<template v-if="p.place?.name"> · {{ p.place.name }}</template>
    </p>

    <div v-if="isSeller && order?.status === 'awaiting_seller'" class="card-actions">
      <ion-button size="small" fill="outline" color="medium" :disabled="busy" @click="decide(false)">{{ $t('marketplace.seller.reject') }}</ion-button>
      <ion-button size="small" color="carrot" class="black-text" :disabled="busy" @click="decide(true)">{{ $t('marketplace.seller.accept') }}</ion-button>
    </div>
    <div v-else-if="isSeller && order && handoverStep" class="card-actions">
      <ion-button size="small" color="carrot" class="black-text" :disabled="busy" @click="handOver">
        {{ $t(order.delivery_method === 'cod_meetup' || order.delivery_method === 'pickup' ? 'marketplace.chatOrder.haveMet' : 'marketplace.chatOrder.delivered') }}
      </ion-button>
    </div>
    <div v-else-if="!isSeller && order?.status === 'delivered'" class="card-actions">
      <ion-button size="small" color="carrot" class="black-text" :disabled="busy" @click="received">{{ $t('marketplace.chatOrder.received') }}</ion-button>
    </div>
    <ion-button v-if="!isSeller && order?.status === 'completed'" size="small" expand="block" fill="outline" color="carrot" @click="openDetails">
      <ion-icon :icon="receiptOutline" slot="start" />
      {{ $t('marketplace.chatOrder.viewReceipt') }}
    </ion-button>
    <ion-button v-else-if="order" size="small" fill="clear" color="medium" class="details-btn" @click="openDetails">
      {{ isSeller ? $t('marketplace.chatOrder.manage') : $t('marketplace.chatOrder.receipt') }}
    </ion-button>
  </div>

  <!-- Meeting place (fixed place) or the note to agree on one. -->
  <div v-else-if="msg.kind === 'location'" class="chat-card location-card">
    <div class="card-head">
      <ion-icon :icon="locationOutline" />
      <span>{{ p.flexible ? $t('marketplace.chatOrder.agreePlace') : $t('marketplace.chatOrder.meetHere') }}</span>
    </div>
    <template v-if="p.place">
      <p class="card-line"><strong>{{ p.place.name }}</strong></p>
      <p v-if="p.place.address" class="card-sub">{{ p.place.address }}</p>
      <p v-if="p.place.note" class="card-sub">{{ p.place.note }}</p>
      <ion-button v-if="mapsUrl" size="small" fill="outline" color="carrot" @click="openMaps">
        <ion-icon :icon="navigateOutline" slot="start" />
        {{ $t('marketplace.chatOrder.openMaps') }}
      </ion-button>
    </template>
    <p v-else class="card-sub">{{ msg.message }}</p>
  </div>

  <!-- Status line (accepted, handed over, received, cancelled). -->
  <div v-else class="chat-status">
    <span>{{ msg.message }}</span>
    <ion-button v-if="!isSeller && p.status === 'delivered' && order?.status === 'delivered'" size="small" color="carrot" class="black-text" :disabled="busy" @click="received">
      {{ $t('marketplace.chatOrder.received') }}
    </ion-button>
    <ion-button v-if="!isSeller && p.status === 'completed' && order" size="small" fill="outline" color="carrot" @click="openDetails">
      <ion-icon :icon="receiptOutline" slot="start" />
      {{ $t('marketplace.chatOrder.viewReceipt') }}
    </ion-button>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { pushOrBack } from '@/utils/pushOrBack'
import { IonButton, IonIcon, alertController, toastController } from '@ionic/vue'
import { receiptOutline, locationOutline, navigateOutline } from 'ionicons/icons'
import { useI18n } from 'vue-i18n'
import {
  merchantDecideOrder, merchantUpdateOrder, buyerConfirmReceived, marketplaceErrorMessage, placeMapsUrl
} from '@/services/MarketplaceService'
import { visibleHeader } from '@/utils/toastAnchor'

const props = defineProps<{
  msg: { kind?: string; message: string; payload?: any; order_id?: string | null }
  order?: { id: string; status: string; delivery_method: string; payment_method: string } | null
  isSeller: boolean
}>()
const emit = defineEmits<{ (e: 'changed'): void }>()

const { t, locale } = useI18n()
const router = useRouter()
const busy = ref(false)
const p = computed<any>(() => props.msg.payload || {})
const mapsUrl = computed(() => placeMapsUrl(p.value.place))

// Seller's handover step: cash after accepting, transfer after the money is in.
const handoverStep = computed(() => {
  const o = props.order
  if (!o) return false
  if (o.payment_method === 'cash') return ['accepted', 'ready'].includes(o.status)
  return ['paid', 'ready'].includes(o.status)
})

function localized(zh?: string | null, en?: string | null) {
  return (locale.value === 'zh' ? zh || en : en || zh) || ''
}
function money(n: number) { return Number(n || 0).toLocaleString() }
// In the chat: just below the header. When we move on to another page: at the bottom, as headers differ in height.
async function toast(message: string, color = 'success', leaving = false) {
  const place = leaving ? { position: 'bottom' as const } : { position: 'top' as const, positionAnchor: visibleHeader() }
  const el = await toastController.create({ message, duration: 2500, color, ...place })
  el.present()
}

async function run(fn: () => Promise<unknown>, done: string, leaving = false) {
  busy.value = true
  try {
    await fn()
    toast(done, 'success', leaving)
    emit('changed')
    return true
  } catch (err) {
    toast(marketplaceErrorMessage(err), 'danger')
    return false
  } finally {
    busy.value = false
  }
}

async function decide(accept: boolean) {
  if (!props.order) return
  if (accept) return run(() => merchantDecideOrder(props.order!.id, true), t('marketplace.seller.accepted'))
  const alert = await alertController.create({
    header: t('marketplace.seller.rejectTitle'),
    inputs: [{ name: 'note', type: 'textarea', placeholder: t('marketplace.seller.reasonPlaceholder') }],
    buttons: [
      { text: t('common.cancel'), role: 'cancel' },
      { text: t('marketplace.seller.reject'), handler: (v: any) => { run(() => merchantDecideOrder(props.order!.id, false, v?.note), t('marketplace.seller.rejected')) } },
    ],
  })
  await alert.present()
}

function handOver() {
  if (!props.order) return
  run(() => merchantUpdateOrder(props.order!.id, 'delivered'), t('marketplace.chatOrder.handedOver'))
}

async function received() {
  if (!props.order) return
  const orderId = props.order.id
  const alert = await alertController.create({
    header: t('marketplace.chatOrder.receivedTitle'),
    message: t('marketplace.chatOrder.receivedBody'),
    buttons: [
      { text: t('common.cancel'), role: 'cancel' },
      { text: t('marketplace.chatOrder.received'), role: 'confirm' },
    ],
  })
  await alert.present()
  const { role } = await alert.onDidDismiss()
  if (role !== 'confirm') return
  // Finished: go straight to the receipt.
  if (await run(() => buyerConfirmReceived(orderId), t('marketplace.chatOrder.thanks'), true)) pushOrBack(router, '/store/receipt/' + orderId)
}

function openMaps() {
  if (mapsUrl.value) window.open(mapsUrl.value, '_blank', 'noopener')
}

function openDetails() {
  if (!props.order) return
  if (props.isSeller) router.push({ path: '/merchant/store/orders', query: { order: props.order.id } })
  else pushOrBack(router, '/store/receipt/' + props.order.id)
}
</script>

<style scoped>
.chat-card { margin: 6px auto; width: min(340px, 88%); background: var(--ion-card-background, #fff); color: var(--ion-text-color); border: 1px solid rgba(0, 0, 0, 0.08); border-radius: 16px; padding: 12px 14px; box-shadow: 0 1px 4px rgba(0, 0, 0, 0.06); }
.card-head { display: flex; align-items: center; gap: 6px; font-weight: 700; font-size: 0.9rem; margin-bottom: 6px; }
.card-head ion-icon { color: var(--ion-color-carrot); font-size: 18px; }
.status-badge { margin-left: auto; font-size: 0.7rem; font-weight: 700; padding: 2px 8px; border-radius: 999px; background: rgba(230, 126, 34, 0.14); color: var(--ion-color-carrot-shade, #b35f12); }
.status-badge.completed { background: rgba(46, 160, 67, 0.15); color: #1d7a33; }
.status-badge.rejected, .status-badge.cancelled { background: rgba(220, 53, 69, 0.12); color: #b02a37; }
.card-line { margin: 2px 0; font-size: 0.9rem; }
.card-sub { margin: 4px 0; font-size: 0.8rem; color: var(--ion-color-medium); white-space: pre-line; }
.lines { margin: 6px 0; border-top: 1px dashed rgba(0, 0, 0, 0.12); padding-top: 6px; }
.line { display: flex; gap: 8px; font-size: 0.85rem; padding: 2px 0; }
.line-name { flex: 1; min-width: 0; }
.line-qty { color: var(--ion-color-medium); }
.line-price { font-variant-numeric: tabular-nums; }
.line.muted { color: var(--ion-color-medium); }
.line.total { font-weight: 800; border-top: 1px dashed rgba(0, 0, 0, 0.12); margin-top: 4px; padding-top: 6px; }
.card-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 8px; }
.details-btn { display: block; margin: 4px 0 0 auto; font-size: 0.75rem; }
.chat-status { display: flex; flex-direction: column; align-items: center; gap: 6px; margin: 8px auto; text-align: center; font-size: 0.78rem; color: var(--ion-color-medium); max-width: 80%; white-space: pre-line; }
.ion-palette-dark .chat-card { border-color: rgba(255, 255, 255, 0.1); }
.ion-palette-dark .status-badge.completed { color: #6fd389; }
.ion-palette-dark .status-badge.rejected, .ion-palette-dark .status-badge.cancelled { color: #ff8a95; }
</style>
