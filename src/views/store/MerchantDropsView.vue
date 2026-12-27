<template>
  <ion-page>
    <ion-header>
      <app-header :title="$t('marketplace.sellerDrops.title')" :showBack="true" icon="none" />
    </ion-header>

    <ion-content :fullscreen="true">
      <ion-refresher slot="fixed" @ionRefresh="doRefresh($event)">
        <ion-refresher-content />
      </ion-refresher>

      <div class="list-wrapper">
        <p class="intro">{{ $t('marketplace.sellerDrops.intro') }}</p>

        <SellerPlanUsage :usage="plan" />

        <div class="top-actions">
          <ion-button color="carrot" class="black-text" :disabled="stores.length === 0" @click="router.push('/merchant/store/drops/new')">
            <ion-icon :icon="addOutline" slot="start" />
            {{ $t('marketplace.sellerDrops.new') }}
          </ion-button>
          <ion-button fill="outline" color="carrot" :disabled="stores.length === 0" @click="router.push('/merchant/store/posts')">
            <ion-icon :icon="imagesOutline" slot="start" />
            {{ $t('marketplace.sellerPosts.title') }}
          </ion-button>
        </div>

        <div v-if="loading" class="ion-text-center ion-padding"><ion-spinner name="dots" /></div>
        <p v-else-if="stores.length === 0" class="empty">{{ $t('marketplace.sellerDrops.noStore') }}</p>
        <p v-else-if="drops.length === 0" class="empty">{{ $t('marketplace.sellerDrops.empty') }}</p>

        <div v-for="d in drops" :key="d.id" class="drop-row" @click="router.push('/merchant/store/drops/' + d.id)">
          <img v-if="d.cover_images?.[0]" :src="d.cover_images[0]" alt="" class="thumb" />
          <div v-else class="thumb placeholder"><ion-icon :icon="calendarOutline" /></div>
          <div class="info">
            <strong>{{ d.title }}</strong>
            <span class="meta">{{ formatDateTime(d.opens_at) }} – {{ formatDateTime(d.closes_at) }}</span>
            <span v-if="stores.length > 1" class="meta">{{ storeName(d.store_id) }}</span>
          </div>
          <ion-button v-if="d.status === 'published' && ['open', 'upcoming'].includes(dropPhase(d))" fill="clear" size="small" color="carrot" :disabled="posting" :aria-label="$t('marketplace.sellerPosts.newForDrop')" @click.stop="postToReels({ dropId: d.id })">
            <ion-icon :icon="imagesOutline" slot="icon-only" />
          </ion-button>
          <span :class="['phase', dropPhase(d)]">{{ $t('marketplace.drop.phase.' + dropPhase(d)) }}</span>
        </div>
      </div>
    </ion-content>
  </ion-page>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { onIonViewWillEnter, IonPage, IonHeader, IonContent, IonButton, IonIcon, IonSpinner, IonRefresher, IonRefresherContent } from '@ionic/vue'
import { addOutline, calendarOutline, imagesOutline } from 'ionicons/icons'
import AppHeader from '@/components/AppHeader.vue'
import SellerPlanUsage from '@/components/store/SellerPlanUsage.vue'
import { usePostToReels } from '@/composables/usePostToReels'
import { supabase } from '@/plugins/supabaseClient'
import { dropPhase, getManagedStores, getStorePlanUsage, type StorePlanUsage } from '@/services/MarketplaceService'

const router = useRouter()
const { posting, postToReels } = usePostToReels()
const loading = ref(true)
const stores = ref<any[]>([])
const drops = ref<any[]>([])
const plan = ref<StorePlanUsage | null>(null)

function storeName(id: string) { return stores.value.find(s => s.id === id)?.name || '' }
function formatDateTime(d: string) {
  return new Date(d).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
}

async function load() {
  loading.value = true
  stores.value = await getManagedStores()
  const ids = stores.value.map(s => s.id)
  // With several stores the limits can differ, so they are only shown for one.
  plan.value = ids.length === 1 ? await getStorePlanUsage(ids[0]).catch(() => null) : null
  if (ids.length) {
    const { data } = await supabase.from('store_drops').select('*').in('store_id', ids).neq('status', 'removed').order('closes_at', { ascending: false }).limit(100)
    drops.value = data || []
  } else {
    drops.value = []
  }
  loading.value = false
}

async function doRefresh(event: any) {
  await load()
  event.target.complete()
}

onIonViewWillEnter(load)
</script>

<style scoped>
.list-wrapper { padding: 16px; display: flex; flex-direction: column; gap: 10px; }
.intro { font-size: 0.85rem; color: var(--ion-color-medium); margin: 0; }
.top-actions { display: flex; gap: 8px; flex-wrap: wrap; }
.black-text { --color: #000; font-weight: 700; }
.empty { text-align: center; color: var(--ion-color-medium); padding: 32px 0; }
.drop-row { display: flex; align-items: center; gap: 12px; padding: 12px; border-radius: 14px; background: var(--card-bg, var(--ion-card-background, #fff)); box-shadow: var(--card-shadow); border: 1px solid var(--card-border, transparent); cursor: pointer; }
.thumb { width: 52px; height: 52px; border-radius: 10px; object-fit: cover; flex-shrink: 0; }
.thumb.placeholder { display: flex; align-items: center; justify-content: center; background: rgba(var(--ion-color-carrot-rgb), 0.12); color: var(--ion-color-carrot); font-size: 22px; }
.info { flex: 1; display: flex; flex-direction: column; min-width: 0; }
.info strong { font-size: 0.95rem; color: var(--ion-text-color); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.meta { font-size: 0.75rem; color: var(--ion-color-medium); }
.phase { font-size: 0.72rem; font-weight: 700; padding: 3px 8px; border-radius: 10px; flex-shrink: 0; background: rgba(var(--ion-color-medium-rgb), 0.15); color: var(--ion-color-medium); }
.phase.open { background: var(--ion-color-carrot); color: #000; }
.phase.upcoming { background: rgba(var(--ion-color-carrot-rgb), 0.15); color: var(--ion-text-color); }
</style>
