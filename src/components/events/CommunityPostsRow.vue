<template>
  <section v-if="posts.length" class="posts" data-testid="community-posts">
    <p class="section">{{ $t('events.posts.title') }}</p>
    <div class="scroller">
      <a
        v-for="p in posts" :key="p.id" class="post" :href="p.url" target="_blank" rel="noopener"
        :data-testid="`post-${p.id}`" @click="EventsService.recordCommunityClick(communityId, 'post')"
      >
        <span class="thumb" :class="p.platform">
          <img v-if="p.thumb_path" :src="EventsService.coverUrl(p.thumb_path)" alt="" loading="lazy" />
          <span class="tag"><ion-icon :icon="icon(p.platform)" />{{ label(p.platform) }}</span>
        </span>
        <span class="body">
          <span v-if="p.caption" class="caption">{{ p.caption }}</span>
          <span class="open">{{ $t('events.posts.open') }} <ion-icon :icon="openOutline" /></span>
        </span>
      </a>
    </div>
  </section>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import { IonIcon } from '@ionic/vue'
import { logoInstagram, logoFacebook, logoTiktok, openOutline } from 'ionicons/icons'
import { EventsService } from '@/services/EventsService'
import type { CommunityPost } from '@/types/Events'

const props = defineProps<{ communityId: string }>()
const posts = ref<CommunityPost[]>([])

const icon = (p: CommunityPost['platform']) => (p === 'instagram' ? logoInstagram : p === 'facebook' ? logoFacebook : logoTiktok)
const label = (p: CommunityPost['platform']) => (p === 'instagram' ? 'Instagram' : p === 'facebook' ? 'Facebook' : 'TikTok')

watch(() => props.communityId, async (id) => {
  try {
    // hidden when there are none or the call fails: the page works without it
    posts.value = id ? await EventsService.listPosts(id) : []
  } catch (e) {
    console.warn('[communities] posts', e)
    posts.value = []
  }
}, { immediate: true })
</script>

<style scoped>
.posts { margin-top: 6px; }
.section { margin: 12px 0 8px; font-size: 0.74rem; font-weight: 800; text-transform: uppercase; letter-spacing: 0.05em; color: var(--ion-color-carrot); }
.scroller { display: flex; gap: 10px; overflow-x: auto; scroll-snap-type: x proximity; padding-bottom: 4px; }
@media (max-width: 767px) {
  .scroller { scrollbar-width: none; }
  .scroller::-webkit-scrollbar { display: none; }
}
.post {
  flex: 0 0 220px; width: 220px; scroll-snap-align: start; display: flex; flex-direction: column; overflow: hidden; text-decoration: none; color: inherit;
  border-radius: 16px; border: 1px solid var(--card-border, rgba(127, 127, 127, 0.2)); background: var(--card-inner-bg, transparent);
}
.thumb { position: relative; display: block; height: 110px; background: rgba(127, 127, 127, 0.22); }
.thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
.tag { position: absolute; left: 8px; top: 8px; display: inline-flex; align-items: center; gap: 4px; padding: 2px 8px; border-radius: 6px; background: rgba(0, 0, 0, 0.65); color: #fff; font-size: 0.7rem; font-weight: 700; }
.body { display: flex; flex-direction: column; gap: 6px; padding: 10px 12px 12px; }
.caption { font-size: 0.82rem; line-height: 1.35; display: -webkit-box; -webkit-line-clamp: 3; line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; }
.open { font-size: 0.74rem; font-weight: 700; color: var(--ion-color-carrot); display: inline-flex; align-items: center; gap: 4px; }
</style>
