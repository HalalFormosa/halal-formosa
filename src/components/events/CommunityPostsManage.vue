<template>
  <section class="manage-posts" data-testid="manage-posts">
    <p class="section">{{ $t('events.posts.title') }}</p>
    <p class="hint">{{ $t('events.posts.help') }}</p>

    <div v-for="p in posts" :key="p.id" class="row" :data-testid="`manage-post-${p.id}`">
      <span class="what"><b>{{ label(p.platform) }}</b><small>{{ p.caption || p.url }}</small></span>
      <ion-button size="small" fill="clear" color="danger" mode="md" :disabled="busy" :data-testid="`remove-post-${p.id}`" @click="remove(p)">
        {{ $t('events.posts.remove') }}
      </ion-button>
    </div>
    <p v-if="!posts.length" class="hint">{{ $t('events.posts.empty') }}</p>

    <template v-if="posts.length < 4">
      <label class="field"><span>{{ $t('events.posts.url') }}</span>
        <ion-input v-model="url" class="inp" type="url" placeholder="https://instagram.com/p/…" data-testid="post-url" />
      </label>
      <label class="field"><span>{{ $t('events.posts.caption') }}</span>
        <ion-input v-model="caption" class="inp" :maxlength="280" data-testid="post-caption" />
      </label>
      <label class="file">
        <input type="file" accept="image/*" data-testid="post-thumb" @change="onThumb" />
        <span>{{ thumb ? $t('events.posts.thumbSet') : $t('events.posts.thumb') }}</span>
      </label>
      <ion-button expand="block" color="carrot" mode="md" :disabled="busy || !url.trim()" data-testid="post-add" @click="add">
        {{ $t('events.posts.add') }}
      </ion-button>
    </template>
  </section>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { IonButton, IonInput } from '@ionic/vue'
import { EventsService } from '@/services/EventsService'
import { useEventsUi } from '@/composables/useEventsUi'
import type { CommunityPost } from '@/types/Events'

const props = defineProps<{ communityId: string }>()
const { t } = useI18n()
const { showError, toast } = useEventsUi()

const posts = ref<CommunityPost[]>([])
const url = ref('')
const caption = ref('')
const thumb = ref<File | null>(null)
const busy = ref(false)

const label = (p: CommunityPost['platform']) => (p === 'instagram' ? 'Instagram' : p === 'facebook' ? 'Facebook' : 'TikTok')

async function load() {
  posts.value = await EventsService.listPosts(props.communityId).catch(() => [])
}
watch(() => props.communityId, load, { immediate: true })

function onThumb(e: Event) {
  thumb.value = (e.target as HTMLInputElement).files?.[0] ?? null
}

async function add() {
  busy.value = true
  try {
    await EventsService.addPost(props.communityId, url.value, caption.value, thumb.value)
    url.value = ''
    caption.value = ''
    thumb.value = null
    await toast(t('events.posts.added'))
    await load()
  } catch (e) {
    await showError(e)
  } finally {
    busy.value = false
  }
}

async function remove(p: CommunityPost) {
  busy.value = true
  try {
    await EventsService.deletePost(p)
    await toast(t('events.posts.removed'))
    await load()
  } catch (e) {
    await showError(e)
  } finally {
    busy.value = false
  }
}
</script>

<style scoped>
.manage-posts { display: flex; flex-direction: column; gap: 6px; }
.section { margin: 12px 0 0; font-size: 0.74rem; font-weight: 800; text-transform: uppercase; letter-spacing: 0.05em; color: var(--ion-color-carrot); }
.hint { margin: 2px 0 6px; font-size: 0.8rem; color: var(--ion-color-medium); }
.row { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 12px; border-radius: 14px; border: 1px solid rgba(127, 127, 127, 0.18); margin-bottom: 6px; }
.what { display: flex; flex-direction: column; min-width: 0; }
.what small { color: var(--ion-color-medium); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.field { display: flex; flex-direction: column; gap: 4px; margin-bottom: 8px; font-size: 0.82rem; font-weight: 600; }
.inp { border: 1px solid rgba(127, 127, 127, 0.3); border-radius: 12px; --padding-start: 12px; --padding-end: 12px; min-height: 44px; }
.file { display: block; margin-bottom: 10px; padding: 11px 12px; border: 1px dashed rgba(127, 127, 127, 0.5); border-radius: 12px; font-size: 0.82rem; color: var(--ion-color-medium); cursor: pointer; }
.file input { display: none; }
</style>
