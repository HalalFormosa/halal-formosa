<template>
  <button type="button" class="item" :class="{ tile }" :data-testid="`home-community-${community.slug}`" @click="pushOrBack(router, `/community/${community.slug}`)">
    <img v-if="community.logo_url" :src="community.logo_url" class="logo" alt="" loading="lazy" />
    <span v-else class="logo initial" aria-hidden="true">{{ community.name.slice(0, 1).toUpperCase() }}</span>
    <span class="text">
      <b class="name">{{ community.name }}</b>
      <small class="sub">{{ $t(`events.type.${community.type}`) }}</small>
      <small v-if="community.city || community.campus" class="sub">{{ community.campus || community.city }}</small>
    </span>
  </button>
</template>

<script setup lang="ts">
import { pushOrBack } from '@/utils/pushOrBack'
import { useRouter } from 'vue-router'
import type { PublicCommunity } from '@/types/Events'

defineProps<{ community: PublicCommunity; tile?: boolean }>()
const router = useRouter()
</script>

<style scoped>
.item {
  flex: 0 0 270px; width: 270px; min-width: 0; max-width: 270px; overflow: hidden; scroll-snap-align: start; display: flex; flex-direction: row; align-items: center; gap: 12px;
  padding: 12px; border-radius: 16px; border: 1px solid var(--card-border, rgba(0, 0, 0, 0.08));
  background: var(--card-inner-bg, transparent); color: inherit; font: inherit; text-align: left; cursor: pointer;
}
.item.tile { flex: 0 0 auto; width: 100%; max-width: none; flex-direction: column; align-items: center; text-align: center; gap: 10px; padding: 14px 10px; }
.tile .logo { flex: 0 0 auto; width: 100%; max-width: 132px; height: auto; aspect-ratio: 1; border-radius: 18px; }
.tile .logo.initial { font-size: 2.4rem; }
.tile .text { align-items: center; width: 100%; }
.tile .name, .tile .sub { width: 100%; }
.logo { flex: 0 0 60px; width: 60px; height: 60px; border-radius: 14px; object-fit: cover; background: #fff; }
.logo.initial { display: flex; align-items: center; justify-content: center; font-size: 1.5rem; font-weight: 800; background: var(--ion-color-carrot); color: #000; }
.text { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.name { font-size: 0.88rem; line-height: 1.25; display: -webkit-box; -webkit-line-clamp: 3; line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; }
.sub { max-width: 100%; white-space: normal; font-size: 0.7rem; color: var(--ion-color-medium); display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; }
</style>
