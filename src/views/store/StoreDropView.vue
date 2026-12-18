<template>
  <ion-page>
    <ion-header>
      <app-header :title="$t('marketplace.drop.title')" :showBack="true" icon="none" />
    </ion-header>

    <ion-content :fullscreen="true">
      <div v-if="loading" class="ion-text-center ion-padding"><ion-spinner name="dots" /></div>

      <div v-else-if="!drop" class="empty-state">
        <ion-icon :icon="alertCircleOutline" class="empty-icon" />
        <p>{{ $t('marketplace.drop.notFound') }}</p>
      </div>

      <div v-else class="drop-wrapper">
        <div v-if="drop.cover_images?.length" class="cover-strip">
          <img v-for="(src, i) in drop.cover_images" :key="i" :src="src" :alt="dropTitle" class="cover-img" loading="lazy" />
        </div>

        <div class="drop-card">
          <div class="drop-store" v-if="drop.merchant_stores" @click="router.push('/store/merchant/' + drop.store_id)">
            <img v-if="drop.merchant_stores.logo_url" :src="drop.merchant_stores.logo_url" alt="" class="store-logo" />
            <ion-icon v-else :icon="storefrontOutline" class="store-logo-icon" />
            <span>{{ localized(drop.merchant_stores.name_zh, drop.merchant_stores.name) }}</span>
            <span v-if="drop.merchant_stores.seller_type !== 'business'" class="seller-type">{{ $t('marketplace.sellerType.' + drop.merchant_stores.seller_type) }}</span>
          </div>

          <h1 class="drop-title">{{ dropTitle }}</h1>

          <div :class="['phase-pill', isFull ? 'closed' : phase]">
            <ion-icon :icon="timeOutline" />
            <span v-if="isFull">{{ $t('marketplace.drop.full') }}</span>
            <span v-else-if="phase === 'open'">{{ $t('marketplace.drop.closesIn', { time: timeLeft(drop.closes_at, now) }) }}</span>
            <span v-else-if="phase === 'upcoming'">{{ $t('marketplace.drop.opensIn', { time: timeLeft(drop.opens_at, now) }) }}</span>
            <span v-else>{{ $t('marketplace.drop.phase.' + phase) }}</span>
          </div>

          <div class="facts">
            <div class="fact"><ion-icon :icon="calendarOutline" /><span>{{ $t('marketplace.drop.orderWindow') }}: {{ formatDateTime(drop.opens_at) }} – {{ formatDateTime(drop.closes_at) }}</span></div>
            <div class="fact" v-if="drop.fulfil_starts_at"><ion-icon :icon="cubeOutline" /><span>{{ $t('marketplace.drop.fulfil') }}: {{ formatDateTime(drop.fulfil_starts_at) }}<template v-if="drop.fulfil_ends_at"> – {{ formatDateTime(drop.fulfil_ends_at) }}</template></span></div>
            <div class="fact" v-if="drop.fulfil_note"><ion-icon :icon="informationCircleOutline" /><span>{{ drop.fulfil_note }}</span></div>
            <div class="fact" v-if="drop.area_note"><ion-icon :icon="locationOutline" /><span>{{ drop.area_note }}</span></div>
          </div>

          <p v-if="isFull" class="full-note">{{ $t('marketplace.drop.fullNote') }}</p>
          <p v-if="isOwnStore" class="full-note">{{ $t('marketplace.drop.ownStore') }}<template v-if="capacity?.max"> {{ $t('marketplace.sellerDrops.ordersUsed', { used: capacity.used, max: capacity.max }) }}</template></p>

          <p v-if="dropDescription" class="drop-desc">{{ dropDescription }}</p>
        </div>

        <!-- Menu -->
        <div class="drop-card" v-if="items.length">
          <h3 class="section-title">{{ $t('marketplace.drop.menu') }}</h3>
          <div v-for="item in items" :key="item.product_id" class="menu-row">
            <img v-if="item.images?.[0]" :src="item.images[0]" :alt="item.name" class="menu-img" loading="lazy" />
            <div class="menu-info">
              <span class="menu-name">{{ localized(item.name_zh, item.name) }}</span>
              <span class="menu-price">{{ $t('store.twd') }}{{ formatPrice(item.price) }}</span>
              <span v-if="item.remaining !== null" :class="['menu-left', { out: item.remaining === 0 }]">
                {{ item.remaining === 0 ? $t('marketplace.drop.soldOut') : $t('marketplace.drop.left', { n: item.remaining }) }}
              </span>
            </div>
            <div v-if="canPick && item.remaining !== 0" class="quantity-stepper">
              <ion-button fill="clear" color="medium" class="stepper-btn" :aria-label="$t('marketplace.checkout.less')" @click="setQty(item, (qty[item.product_id] || 0) - 1)">
                <ion-icon :icon="removeOutline" slot="icon-only" />
              </ion-button>
              <span class="quantity-text">{{ qty[item.product_id] || 0 }}</span>
              <ion-button fill="clear" color="medium" class="stepper-btn" :aria-label="$t('marketplace.checkout.more')" @click="setQty(item, (qty[item.product_id] || 0) + 1)">
                <ion-icon :icon="addOutline" slot="icon-only" />
              </ion-button>
            </div>
          </div>
        </div>

        <!-- Other ways to order -->
        <div class="drop-card" v-if="otherModes.length">
          <h3 class="section-title">{{ canOrderInApp ? $t('marketplace.drop.otherWays') : $t('marketplace.drop.howToOrder') }}</h3>

          <ion-button v-if="otherModes.includes('message')" expand="block" fill="outline" color="carrot" class="mode-btn" @click="messageSeller">
            <ion-icon :icon="chatbubbleOutline" slot="start" />
            {{ $t('marketplace.drop.modeMessage') }}
          </ion-button>

          <ion-button v-if="otherModes.includes('form') && drop.form_url" expand="block" fill="outline" color="carrot" class="mode-btn" @click="openForm">
            <ion-icon :icon="documentTextOutline" slot="start" />
            {{ $t('marketplace.drop.modeForm') }}
          </ion-button>
          <p v-if="otherModes.includes('form') && drop.form_url" class="hint">{{ $t('marketplace.drop.formHint', { host: formHost }) }}</p>

          <template v-if="otherModes.includes('group') && groupInfo?.has_group">
            <ion-button v-if="groupInfo.url" expand="block" color="carrot" class="mode-btn black-text" @click="openGroup">
              <ion-icon :icon="peopleOutline" slot="start" />
              {{ $t('marketplace.drop.openGroup', { platform: $t('marketplace.group.platforms.' + (groupInfo.platform || 'other')) }) }}
            </ion-button>
            <ion-button v-else-if="groupInfo.my_status === 'pending'" expand="block" fill="outline" color="medium" class="mode-btn" disabled>
              {{ $t('marketplace.drop.groupPending') }}
            </ion-button>
            <ion-button v-else expand="block" fill="outline" color="carrot" class="mode-btn" :disabled="busy" @click="requestGroup">
              <ion-icon :icon="peopleOutline" slot="start" />
              {{ $t('marketplace.drop.requestGroup', { platform: $t('marketplace.group.platforms.' + (groupInfo.platform || 'other')) }) }}
            </ion-button>
            <p class="hint">{{ groupInfo.label || $t('marketplace.drop.groupHint') }}</p>
          </template>
        </div>

        <div class="drop-card report-row">
          <ion-button fill="clear" size="small" color="medium" @click="report">
            <ion-icon :icon="flagOutline" slot="start" />
            {{ $t('marketplace.report.button') }}
          </ion-button>
        </div>
      </div>
    </ion-content>

    <ion-footer v-if="drop && canPick">
      <ion-toolbar class="checkout-footer">
        <p v-if="canOrderInApp && !storeReady" class="setup-hint">{{ $t('marketplace.drop.sellerNotReady') }}</p>
        <ion-button v-if="canOrderInApp && storeReady" expand="block" color="carrot" class="order-btn black-text" :disabled="selectedCount === 0" @click="goCheckout">
          {{ selectedCount === 0 ? $t('marketplace.drop.pickItems') : $t('marketplace.drop.orderNow', { n: selectedCount, total: $t('store.twd') + formatPrice(selectedTotal) }, selectedCount) }}
        </ion-button>
        <!-- Order by message: opens the chat with the seller's order message filled in (name, items, how many, total). -->
        <ion-button expand="block" :fill="canOrderInApp && storeReady ? 'clear' : 'solid'" color="carrot" :class="['order-btn', { 'black-text': !(canOrderInApp && storeReady) }]" :disabled="selectedCount === 0 || busy" @click="orderByMessage">
          <ion-icon :icon="chatbubbleOutline" slot="start" />
          {{ selectedCount === 0 && !(canOrderInApp && storeReady) ? $t('marketplace.drop.pickItems') : $t('marketplace.drop.orderByMessage') }}
        </ion-button>
      </ion-toolbar>
    </ion-footer>
  </ion-page>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  IonPage, IonHeader, IonContent, IonFooter, IonToolbar, IonButton, IonIcon, IonSpinner, toastController
} from '@ionic/vue'
import {
  alertCircleOutline, storefrontOutline, timeOutline, calendarOutline, cubeOutline, informationCircleOutline, locationOutline,
  addOutline, removeOutline, chatbubbleOutline, documentTextOutline, peopleOutline, flagOutline
} from 'ionicons/icons'
import { useI18n } from 'vue-i18n'
import AppHeader from '@/components/AppHeader.vue'
import { supabase } from '@/plugins/supabaseClient'
import { useStoreCart } from '@/composables/useStoreCart'
import { useStoreChat } from '@/composables/useStoreChat'
import { ActivityLogService } from '@/services/ActivityLogService'
import {
  DROP_SELECT, dropPhase, fillOrderTemplate, timeLeft, getDropItems, getDropCapacity, getStoreGroupInfo, requestStoreGroupJoin, marketplaceErrorMessage,
  type DropCapacity, type DropItem, type StoreGroupInfo
} from '@/services/MarketplaceService'
import { reportMarketplaceItem } from '@/services/MarketplaceReport'

const { t, locale } = useI18n()
const route = useRoute()
const router = useRouter()
const { addItem, removeItem } = useStoreCart()
const { getOrCreateConversation } = useStoreChat()

const dropId = route.params.id as string
const loading = ref(true)
const drop = ref<any>(null)
const items = ref<DropItem[]>([])
const groupInfo = ref<StoreGroupInfo | null>(null)
const qty = reactive<Record<string, number>>({})
const busy = ref(false)
const now = ref(Date.now())
let timer: ReturnType<typeof setInterval> | null = null

const phase = computed(() => (drop.value ? dropPhase(drop.value, now.value) : 'closed'))
const modes = computed<string[]>(() => drop.value?.order_modes || [])
const capacity = ref<DropCapacity | null>(null)
const myId = ref<string | null>(null)
const isFull = computed(() => phase.value === 'open' && modes.value.includes('in_app') && !!capacity.value?.full)
// Sellers can't order from themselves, so their own pre-order shows no order buttons.
const isOwnStore = computed(() => !!myId.value && drop.value?.merchant_stores?.user_id === myId.value)
const canOrderInApp = computed(() => phase.value === 'open' && modes.value.includes('in_app'))
// Buyers can pick items whenever the pre-order is open and takes in-app or message orders.
const canPick = computed(() => phase.value === 'open' && !isFull.value && !isOwnStore.value && (modes.value.includes('in_app') || modes.value.includes('message')))
// In-app checkout needs a direct payment method and a direct delivery method on the store.
const storeReady = computed(() => {
  const st = drop.value?.merchant_stores
  if (!st) return false
  const pays: string[] = st.payment_methods || []
  const opts = st.delivery_options
  const has = (m: string) => Array.isArray(opts) ? opts.includes(m) : !!(opts && typeof opts === 'object' && m in opts)
  return pays.some(p => p === 'cash' || p === 'bank_transfer') && ['pickup', 'cod_meetup', 'seller_delivery', 'seller_ships'].some(has)
})
const otherModes = computed(() => (isOwnStore.value || phase.value === 'closed' || phase.value === 'cancelled' ? [] : modes.value.filter(m => m !== 'in_app')))
const dropTitle = computed(() => localized(drop.value?.title_zh, drop.value?.title))
const dropDescription = computed(() => localized(drop.value?.description_zh, drop.value?.description))
const formHost = computed(() => { try { return new URL(drop.value?.form_url).host } catch { return '' } })

const selectedCount = computed(() => Object.values(qty).reduce((a, b) => a + b, 0))
const selectedTotal = computed(() => items.value.reduce((sum, i) => sum + (qty[i.product_id] || 0) * Number(i.price), 0))

function localized(zh: string | null | undefined, en: string | null | undefined): string {
  return (locale.value === 'zh' ? zh || en : en || zh) || ''
}
function formatPrice(p: number) { return Number(p).toLocaleString() }
function formatDateTime(d: string) {
  return new Date(d).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
}
async function toast(message: string, color = 'success') {
  const el = await toastController.create({ message, duration: 2500, color, position: 'bottom' })
  el.present()
}

function setQty(item: DropItem, n: number) {
  const max = Math.min(99, item.remaining ?? 99)
  qty[item.product_id] = Math.max(0, Math.min(max, n))
}

function goCheckout() {
  for (const item of items.value) {
    const n = qty[item.product_id] || 0
    // Replace what the cart had, so going back and ordering again doesn't add it twice.
    removeItem(item.product_id)
    if (n > 0) addItem({ id: item.product_id, name: localized(item.name_zh, item.name), price: Number(item.price), image: item.images?.[0] }, n)
  }
  ActivityLogService.log('store_drop_checkout', { drop_id: dropId, items: selectedCount.value })
  router.push({ path: '/store/checkout', query: { store: drop.value.store_id, drop: dropId } })
}

async function needSignIn(): Promise<boolean> {
  const { data: { session } } = await supabase.auth.getSession()
  if (session && !session.user.is_anonymous) return false
  router.push({ path: '/login', query: { redirect: route.fullPath } })
  return true
}

async function orderByMessage() {
  if (await needSignIn()) return
  busy.value = true
  try {
    const { data: { session } } = await supabase.auth.getSession()
    const { data: me } = await supabase.from('user_profiles').select('display_name').eq('id', session!.user.id).maybeSingle()
    const picked = items.value.filter(i => (qty[i.product_id] || 0) > 0)
    const text = fillOrderTemplate(drop.value.order_template || drop.value.merchant_stores?.order_template, {
      name: (me as any)?.display_name || '',
      items: picked.map(i => `- ${localized(i.name_zh, i.name)} x${qty[i.product_id]}`).join('\n'),
      total: formatPrice(selectedTotal.value),
      preorder: dropTitle.value,
      store: localized(drop.value.merchant_stores?.name_zh, drop.value.merchant_stores?.name),
      phone: '', delivery: '', place: '',
    })
    const convId = await getOrCreateConversation(drop.value.merchant_stores.user_id)
    ActivityLogService.log('store_drop_order_message', { drop_id: dropId, items: selectedCount.value })
    if (convId) router.push({ path: `/store/chat/${convId}`, query: { text } })
  } finally {
    busy.value = false
  }
}

async function messageSeller() {
  if (await needSignIn()) return
  const convId = await getOrCreateConversation(drop.value.merchant_stores.user_id)
  if (convId) router.push(`/store/chat/${convId}`)
}

function openForm() {
  ActivityLogService.log('store_drop_form_open', { drop_id: dropId })
  window.open(drop.value.form_url, '_blank', 'noopener')
}

function openGroup() {
  if (groupInfo.value?.url) window.open(groupInfo.value.url, '_blank', 'noopener')
}

async function requestGroup() {
  if (await needSignIn()) return
  busy.value = true
  try {
    await requestStoreGroupJoin(drop.value.store_id, dropId)
    groupInfo.value = await getStoreGroupInfo(drop.value.store_id)
    toast(t('marketplace.drop.groupRequested'))
  } catch (err) {
    toast(marketplaceErrorMessage(err), 'danger')
  } finally {
    busy.value = false
  }
}

async function report() {
  if (await needSignIn()) return
  await reportMarketplaceItem('drop', dropId)
}

async function load() {
  loading.value = true
  const { data } = await supabase.from('store_drops').select(DROP_SELECT).eq('id', dropId).maybeSingle()
  drop.value = data
  if (data) {
    const [list, cap, auth, group] = await Promise.all([
      getDropItems(dropId).catch(() => []),
      getDropCapacity(dropId).catch(() => null),
      supabase.auth.getSession(),
      data.order_modes?.includes('group') ? getStoreGroupInfo(data.store_id).catch(() => null) : Promise.resolve(null),
    ])
    items.value = list
    capacity.value = cap
    myId.value = auth.data.session?.user.id || null
    groupInfo.value = group
    ActivityLogService.log('store_drop_view', { drop_id: dropId })
  }
  loading.value = false
}

onMounted(() => {
  load()
  timer = setInterval(() => (now.value = Date.now()), 30000)
})
onUnmounted(() => { if (timer) clearInterval(timer) })
</script>

<style scoped>
.drop-wrapper { padding: 0 0 24px; display: flex; flex-direction: column; gap: 12px; }
.cover-strip { display: flex; overflow-x: auto; scroll-snap-type: x mandatory; }
.cover-strip::-webkit-scrollbar { display: none; }
.cover-img { width: 100%; flex-shrink: 0; aspect-ratio: 1 / 1; object-fit: cover; scroll-snap-align: start; }
.drop-card { margin: 0 16px; padding: 16px; border-radius: 16px; background: var(--card-bg, var(--ion-card-background, #fff)); box-shadow: var(--card-shadow); border: 1px solid var(--card-border, transparent); }
.drop-wrapper > .drop-card:first-child { margin-top: 16px; }
.drop-store { display: flex; align-items: center; gap: 8px; font-size: 0.85rem; font-weight: 700; color: var(--ion-text-color); cursor: pointer; }
.store-logo { width: 28px; height: 28px; border-radius: 50%; object-fit: cover; }
.store-logo-icon { font-size: 22px; color: var(--ion-color-carrot); }
.seller-type { font-size: 0.7rem; font-weight: 600; padding: 2px 8px; border-radius: 10px; background: rgba(var(--ion-color-carrot-rgb), 0.12); color: var(--ion-text-color); }
.drop-title { font-size: 1.3rem; font-weight: 800; margin: 10px 0 8px; color: var(--ion-text-color); }
.phase-pill { display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; border-radius: 14px; font-size: 0.8rem; font-weight: 700; }
.phase-pill.open { background: var(--ion-color-carrot); color: #000; }
.phase-pill.upcoming { background: rgba(var(--ion-color-carrot-rgb), 0.15); color: var(--ion-text-color); }
.phase-pill.closed, .phase-pill.cancelled, .phase-pill.draft { background: rgba(var(--ion-color-medium-rgb), 0.15); color: var(--ion-color-medium); }
.full-note { font-size: 0.85rem; line-height: 1.45; margin: 10px 0 0; color: var(--ion-text-color); }
.facts { display: flex; flex-direction: column; gap: 6px; margin-top: 12px; }
.fact { display: flex; gap: 8px; font-size: 0.84rem; color: var(--ion-text-color); align-items: flex-start; }
.fact ion-icon { font-size: 16px; flex-shrink: 0; margin-top: 2px; color: var(--ion-color-carrot); }
.drop-desc { white-space: pre-line; font-size: 0.9rem; line-height: 1.5; margin: 12px 0 0; color: var(--ion-text-color); }
.section-title { margin: 0 0 10px; font-size: 1rem; font-weight: 700; color: var(--ion-text-color); }
.menu-row { display: flex; align-items: center; gap: 10px; padding: 8px 0; border-top: 1px solid var(--card-border, rgba(0, 0, 0, 0.06)); }
.menu-row:first-of-type { border-top: 0; }
.menu-img { width: 56px; height: 56px; border-radius: 10px; object-fit: cover; flex-shrink: 0; }
.menu-info { flex: 1; display: flex; flex-direction: column; min-width: 0; }
.menu-name { font-weight: 600; font-size: 0.92rem; color: var(--ion-text-color); }
.menu-price { font-weight: 700; color: var(--ion-color-carrot); font-size: 0.9rem; }
.menu-left { font-size: 0.75rem; color: var(--ion-color-medium); }
.menu-left.out { color: var(--ion-color-danger); font-weight: 700; }
.quantity-stepper { display: flex; align-items: center; background: var(--ion-color-light, #f4f5f8); border-radius: 8px; padding: 2px; }
.ion-palette-dark .quantity-stepper { background: rgba(255, 255, 255, 0.06); }
.stepper-btn { --padding-start: 4px; --padding-end: 4px; height: 28px; min-width: 28px; margin: 0; }
.quantity-text { min-width: 24px; text-align: center; font-weight: 700; font-size: 0.9rem; color: var(--ion-text-color); }
.mode-btn { margin: 6px 0; --border-radius: 12px; font-weight: 600; }
.hint { font-size: 0.78rem; color: var(--ion-color-medium); margin: 2px 0 8px; }
.black-text { --color: #000; font-weight: 700; }
.order-btn { margin: 8px 16px; --border-radius: 14px; height: 50px; font-size: 1rem; }
.checkout-footer { --background: var(--ion-background-color); --border-width: 0; box-shadow: 0 -2px 12px rgba(0, 0, 0, 0.06); }
.report-row { padding: 4px 8px; background: transparent; box-shadow: none; border: 0; text-align: center; }
.empty-state { display: flex; flex-direction: column; align-items: center; padding: 60px 20px; color: var(--ion-color-medium); }
.empty-icon { font-size: 64px; margin-bottom: 16px; opacity: 0.5; }
.setup-hint { margin: 4px 16px 6px; font-size: 0.8rem; color: var(--ion-color-medium); text-align: center; }
</style>
