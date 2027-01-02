<template>
  <ion-page>
    <ion-header>
      <app-header :title="$t('marketplace.receipt.title')" :showBack="true" icon="none" />
    </ion-header>

    <ion-content :fullscreen="true">
      <div v-if="loading" class="ion-text-center ion-padding"><ion-spinner name="dots" /></div>
      <p v-else-if="!order" class="empty">{{ $t('marketplace.receipt.notFound') }}</p>

      <div v-else class="receipt-wrap">
        <RateOrderCard :order="order" />

        <!-- In-app receipt: store, order number, every item with how many and the price, totals, how it was paid. -->
        <div class="receipt">
          <div class="receipt-head">
            <img v-if="order.merchant_stores?.logo_url" :src="order.merchant_stores.logo_url" alt="" class="logo" />
            <strong class="store-name">{{ localized(order.merchant_stores?.name_zh, order.merchant_stores?.name) }}</strong>
            <span class="muted">{{ $t('marketplace.receipt.orderNo', { no: order.id.slice(0, 8).toUpperCase() }) }}</span>
            <span class="muted">{{ formatDateTime(order.created_at) }}</span>
            <span :class="['status', order.status]">{{ $t('marketplace.status.' + order.status) }}</span>
          </div>

          <div class="rule"></div>

          <div class="row head-row">
            <span class="c-name">{{ $t('marketplace.receipt.item') }}</span>
            <span class="c-qty">{{ $t('marketplace.receipt.qty') }}</span>
            <span class="c-amt">{{ $t('marketplace.receipt.amount') }}</span>
          </div>
          <div v-for="it in order.store_order_items || []" :key="it.id" class="row">
            <span class="c-name">
              {{ localized(it.store_products?.name_zh, it.store_products?.name) }}<template v-if="it.size"> ({{ it.size }})</template>
              <small class="muted">{{ $t('store.twd') }}{{ money(it.unit_price) }} {{ $t('marketplace.receipt.each') }}</small>
            </span>
            <span class="c-qty">{{ it.quantity }}</span>
            <span class="c-amt">{{ $t('store.twd') }}{{ money(it.unit_price * it.quantity) }}</span>
          </div>

          <div class="rule"></div>

          <div class="row sum"><span class="c-name">{{ $t('marketplace.receipt.subtotal') }}</span><span class="c-amt">{{ $t('store.twd') }}{{ money(subtotal) }}</span></div>
          <div class="row sum" v-if="Number(order.shipping_fee) > 0"><span class="c-name">{{ $t('marketplace.receipt.deliveryFee') }}</span><span class="c-amt">{{ $t('store.twd') }}{{ money(order.shipping_fee) }}</span></div>
          <div class="row total"><span class="c-name">{{ $t('marketplace.receipt.total') }}</span><span class="c-amt">{{ $t('store.twd') }}{{ money(order.total_amount) }}</span></div>
          <div class="row sum muted"><span class="c-name">{{ $t('marketplace.receipt.itemsCount', { n: itemCount }, itemCount) }}</span></div>

          <div class="rule"></div>

          <dl class="facts">
            <template v-if="order.payment_method"><dt>{{ $t('marketplace.receipt.payment') }}</dt><dd>{{ $t('marketplace.payment.' + order.payment_method) }}<template v-if="order.payment_reference"> · {{ order.payment_reference }}</template></dd></template>
            <template v-if="order.delivery_method"><dt>{{ $t('marketplace.receipt.delivery') }}</dt><dd>{{ $t('marketplace.delivery.' + order.delivery_method) }}</dd></template>
            <template v-if="order.meet_place?.name"><dt>{{ $t('marketplace.receipt.meetPlace') }}</dt><dd>{{ order.meet_place.name }}<template v-if="order.meet_place.address"><br />{{ order.meet_place.address }}</template></dd></template>
            <template v-if="order.buyer_name"><dt>{{ $t('marketplace.receipt.buyer') }}</dt><dd>{{ order.buyer_name }}</dd></template>
            <template v-if="order.accepted_at"><dt>{{ $t('marketplace.receipt.accepted') }}</dt><dd>{{ formatDateTime(order.accepted_at) }}</dd></template>
            <template v-if="order.handed_over_at"><dt>{{ $t('marketplace.receipt.handedOver') }}</dt><dd>{{ formatDateTime(order.handed_over_at) }}</dd></template>
            <template v-if="order.received_at"><dt>{{ $t('marketplace.receipt.received') }}</dt><dd>{{ formatDateTime(order.received_at) }}</dd></template>
          </dl>

          <p class="muted foot">{{ $t('marketplace.receipt.footnote') }}</p>
        </div>

        <ion-button v-if="order.status === 'delivered'" expand="block" color="carrot" class="black-text" :disabled="busy" @click="confirmReceived">
          {{ $t('marketplace.chatOrder.received') }}
        </ion-button>
        <ion-button v-if="order.conversation_id" expand="block" fill="outline" color="carrot" @click="pushOrBack(router, '/store/chat/' + order.conversation_id)">
          {{ $t('marketplace.orders.messageSeller') }}
        </ion-button>
      </div>
    </ion-content>
  </ion-page>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { IonPage, IonHeader, IonContent, IonSpinner, IonButton, alertController, toastController, onIonViewWillEnter } from '@ionic/vue'
import { useI18n } from 'vue-i18n'
import AppHeader from '@/components/AppHeader.vue'
import RateOrderCard from '@/components/store/RateOrderCard.vue'
import { pushOrBack } from '@/utils/pushOrBack'
import { supabase } from '@/plugins/supabaseClient'
import { ORDER_SELECT, buyerConfirmReceived, marketplaceErrorMessage } from '@/services/MarketplaceService'

const { t, locale } = useI18n()
const route = useRoute()
const router = useRouter()
const order = ref<any>(null)
const loading = ref(true)
const busy = ref(false)

const subtotal = computed(() => (order.value?.store_order_items || []).reduce((n: number, i: any) => n + Number(i.unit_price) * Number(i.quantity), 0))
const itemCount = computed(() => (order.value?.store_order_items || []).reduce((n: number, i: any) => n + Number(i.quantity), 0))

function localized(zh?: string | null, en?: string | null) {
  return (locale.value === 'zh' ? zh || en : en || zh) || ''
}
function money(n: number | string) { return Number(n || 0).toLocaleString() }
function formatDateTime(d: string) {
  return new Date(d).toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
}

async function load() {
  loading.value = !order.value
  const { data } = await supabase.from('store_orders').select(ORDER_SELECT).eq('id', route.params.id as string).maybeSingle()
  order.value = data
  loading.value = false
}

async function confirmReceived() {
  const alert = await alertController.create({
    header: t('marketplace.chatOrder.receivedTitle'),
    message: t('marketplace.chatOrder.receivedBody'),
    buttons: [{ text: t('common.cancel'), role: 'cancel' }, { text: t('marketplace.chatOrder.received'), role: 'confirm' }],
  })
  await alert.present()
  const { role } = await alert.onDidDismiss()
  if (role !== 'confirm') return
  busy.value = true
  try {
    await buyerConfirmReceived(order.value.id)
    await load()
  } catch (err) {
    const el = await toastController.create({ message: marketplaceErrorMessage(err), duration: 2500, color: 'danger' })
    el.present()
  } finally {
    busy.value = false
  }
}

// Every visit, not just the first: Ionic keeps the page, and the order may have moved on since.
onIonViewWillEnter(load)
</script>

<style scoped>
.receipt-wrap { padding: 16px; display: flex; flex-direction: column; gap: 10px; max-width: 520px; margin: 0 auto; }
.receipt { background: var(--card-bg, var(--ion-card-background, #fff)); border: 1px solid var(--card-border, transparent); box-shadow: var(--card-shadow); border-radius: 16px; padding: 18px 16px; color: var(--ion-text-color); }
.receipt-head { display: flex; flex-direction: column; align-items: center; gap: 3px; text-align: center; }
.logo { width: 48px; height: 48px; border-radius: 50%; object-fit: cover; margin-bottom: 4px; }
.store-name { font-size: 1.05rem; }
.muted { color: var(--ion-color-medium); font-size: 0.78rem; }
.status { margin-top: 6px; font-size: 0.72rem; font-weight: 700; padding: 3px 10px; border-radius: 999px; background: rgba(230, 126, 34, 0.14); color: var(--ion-color-carrot-shade, #b35f12); }
.status.completed { background: rgba(46, 160, 67, 0.15); color: #1d7a33; }
.status.cancelled, .status.rejected { background: rgba(220, 53, 69, 0.12); color: #b02a37; }
.rule { border-top: 1px dashed rgba(0, 0, 0, 0.18); margin: 12px 0; }
.row { display: flex; gap: 8px; align-items: flex-start; padding: 4px 0; font-size: 0.88rem; }
.head-row { font-size: 0.72rem; font-weight: 700; color: var(--ion-color-medium); text-transform: uppercase; letter-spacing: 0.03em; }
.c-name { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.c-qty { width: 36px; text-align: center; font-variant-numeric: tabular-nums; }
.c-amt { min-width: 80px; text-align: right; font-variant-numeric: tabular-nums; }
.row.total { font-weight: 800; font-size: 1rem; }
.facts { display: grid; grid-template-columns: auto 1fr; gap: 6px 12px; margin: 0; font-size: 0.82rem; }
.facts dt { color: var(--ion-color-medium); }
.facts dd { margin: 0; text-align: right; }
.foot { margin: 14px 0 0; text-align: center; }
.empty { text-align: center; color: var(--ion-color-medium); padding: 40px 16px; }
.black-text { --color: #000; font-weight: 700; }
.ion-palette-dark .rule { border-color: rgba(255, 255, 255, 0.2); }
.ion-palette-dark .status { color: #f5a65b; }
.ion-palette-dark .status.completed { color: #6fd389; }
.ion-palette-dark .status.cancelled, .ion-palette-dark .status.rejected { color: #ff8a95; }
</style>
