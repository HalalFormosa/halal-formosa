<template>
  <section v-if="items.length" class="partner-communities" data-testid="partner-communities">
    <h3 class="title">{{ $t('partner.community.title') }}</h3>
    <button v-for="c in items" :key="c.id" type="button" class="row" :data-testid="`partner-community-${c.slug}`" @click="router.push(`/community/${c.slug}`)">
      <img v-if="c.logo_url" :src="c.logo_url" class="logo" alt="" />
      <span class="text"><b>{{ c.name }}</b><small>{{ $t(`events.type.${c.type}`) }}</small></span>
      <ion-icon :icon="chevronForward" class="chev" aria-hidden="true" />
    </button>
  </section>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { IonIcon } from '@ionic/vue'
import { chevronForward } from 'ionicons/icons'
import { EventsService } from '@/services/EventsService'

const props = defineProps<{ partnerId: string }>()
const router = useRouter()
const items = ref<{ id: string; slug: string; name: string; type: string; logo_url: string | null }[]>([])

watch(() => props.partnerId, async (id) => {
  if (!id) return
  try { items.value = await EventsService.listPartnerCommunities(id) } catch { items.value = [] }
}, { immediate: true })
</script>

<style scoped>
.partner-communities { margin: 16px; display: flex; flex-direction: column; gap: 8px; }
.title { margin: 0 0 2px; font-size: 0.75rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; color: var(--ion-color-carrot); }
.row { display: flex; align-items: center; gap: 10px; width: 100%; padding: 10px 12px; border-radius: 14px; border: 1px solid var(--card-border, rgba(127, 127, 127, 0.25)); background: var(--ion-card-background, transparent); color: inherit; font: inherit; text-align: left; cursor: pointer; }
.logo { flex: 0 0 40px; width: 40px; height: 40px; border-radius: 10px; object-fit: contain; background: #fff; }
.text { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; }
.text b { font-size: 0.9rem; overflow-wrap: anywhere; }
.text small { font-size: 0.7rem; color: var(--ion-color-medium); }
.chev { flex: 0 0 auto; color: var(--ion-color-medium); }
</style>
