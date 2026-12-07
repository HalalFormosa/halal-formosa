<template>
  <div class="loved">
    <p v-if="items.length" class="intro">{{ t('discover.loved.intro') }}</p>

    <div v-if="loading && !items.length" class="center"><ion-spinner /></div>

    <div v-else-if="!items.length" class="empty">
      <p>{{ t('discover.loved.empty') }}</p>
      <ion-button color="carrot" @click="router.push('/search')">{{ t('discover.mode.discover') }}</ion-button>
    </div>

    <template v-else>
      <div class="grid">
        <article v-for="p in items" :key="p.id" class="tile">
          <button type="button" class="photo" :aria-label="p.name" @click="router.push(`/item/${p.barcode}`)">
            <img :src="getOptimizedImageUrl(p.photoFrontUrl, 500, 500, 'cover')" :alt="p.name" loading="lazy" decoding="async" @error="onProductImageError" />
            <span class="pill" :class="p.status.toLowerCase()">{{ t('search.status.' + p.status) }}</span>
          </button>
          <button type="button" class="unlove" :aria-label="t('discover.love.remove')" :disabled="busy.has(p.id)" @click="unlove(p)">
            <ion-icon :icon="heart" aria-hidden="true" />
          </button>
          <div class="name">{{ p.name }}</div>
        </article>
      </div>
      <ion-infinite-scroll :disabled="done" threshold="200px" @ionInfinite="onInfinite">
        <ion-infinite-scroll-content />
      </ion-infinite-scroll>
    </template>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { IonButton, IonIcon, IonSpinner, IonInfiniteScroll, IonInfiniteScrollContent, toastController } from '@ionic/vue'
import { heart } from 'ionicons/icons'
import { useI18n } from 'vue-i18n'
import { LOVED_PAGE_SIZE, fetchLovedProducts, setProductLove } from '@/services/DiscoverService'
import { useLoves } from '@/composables/useLoves'
import { getOptimizedImageUrl, onProductImageError } from '@/utils/imageHelpers'
import type { LovedProduct } from '@/types/Discover'

const emit = defineEmits<{ (e: 'loaded', count: number): void; (e: 'count', count: number): void }>()
const { t } = useI18n()
const router = useRouter()
const loves = useLoves()

const items = ref<LovedProduct[]>([])
const loading = ref(true)
const done = ref(false)
const busy = reactive(new Set<string>())
let page = 0

async function loadFirst() {
  loading.value = true
  try {
    items.value = await fetchLovedProducts(0)
    done.value = items.value.length < LOVED_PAGE_SIZE
  } catch {
    items.value = []
  } finally {
    loading.value = false
    emit('loaded', items.value.length)
  }
}

async function onInfinite(ev: CustomEvent) {
  const target = ev.target as HTMLIonInfiniteScrollElement
  try {
    const rows = await fetchLovedProducts(page + 1)
    page += 1
    const known = new Set(items.value.map((i) => i.id))
    items.value = [...items.value, ...rows.filter((r) => !known.has(r.id))]
    if (rows.length < LOVED_PAGE_SIZE) done.value = true
  } catch { /* try again on the next scroll */ } finally { target.complete() }
}

/** The card goes away only once the server has confirmed the unlove. */
async function unlove(p: LovedProduct) {
  if (busy.has(p.id)) return
  busy.add(p.id)
  try {
    const count = await setProductLove(p.id, false, 'details')
    loves.seed([{ id: p.id, viewerLoved: false, loveCount: count }])
    items.value = items.value.filter((i) => i.id !== p.id)
  } catch {
    try {
      const toast = await toastController.create({ message: t('discover.love.error'), duration: 2000, position: 'bottom', color: 'dark' })
      await toast.present()
    } catch { /* courtesy only */ }
  } finally {
    busy.delete(p.id)
  }
}

watch(() => items.value.length, (n) => emit('count', n))
onMounted(loadFirst)
</script>

<style scoped>
.intro { margin: 0 0 12px; font-size: 13px; color: var(--ion-color-medium); }
.center, .empty { text-align: center; padding: 48px 16px; color: var(--ion-color-medium); }
.grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.tile { position: relative; background: var(--ion-card-background, #fff); border: 1px solid rgba(0, 0, 0, 0.07); border-radius: 16px; overflow: hidden; }
.photo { position: relative; display: block; width: 100%; height: 120px; padding: 0; border: 0; background: var(--ion-background-color); cursor: pointer; }
.photo img { width: 100%; height: 100%; object-fit: cover; }
.pill { position: absolute; left: 8px; bottom: 8px; font-size: 11px; font-weight: 700; padding: 3px 8px; border-radius: 999px; color: #fff; }
.pill.halal { background: var(--ion-color-success); }
.pill.muslim-friendly { background: var(--ion-color-primary); }
.pill.syubhah { background: var(--ion-color-warning); color: #000; }
.pill.haram { background: var(--ion-color-danger); }
.unlove { position: absolute; right: 8px; top: 8px; width: 30px; height: 30px; font-size: 16px !important; border: 0; border-radius: 50%; background: #fff; color: var(--ion-color-carrot); display: flex; align-items: center; justify-content: center; font-size: 18px; cursor: pointer; }
.unlove:disabled { opacity: 0.5; }
.name { padding: 8px 10px 10px; font-size: 13px; font-weight: 600; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
</style>
