<template>
  <ion-page>
    <ion-header>
      <app-header :title="isNew ? $t('marketplace.sellerDrops.new') : $t('marketplace.sellerDrops.edit')" :showBack="true" icon="none" />
    </ion-header>

    <ion-content :fullscreen="true">
      <div v-if="loading" class="ion-text-center ion-padding"><ion-spinner name="dots" /></div>

      <div v-else class="edit-wrapper">
        <div v-if="!isNew" :class="['status-banner', phase]">
          {{ $t('marketplace.drop.phase.' + phase) }}
          <ion-button v-if="!isNew && form.status === 'published'" size="small" fill="clear" @click="router.push('/store/drop/' + dropId)">
            {{ $t('marketplace.sellerDrops.viewAsBuyer') }}
          </ion-button>
        </div>

        <SellerPlanUsage :usage="plan" />

        <div v-if="stores.length > 1" class="card">
          <label class="lbl">{{ $t('marketplace.sellerDrops.store') }}</label>
          <ion-select v-model="form.store_id" interface="popover" :disabled="!isNew" @ionChange="loadProducts">
            <ion-select-option v-for="s in stores" :key="s.id" :value="s.id">{{ s.name }}</ion-select-option>
          </ion-select>
        </div>

        <div class="card">
          <label class="lbl">{{ $t('marketplace.sellerDrops.titleEn') }} *</label>
          <ion-input v-model="form.title" :maxlength="120" :placeholder="$t('marketplace.sellerDrops.titleHint')" />
          <label class="lbl">{{ $t('marketplace.sellerDrops.titleZh') }}</label>
          <ion-input v-model="form.title_zh" :maxlength="120" />
          <label class="lbl">{{ $t('marketplace.sellerDrops.description') }}</label>
          <ion-textarea v-model="form.description" :rows="4" :maxlength="2000" :placeholder="$t('marketplace.sellerDrops.descriptionHint')" />
          <label class="lbl">{{ $t('marketplace.sellerDrops.descriptionZh') }}</label>
          <ion-textarea v-model="form.description_zh" :rows="3" :maxlength="2000" />
        </div>

        <div class="card">
          <label class="lbl">{{ $t('marketplace.sellerDrops.photos') }} ({{ form.cover_images.length }}/5)</label>
          <div class="photos">
            <div v-for="(src, i) in form.cover_images" :key="src" class="photo">
              <img :src="src" alt="" />
              <button type="button" class="photo-x" :aria-label="$t('marketplace.checkout.remove')" @click="form.cover_images.splice(i, 1)">×</button>
            </div>
            <label v-if="form.cover_images.length < 5" class="photo add">
              <input type="file" accept="image/*" @change="onPhoto" />
              <ion-spinner v-if="uploading" name="dots" />
              <ion-icon v-else :icon="addOutline" />
            </label>
          </div>
        </div>

        <div class="card">
          <label class="lbl">{{ $t('marketplace.sellerDrops.opens') }} *</label>
          <input v-model="form.opens_at" type="datetime-local" class="dt" />
          <label class="lbl">{{ $t('marketplace.sellerDrops.closes') }} *</label>
          <input v-model="form.closes_at" type="datetime-local" class="dt" />
          <label class="lbl">{{ $t('marketplace.sellerDrops.fulfilStart') }}</label>
          <input v-model="form.fulfil_starts_at" type="datetime-local" class="dt" />
          <label class="lbl">{{ $t('marketplace.sellerDrops.fulfilEnd') }}</label>
          <input v-model="form.fulfil_ends_at" type="datetime-local" class="dt" />
          <label class="lbl">{{ $t('marketplace.sellerDrops.fulfilNote') }}</label>
          <ion-input v-model="form.fulfil_note" :maxlength="300" :placeholder="$t('marketplace.sellerDrops.fulfilNoteHint')" />
          <label class="lbl">{{ $t('marketplace.sellerDrops.area') }}</label>
          <ion-input v-model="form.area_note" :maxlength="120" :placeholder="$t('marketplace.sellerDrops.areaHint')" />
        </div>

        <div class="card">
          <label class="lbl">{{ $t('marketplace.sellerDrops.howToOrder') }}</label>
          <p class="hint">{{ $t('marketplace.sellerDrops.inAppAlways') }}</p>
          <div v-for="m in EXTRA_ORDER_MODES" :key="m" class="mode-row">
            <ion-checkbox :checked="form.order_modes.includes(m)" @ionChange="toggleMode(m, $event.detail.checked)" label-placement="end" justify="start">
              <span class="mode-name">{{ $t('marketplace.sellerDrops.mode.' + m) }}</span>
              <span class="mode-desc">{{ $t('marketplace.sellerDrops.mode.' + m + '_desc') }}</span>
            </ion-checkbox>
          </div>
          <template v-if="form.order_modes.includes('form')">
            <label class="lbl">{{ $t('marketplace.sellerDrops.formUrl') }} *</label>
            <ion-input v-model="form.form_url" type="url" :maxlength="500" placeholder="https://forms.gle/..." />
          </template>
          <p v-if="form.order_modes.includes('group')" class="hint">{{ $t('marketplace.sellerDrops.groupNote') }}</p>
          <!-- What the buyer's order says in the chat. Empty = the store's own message. -->
          <template v-if="hasMenu">
            <label class="lbl">{{ $t('marketplace.settings.orderTemplate') }}</label>
            <ion-textarea v-model="form.order_template" :rows="3" :maxlength="500" :auto-grow="true" :placeholder="DEFAULT_ORDER_TEMPLATE" />
            <p class="hint">{{ $t('marketplace.settings.orderTemplateHelp') }}</p>
          </template>
        </div>

        <div class="card">
          <label class="lbl">{{ $t('marketplace.sellerDrops.items') }}</label>
          <p class="hint">{{ $t('marketplace.sellerDrops.itemsHint') }}</p>
          <p v-if="products.length === 0" class="hint">{{ $t('marketplace.sellerDrops.noProducts') }}</p>
          <div v-for="p in products" :key="p.id" class="item-row">
            <ion-checkbox :checked="!!picked[p.id]" @ionChange="togglePick(p.id, $event.detail.checked)" :aria-label="p.name" />
            <img v-if="p.images?.[0]" :src="p.images[0]" alt="" class="item-img" />
            <div class="item-info">
              <span>{{ p.name }}</span>
              <span class="hint">{{ $t('store.twd') }}{{ Number(p.price).toLocaleString() }}</span>
            </div>
            <input v-if="picked[p.id]" v-model.number="picked[p.id]!.quota" type="number" min="1" max="100000" class="quota" :placeholder="$t('marketplace.sellerDrops.noLimit')" :aria-label="$t('marketplace.sellerDrops.quota')" />
          </div>
        </div>

        <div class="actions">
          <ion-button v-if="form.status !== 'published'" expand="block" color="carrot" class="black-text" :disabled="saving" @click="save('published')">
            {{ $t('marketplace.sellerDrops.publish') }}
          </ion-button>
          <ion-button v-else expand="block" color="carrot" class="black-text" :disabled="saving" @click="save('published')">
            {{ $t('marketplace.sellerDrops.saveChanges') }}
          </ion-button>
          <ion-button v-if="form.status === 'draft' || isNew" expand="block" fill="outline" color="carrot" :disabled="saving" @click="save('draft')">
            {{ $t('marketplace.sellerDrops.saveDraft') }}
          </ion-button>
          <ion-button v-if="!isNew && form.status === 'published'" expand="block" fill="outline" color="carrot" :disabled="posting" @click="postToReels({ dropId })">
            <ion-icon :icon="imagesOutline" slot="start" />
            {{ $t('marketplace.sellerPosts.newForDrop') }}
          </ion-button>
          <ion-button v-if="!isNew && form.status === 'published'" expand="block" fill="clear" color="danger" :disabled="saving" @click="cancelDrop">
            {{ $t('marketplace.sellerDrops.cancelDrop') }}
          </ion-button>
        </div>
      </div>
    </ion-content>
  </ion-page>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  IonPage, IonHeader, IonContent, IonButton, IonIcon, IonSpinner, IonInput, IonTextarea, IonCheckbox, IonSelect, IonSelectOption,
  toastController, alertController
} from '@ionic/vue'
import { addOutline, imagesOutline } from 'ionicons/icons'
import { useI18n } from 'vue-i18n'
import AppHeader from '@/components/AppHeader.vue'
import SellerPlanUsage from '@/components/store/SellerPlanUsage.vue'
import { supabase } from '@/plugins/supabaseClient'
import { DROP_ORDER_MODES, DEFAULT_ORDER_TEMPLATE, dropPhase, getManagedStores, getStorePlanUsage, marketplaceErrorMessage, storeTakesOrders, uploadStoreImage, type StorePlanUsage } from '@/services/MarketplaceService'
import { usePostToReels } from '@/composables/usePostToReels'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()

const dropId = route.params.id as string | undefined
const isNew = !dropId || dropId === 'new'
const loading = ref(true)
const saving = ref(false)
const uploading = ref(false)
const stores = ref<any[]>([])
const products = ref<any[]>([])
const plan = ref<StorePlanUsage | null>(null)
const picked = reactive<Record<string, { quota: number | null } | undefined>>({})

const form = reactive({
  store_id: '',
  title: '', title_zh: '', description: '', description_zh: '',
  cover_images: [] as string[],
  opens_at: '', closes_at: '', fulfil_starts_at: '', fulfil_ends_at: '',
  fulfil_note: '', area_note: '',
  order_modes: ['in_app'] as string[],
  form_url: '',
  order_template: '',
  status: 'draft',
})

// Limits are per store, so they follow the chosen one.
watch(() => form.store_id, async id => {
  const usage = id ? await getStorePlanUsage(id).catch(() => null) : null
  if (form.store_id === id) plan.value = usage
})

// A pre-order with a menu always takes in-app orders; the form and the group are extras.
const EXTRA_ORDER_MODES = DROP_ORDER_MODES.filter(m => m !== 'in_app')
const hasMenu = computed(() => Object.values(picked).some(Boolean))
const orderModes = computed(() => DROP_ORDER_MODES.filter(m => (m === 'in_app' ? hasMenu.value : form.order_modes.includes(m))))
const { posting, postToReels } = usePostToReels()
const phase = computed(() => (form.opens_at && form.closes_at ? dropPhase({ status: form.status, opens_at: fromLocal(form.opens_at)!, closes_at: fromLocal(form.closes_at)! }) : 'draft'))

/** ISO string -> value for <input type="datetime-local"> in the phone's time zone. */
function toLocal(iso: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}
function fromLocal(v: string): string | null {
  return v ? new Date(v).toISOString() : null
}

async function toast(message: string, color = 'success') {
  const el = await toastController.create({ message, duration: 2500, color, position: 'bottom' })
  el.present()
}

function toggleMode(m: string, on: boolean) {
  const set = new Set(form.order_modes)
  if (on) set.add(m)
  else set.delete(m)
  form.order_modes = DROP_ORDER_MODES.filter(x => set.has(x))
}

function togglePick(id: string, on: boolean) {
  picked[id] = on ? (picked[id] || { quota: null }) : undefined
}

async function onPhoto(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0]
  if (!file) return
  uploading.value = true
  try {
    const { data: { session } } = await supabase.auth.getSession()
    form.cover_images.push(await uploadStoreImage(session!.user.id, 'drops', file))
  } catch (err: any) {
    toast(err?.message === 'image_too_big' ? t('marketplace.orders.screenshotTooBig') : marketplaceErrorMessage(err), 'danger')
  } finally {
    uploading.value = false
    ;(e.target as HTMLInputElement).value = ''
  }
}

async function loadProducts() {
  if (!form.store_id) return
  const { data } = await supabase.from('store_products').select('id, name, name_zh, price, images').eq('store_id', form.store_id).eq('is_active', true).order('name')
  products.value = data || []
}

function validate(status: string): string | null {
  if (!form.store_id) return t('marketplace.sellerDrops.noStore')
  if (!form.title.trim()) return t('marketplace.sellerDrops.needTitle')
  if (!form.opens_at || !form.closes_at) return t('marketplace.sellerDrops.needDates')
  if (new Date(form.closes_at) <= new Date(form.opens_at)) return t('marketplace.sellerDrops.badDates')
  if (form.fulfil_starts_at && form.fulfil_ends_at && new Date(form.fulfil_ends_at) < new Date(form.fulfil_starts_at)) return t('marketplace.sellerDrops.badDates')
  if (orderModes.value.length === 0) return t('marketplace.sellerDrops.needItems')
  if (form.order_modes.includes('form') && !/^https:\/\/\S+$/.test(form.form_url.trim())) return t('marketplace.group.badUrl')
  if (status === 'published' && hasMenu.value && !storeTakesOrders(stores.value.find(s => s.id === form.store_id))) return t('marketplace.sellerDrops.needSetup')
  return null
}

async function save(status: 'draft' | 'published') {
  const problem = validate(status)
  if (problem) return toast(problem, 'warning')
  saving.value = true
  const row = {
    store_id: form.store_id,
    title: form.title.trim(), title_zh: form.title_zh.trim() || null,
    description: form.description.trim() || null, description_zh: form.description_zh.trim() || null,
    cover_images: form.cover_images,
    opens_at: fromLocal(form.opens_at), closes_at: fromLocal(form.closes_at),
    fulfil_starts_at: fromLocal(form.fulfil_starts_at), fulfil_ends_at: fromLocal(form.fulfil_ends_at),
    fulfil_note: form.fulfil_note.trim() || null, area_note: form.area_note.trim() || null,
    order_modes: orderModes.value,
    form_url: form.order_modes.includes('form') ? form.form_url.trim() : null,
    order_template: form.order_template.trim().slice(0, 500) || null,
    status,
  }
  try {
    let id = isNew ? null : dropId!
    if (id) {
      const { error } = await supabase.from('store_drops').update(row).eq('id', id)
      if (error) throw error
    } else {
      const { data, error } = await supabase.from('store_drops').insert(row).select('id').single()
      if (error) throw error
      id = data.id
    }
    // Replace the menu with what is ticked now.
    const items = Object.entries(picked).filter(([, v]) => v).map(([product_id, v], sort) => ({
      drop_id: id, product_id, sort,
      quota: v!.quota && v!.quota > 0 ? Math.min(100000, Math.round(v!.quota)) : null,
    }))
    const { error: delErr } = await supabase.from('store_drop_items').delete().eq('drop_id', id)
    if (delErr) throw delErr
    if (items.length) {
      const { error: insErr } = await supabase.from('store_drop_items').insert(items)
      if (insErr) throw insErr
    }
    form.status = status
    toast(status === 'published' ? t('marketplace.sellerDrops.published') : t('marketplace.sellerDrops.savedDraft'))
    if (isNew) router.replace('/merchant/store/drops/' + id)
  } catch (err) {
    toast(marketplaceErrorMessage(err), 'danger')
  } finally {
    saving.value = false
  }
}

async function cancelDrop() {
  const alert = await alertController.create({
    header: t('marketplace.sellerDrops.cancelTitle'),
    message: t('marketplace.sellerDrops.cancelBody'),
    buttons: [{ text: t('marketplace.orders.keep'), role: 'cancel' }, { text: t('marketplace.sellerDrops.cancelDrop'), role: 'destructive' }],
  })
  await alert.present()
  if ((await alert.onDidDismiss()).role !== 'destructive') return
  saving.value = true
  const { error } = await supabase.from('store_drops').update({ status: 'cancelled' }).eq('id', dropId!)
  saving.value = false
  if (error) return toast(marketplaceErrorMessage(error), 'danger')
  form.status = 'cancelled'
  toast(t('marketplace.sellerDrops.cancelled'))
}

onMounted(async () => {
  stores.value = await getManagedStores()
  if (isNew) {
    form.store_id = stores.value[0]?.id || ''
    const start = new Date()
    start.setMinutes(0, 0, 0)
    start.setHours(start.getHours() + 1)
    const end = new Date(start.getTime() + 3 * 24 * 3600 * 1000)
    form.opens_at = toLocal(start.toISOString())
    form.closes_at = toLocal(end.toISOString())
  } else {
    const [{ data: d }, { data: items }] = await Promise.all([
      supabase.from('store_drops').select('*').eq('id', dropId!).maybeSingle(),
      supabase.from('store_drop_items').select('product_id, quota, sort').eq('drop_id', dropId!),
    ])
    if (d) {
      Object.assign(form, {
        store_id: d.store_id, title: d.title || '', title_zh: d.title_zh || '', description: d.description || '', description_zh: d.description_zh || '',
        cover_images: d.cover_images || [], opens_at: toLocal(d.opens_at), closes_at: toLocal(d.closes_at),
        fulfil_starts_at: toLocal(d.fulfil_starts_at), fulfil_ends_at: toLocal(d.fulfil_ends_at),
        fulfil_note: d.fulfil_note || '', area_note: d.area_note || '', 
        // Ordering by message is gone: those pre-orders take in-app orders instead.
        order_modes: DROP_ORDER_MODES.filter(m => (d.order_modes || ['in_app']).some((x: string) => (x === 'message' ? 'in_app' : x) === m)),
        form_url: d.form_url || '', order_template: d.order_template || '', status: d.status,
      })
      for (const i of items || []) picked[i.product_id] = { quota: i.quota }
    }
  }
  await loadProducts()
  loading.value = false
})
</script>

<style scoped>
.edit-wrapper { padding: 16px; display: flex; flex-direction: column; gap: 12px; }
.card { padding: 14px 16px; border-radius: 16px; background: var(--card-bg, var(--ion-card-background, #fff)); box-shadow: var(--card-shadow); border: 1px solid var(--card-border, transparent); display: flex; flex-direction: column; }
.lbl { font-size: 0.72rem; font-weight: 700; color: var(--ion-color-carrot); text-transform: uppercase; margin-top: 10px; }
.lbl:first-child { margin-top: 0; }
.hint { font-size: 0.78rem; color: var(--ion-color-medium); margin: 4px 0; }
.dt { margin-top: 4px; padding: 8px 10px; border-radius: 10px; border: 1px solid var(--card-border, rgba(0, 0, 0, 0.12)); background: transparent; color: var(--ion-text-color); font: inherit; font-size: 0.95rem; }
.photos { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 8px; }
.photo { position: relative; width: 76px; height: 76px; border-radius: 12px; overflow: hidden; }
.photo img { width: 100%; height: 100%; object-fit: cover; }
.photo-x { position: absolute; top: 2px; right: 2px; width: 22px; height: 22px; border-radius: 50%; border: 0; background: rgba(0, 0, 0, 0.6); color: #fff; font-size: 16px; line-height: 20px; }
.photo.add { display: flex; align-items: center; justify-content: center; border: 1px dashed var(--ion-color-medium); color: var(--ion-color-carrot); font-size: 26px; cursor: pointer; }
.photo.add input { display: none; }
.mode-row { padding: 6px 0; }
.mode-name { display: block; font-weight: 600; font-size: 0.9rem; }
.mode-desc { display: block; font-size: 0.75rem; color: var(--ion-color-medium); white-space: normal; }
.item-row { display: flex; align-items: center; gap: 10px; padding: 8px 0; border-top: 1px solid var(--card-border, rgba(0, 0, 0, 0.06)); }
.item-img { width: 40px; height: 40px; border-radius: 8px; object-fit: cover; }
.item-info { flex: 1; display: flex; flex-direction: column; font-size: 0.88rem; min-width: 0; }
.quota { width: 86px; padding: 6px 8px; border-radius: 8px; border: 1px solid var(--card-border, rgba(0, 0, 0, 0.12)); background: transparent; color: var(--ion-text-color); font: inherit; font-size: 0.85rem; }
.actions { display: flex; flex-direction: column; gap: 4px; padding-bottom: 24px; }
.black-text { --color: #000; font-weight: 700; }
.status-banner { display: flex; align-items: center; justify-content: space-between; padding: 6px 12px; border-radius: 12px; font-weight: 700; font-size: 0.85rem; background: rgba(var(--ion-color-medium-rgb), 0.15); color: var(--ion-text-color); }
.status-banner.open { background: var(--ion-color-carrot); color: #000; }
.status-banner.open ion-button { --color: #000; }
</style>
