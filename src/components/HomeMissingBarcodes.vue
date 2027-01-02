<template>
  <ion-card v-if="rows.length" data-testid="home-missing-barcodes">
    <ion-card-header>
      <div class="card-header-row">
        <ion-card-title>{{ $t('home.missing.title') }}</ion-card-title>
        <ion-button v-if="isAdmin" fill="clear" size="small" color="carrot" @click="router.push('/admin/unknown-barcodes')">
          {{ $t('home.viewMore') }}
        </ion-button>
      </div>
    </ion-card-header>
    <ion-card-content>
      <ul>
        <li v-for="r in shown" :key="r.barcode" data-testid="missing-row">
          <img v-if="r.picture" class="thumb" :src="r.picture" alt="" loading="lazy">
          <span v-else class="thumb" aria-hidden="true"><ion-icon :icon="barcodeOutline" /></span>
          <div class="info">
            <p class="name">{{ r.name || r.brand || $t('home.missing.noName') }}</p>
            <p class="meta">{{ r.barcode }}</p>
          </div>
          <ion-button size="small" color="carrot" data-testid="missing-add" :aria-label="`${$t('home.missing.add')} ${r.barcode}`"
                      @click="router.push({ path: '/add', query: { barcode: r.barcode } })">
            {{ $t('home.missing.add') }}
          </ion-button>
        </li>
      </ul>
      <ion-button v-if="rows.length > FIRST" expand="block" fill="clear" color="carrot" data-testid="missing-toggle" @click="expanded = !expanded">
        {{ expanded ? $t('home.missing.less') : $t('home.missing.more') }}
      </ion-button>
    </ion-card-content>
  </ion-card>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { IonCard, IonCardHeader, IonCardTitle, IonCardContent, IonButton, IonIcon } from '@ionic/vue'
import { barcodeOutline } from 'ionicons/icons'
import { isAdmin } from '@/composables/userProfile'
import { fetchMissingBarcodes, missingBarcodesAudience, type MissingBarcode } from '@/services/MissingBarcodesService'

const FIRST = 5
const router = useRouter()

const rows = ref<MissingBarcode[]>([])
const expanded = ref(false)
const shown = computed(() => expanded.value ? rows.value : rows.value.slice(0, FIRST))
const wanted = computed(() => isAdmin.value || missingBarcodesAudience.value === 'public')

async function load() {
  if (!wanted.value) { rows.value = []; return }
  try {
    const result = await fetchMissingBarcodes()
    rows.value = result.visible ? result.rows : []
  } catch (e) {
    // Hidden when it cannot load: Home stays as it is for everyone else.
    console.warn('[missing barcodes] home section', e)
  }
}

watch(wanted, load, { immediate: true })
defineExpose({ load })
</script>

<style scoped>
ul { list-style: none; margin: 0; padding: 0; }
li { display: flex; align-items: center; gap: 12px; padding: 10px 0; }
li + li { border-top: 1px solid rgba(127, 127, 127, 0.2); }
.thumb { flex: 0 0 56px; width: 56px; height: 56px; border-radius: 10px; object-fit: cover; background: rgba(127, 127, 127, 0.12); display: inline-flex; align-items: center; justify-content: center; font-size: 1.4rem; color: var(--ion-color-medium); }
.info { flex: 1; min-width: 0; }
.info p { margin: 0; }
.name { font-weight: var(--hf-weight-bold); overflow-wrap: anywhere; color: var(--ion-text-color); }
.meta { font-size: var(--hf-text-caption); color: var(--ion-color-medium); font-variant-numeric: tabular-nums; }
li ion-button { flex: none; margin: 0; }
</style>
