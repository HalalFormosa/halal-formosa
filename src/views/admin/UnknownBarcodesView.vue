<template>
  <ion-page>
    <ion-header>
      <app-header :title="$t('adminPages.barcodes.title')" :icon="barcodeOutline" :showBack="true" />
    </ion-header>

    <ion-content class="ap-content ion-padding">
      <ion-refresher slot="fixed" @ionRefresh="handleRefresh">
        <ion-refresher-content></ion-refresher-content>
      </ion-refresher>

      <div class="ap-filters">
        <ion-select class="ap-select" interface="popover" :value="days" :aria-label="$t('adminPages.common.period')"
                    @ionChange="days = $event.detail.value; load()">
          <ion-select-option v-for="d in [7, 30, 90, 365]" :key="d" :value="d">{{ $t('adminPages.common.lastDays', { n: d }) }}</ion-select-option>
        </ion-select>
      </div>

      <div v-if="loading && !data" class="ap-state"><ion-spinner name="crescent" /></div>
      <div v-else-if="failed" class="ap-state">
        <p>{{ $t('adminPages.common.loadFailed') }}</p>
        <ion-button size="small" fill="outline" @click="load">{{ $t('adminPages.common.retry') }}</ion-button>
      </div>

      <template v-else-if="data">
        <AdminStatTiles :tiles="tiles" />
        <ion-button v-if="toLookUp.length || lookingUp" expand="block" class="get-names" data-testid="get-names"
                    :disabled="lookingUp" @click="getNames">
          <ion-icon slot="start" :icon="scanOutline" />
          {{ lookingUp ? $t('adminPages.barcodes.checking', { n: checked, total }) : $t('adminPages.barcodes.getNames', { n: toLookUp.length }) }}
        </ion-button>
        <div class="ap-note" data-testid="barcodes-note">{{ $t('adminPages.barcodes.note', { added: data.summary.already_added }) }} {{ $t('adminPages.barcodes.sources') }}</div>

        <p v-if="!data.rows.length" class="ap-state" data-testid="barcodes-empty">{{ $t('adminPages.barcodes.empty') }}</p>
        <div v-for="r in data.rows" :key="r.barcode" class="ap-card" data-testid="barcode-row">
          <div class="head">
            <button v-if="pictures[r.barcode]" type="button" class="thumb" data-testid="barcode-thumb"
                    :aria-label="$t('adminPages.barcodes.openPicture', { v: r.name || r.barcode })" @click="openImageViewer(pictures[r.barcode])">
              <img :src="pictures[r.barcode]" :alt="r.name || r.barcode" loading="lazy">
            </button>
            <span v-else class="thumb empty" aria-hidden="true"><ion-icon :icon="imageOutline" /></span>
            <div class="info">
              <div class="ap-row">
                <span class="ap-mono code">{{ r.barcode }}</span>
                <span class="ap-pill" :class="r.scans >= 3 ? 'warn' : 'neutral'">{{ $t('adminPages.barcodes.scans', { n: r.scans }) }}</span>
              </div>
              <template v-if="namesReady">
                <p class="name" :class="{ 'ap-muted': !r.name }">{{ r.name || $t('adminPages.barcodes.noName') }}</p>
                <p v-if="r.brand || r.quantity" class="ap-small">{{ [r.brand, r.quantity].filter(Boolean).join(' · ') }}</p>
                <p class="ap-small ap-muted">{{ sourceLabel(r) }}</p>
              </template>
            </div>
          </div>
          <p class="ap-small ap-muted">
            {{ $t('adminPages.barcodes.people', { n: r.users }) }} · {{ $t('adminPages.barcodes.first', { d: fmtDay(r.first_seen, locale) }) }} · {{ $t('adminPages.barcodes.last', { d: fmtDateTime(r.last_seen, locale) }) }}
          </p>
          <div class="ap-wrap">
            <ion-button size="small" fill="outline" @click="copy(r.barcode)">
              <ion-icon slot="start" :icon="copyOutline" />{{ $t('adminPages.common.copy') }}
            </ion-button>
            <ion-button size="small" fill="clear" @click="lookup(r.barcode)">
              <ion-icon slot="start" :icon="openOutline" />{{ $t('adminPages.barcodes.lookup') }}
            </ion-button>
            <ion-button v-if="namesReady" size="small" fill="clear" data-testid="edit-name" @click="editName(r)">
              <ion-icon slot="start" :icon="createOutline" />{{ $t('adminPages.barcodes.editName') }}
            </ion-button>
          </div>
        </div>
      </template>
    </ion-content>
  </ion-page>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  IonPage, IonHeader, IonContent, IonRefresher, IonRefresherContent, IonSelect, IonSelectOption, IonSpinner,
  IonButton, IonIcon, alertController, toastController, onIonViewWillEnter,
} from '@ionic/vue'
import { barcodeOutline, copyOutline, createOutline, imageOutline, openOutline, scanOutline } from 'ionicons/icons'
import AppHeader from '@/components/AppHeader.vue'
import AdminStatTiles, { type StatTile } from '@/components/admin/AdminStatTiles.vue'
import '@/views/admin/adminPage.css'
import { AdminService, type UnknownBarcodeRow, type UnknownBarcodes } from '@/services/AdminService'
import { BarcodeThumbnailService } from '@/services/BarcodeThumbnailService'
import { fmtDateTime, fmtDay } from '@/utils/adminFormat'
import { LOOKUP_BATCH, lookUpBarcodes, lookUpPictures } from '@/utils/openFoodFacts'
import { openImageViewer } from '@/utils/openImageViewer'

const { t, locale } = useI18n()

const days = ref(30)
const data = ref<UnknownBarcodes | null>(null)
const loading = ref(false)
const failed = ref(false)

async function load() {
  loading.value = true
  failed.value = false
  try {
    data.value = await AdminService.unknownBarcodes(days.value, 100)
    void loadPictures(data.value.rows)
  } catch (err) {
    console.warn('[UnknownBarcodesView] load failed:', err)
    failed.value = true
  } finally {
    loading.value = false
  }
}
// Barcode -> picture link. Kept while the page lives, so a reload does not ask again.
const pictures = ref<Record<string, string>>({})
const asked = new Set<string>()

/** Our saved thumbnails first, Open Food Facts for the rest. A picture is extra: failures stay quiet. */
async function loadPictures(rows: UnknownBarcodeRow[]) {
  const wanted = rows.map((r) => r.barcode).filter((b) => !pictures.value[b])
  if (!wanted.length) return
  const stored = await BarcodeThumbnailService.stored(wanted).catch(() => ({} as Record<string, string>))
  pictures.value = { ...pictures.value, ...stored }
  // Only barcodes Open Food Facts is known to list: asking about the rest would waste its small request limit.
  const missing = rows
    .filter((r) => (r.name || r.brand || r.quantity) && !pictures.value[r.barcode] && !asked.has(r.barcode))
    .map((r) => r.barcode)
  missing.forEach((b) => asked.add(b))
  for (let i = 0; i < missing.length; i += LOOKUP_BATCH) {
    const batch = missing.slice(i, i + LOOKUP_BATCH)
    try {
      const found = await lookUpPictures(batch)
      pictures.value = { ...pictures.value, ...found }
      void keepThumbnails(found)
    } catch {
      batch.forEach((b) => asked.delete(b))
    }
  }
}

/** One at a time, in the background. A failure only means Open Food Facts is asked again next time. */
async function keepThumbnails(found: Record<string, string>) {
  for (const [barcode, url] of Object.entries(found)) {
    await BarcodeThumbnailService.save(barcode, url).catch(() => undefined)
  }
}

// The database returns these fields only once the names migration is applied.
const namesReady = computed(() => !!data.value?.rows.some((r) => r.name_checked_at !== undefined))

const RECHECK_AFTER_MS = 30 * 24 * 60 * 60 * 1000
/** Never looked up, or not found the last time and that was over 30 days ago. */
const toLookUp = computed(() => !namesReady.value ? [] : (data.value?.rows ?? [])
  .filter((r) => !r.name && (!r.name_checked_at || Date.now() - Date.parse(r.name_checked_at) > RECHECK_AFTER_MS))
  .map((r) => r.barcode))

const lookingUp = ref(false)
const checked = ref(0)
const total = ref(0)

async function toast(message: string, color: 'success' | 'danger') {
  const el = await toastController.create({ message, color, duration: 2200 })
  await el.present()
}

async function getNames() {
  const barcodes = toLookUp.value
  lookingUp.value = true
  checked.value = 0
  total.value = barcodes.length
  let found = 0
  try {
    for (let i = 0; i < barcodes.length; i += LOOKUP_BATCH) {
      const results = await lookUpBarcodes(barcodes.slice(i, i + LOOKUP_BATCH))
      await AdminService.saveBarcodeLookups(results)
      found += results.filter((r) => r.name).length
      checked.value += results.length
    }
    await toast(t('adminPages.barcodes.found', { n: found, total: barcodes.length }), 'success')
  } catch (err) {
    console.warn('[UnknownBarcodesView] name lookup failed:', err)
    await toast(t('adminPages.barcodes.lookupFailed'), 'danger')
  } finally {
    // Batches saved before a failure stay saved.
    await load()
    lookingUp.value = false
  }
}

function sourceLabel(r: UnknownBarcodeRow): string {
  if (r.name) return t(r.name_source === 'admin' ? 'adminPages.barcodes.sourceAdmin' : 'adminPages.barcodes.sourceOff')
  if (!r.name_checked_at) return t('adminPages.barcodes.notChecked')
  return t(r.brand || r.quantity ? 'adminPages.barcodes.noNameListed' : 'adminPages.barcodes.notFound')
}

async function saveName(barcode: string, values: { name?: string; brand?: string; quantity?: string }) {
  const text = (value: string | undefined) => value?.trim() || null
  try {
    const name = text(values.name)
    await AdminService.setBarcodeName({ barcode, name, brand: text(values.brand), quantity: text(values.quantity) })
    await toast(t(name ? 'adminPages.barcodes.nameSaved' : 'adminPages.barcodes.nameRemoved'), 'success')
    await load()
  } catch (err) {
    console.warn('[UnknownBarcodesView] saving the name failed:', err)
    await toast(t('adminPages.barcodes.saveFailed'), 'danger')
  }
}

async function editName(r: UnknownBarcodeRow) {
  const alert = await alertController.create({
    header: r.barcode,
    message: t('adminPages.barcodes.editHint'),
    inputs: [
      { name: 'name', value: r.name ?? '', placeholder: t('adminPages.barcodes.fieldName'), attributes: { maxlength: 200 } },
      { name: 'brand', value: r.brand ?? '', placeholder: t('adminPages.barcodes.fieldBrand'), attributes: { maxlength: 120 } },
      { name: 'quantity', value: r.quantity ?? '', placeholder: t('adminPages.barcodes.fieldSize'), attributes: { maxlength: 60 } },
    ],
    buttons: [
      { text: t('common.cancel'), role: 'cancel' },
      { text: t('common.save'), handler: (values) => { void saveName(r.barcode, values) } },
    ],
  })
  await alert.present()
}

async function handleRefresh(ev: CustomEvent) { await load(); (ev.target as HTMLIonRefresherElement).complete() }
onIonViewWillEnter(load)

async function copy(barcode: string) {
  let ok = true
  try { await navigator.clipboard.writeText(barcode) } catch { ok = false }
  const el = await toastController.create({
    message: ok ? t('adminPages.common.copied', { v: barcode }) : t('adminPages.common.copyFailed'), duration: 1800, color: ok ? 'success' : 'danger',
  })
  await el.present()
}

// Open Food Facts is a public product database: a quick way to see what an unknown barcode is.
const lookup = (barcode: string) =>
  window.open(`https://world.openfoodfacts.org/product/${encodeURIComponent(barcode)}`, '_blank', 'noopener')

const tiles = computed<StatTile[]>(() => {
  const s = data.value?.summary
  if (!s) return []
  return [
    { label: t('adminPages.barcodes.tileMissing'), value: s.still_missing, tone: s.still_missing > 0 ? 'warn' : 'good' },
    { label: t('adminPages.barcodes.tileScans'), value: s.scans },
    { label: t('adminPages.barcodes.tileRepeated'), value: s.repeated_3plus },
    { label: t('adminPages.barcodes.tileAdded'), value: s.already_added, tone: 'good' },
  ]
})
</script>

<style scoped>
.code { font-size: 1rem; font-weight: 700; }
.get-names { margin: 0 0 12px; }
.head { display: flex; gap: 12px; align-items: flex-start; }
.info { flex: 1; min-width: 0; }
.name { font-weight: 600; overflow-wrap: anywhere; }
.thumb { flex: 0 0 64px; width: 64px; height: 64px; padding: 0; border: none; border-radius: 10px; overflow: hidden; background: rgba(127, 127, 127, 0.12); display: inline-flex; align-items: center; justify-content: center; cursor: pointer; }
.thumb img { width: 100%; height: 100%; object-fit: cover; }
.thumb.empty { cursor: default; color: var(--ion-color-medium); font-size: 1.4rem; }
</style>
