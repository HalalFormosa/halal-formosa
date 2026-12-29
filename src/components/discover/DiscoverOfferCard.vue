<template>
  <article class="offer-slide" data-testid="discover-offer">
    <img v-if="offer.image" class="cover" :src="offer.image" alt="" loading="lazy" decoding="async" />
    <div v-else class="cover blank" aria-hidden="true"><ion-icon :icon="ticketOutline" /></div>
    <div class="info">
      <span class="eyebrow">{{ t('discover.offer.eyebrow') }}</span>
      <h3>{{ offer.title }}</h3>
      <p class="who">{{ offer.partnerName }}</p>
      <p class="where">{{ offer.places.length > 1 ? t('discover.offer.places', { count: offer.places.length }) : offer.places[0].name }}</p>
      <button type="button" class="open" data-testid="discover-offer-open" @click="open">{{ t('discover.offer.cta') }}</button>
    </div>
  </article>
</template>

<script setup lang="ts">
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { IonIcon, actionSheetController } from '@ionic/vue'
import { ticketOutline } from 'ionicons/icons'
import { ActivityLogService } from '@/services/ActivityLogService'
import type { FeedOffer } from '@/services/OfferService'

const props = defineProps<{ offer: FeedOffer }>()
const router = useRouter()
const { t } = useI18n()

/** The place page is where the code is claimed; offer=1 scrolls it there. */
function goTo(locationId: number) {
  ActivityLogService.log('discover_offer_open', { offer_id: props.offer.id, location_id: locationId })
  router.push(`/place/${locationId}?offer=1`)
}

// A code belongs to one branch, so with several the person says which one they are going to.
async function open() {
  const { places } = props.offer
  if (places.length === 1) return goTo(places[0].id)
  const sheet = await actionSheetController.create({
    header: t('discover.offer.choose'),
    buttons: [
      ...places.map(p => ({ text: p.name, handler: () => goTo(p.id) })),
      { text: t('common.cancel'), role: 'cancel' },
    ],
  })
  await sheet.present()
}
</script>

<style scoped>
.offer-slide { position: relative; width: 100%; height: 100%; border-radius: 22px; overflow: hidden; background: #111; color: #fff; }
.cover { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
.blank { display: flex; align-items: center; justify-content: center; font-size: 96px; color: var(--ion-color-carrot); }
.info {
  position: absolute; inset: auto 0 0 0; padding: 60px 14px 16px; display: flex; flex-direction: column; align-items: flex-start; gap: 6px;
  background: linear-gradient(to top, rgba(0, 0, 0, 0.9), rgba(0, 0, 0, 0.6) 65%, transparent);
}
.eyebrow { padding: 3px 10px; border-radius: 999px; background: var(--ion-color-carrot); color: #000; font-size: 0.72rem; font-weight: 800; }
h3 { margin: 0; font-size: 1.3rem; font-weight: 850; line-height: 1.25; }
p { margin: 0; font-size: 13px; line-height: 1.35; }
.who { font-weight: 700; }
.where { color: rgba(255, 255, 255, 0.75); }
.open { margin-top: 4px; padding: 9px 22px; border: 0; border-radius: 999px; background: var(--ion-color-carrot); color: #000; font: inherit; font-size: 0.82rem; font-weight: 700; cursor: pointer; }
</style>
