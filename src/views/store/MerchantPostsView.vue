<template>
  <ion-page>
    <ion-header>
      <app-header :title="$t('marketplace.sellerPosts.title')" :showBack="true" icon="none" />
    </ion-header>

    <ion-content :fullscreen="true">
      <div class="wrapper">
        <p class="intro">{{ $t('marketplace.sellerPosts.intro') }}</p>

        <ion-button v-if="!composing" color="carrot" class="black-text" :disabled="stores.length === 0" @click="openComposer()">
          <ion-icon :icon="addOutline" slot="start" />
          {{ $t('marketplace.sellerPosts.new') }}
        </ion-button>

        <!-- Composer -->
        <div v-if="composing" class="card">
          <label v-if="stores.length > 1" class="lbl">{{ $t('marketplace.sellerDrops.store') }}</label>
          <ion-select v-if="stores.length > 1" v-model="draft.store_id" interface="popover" @ionChange="loadTargets">
            <ion-select-option v-for="s in stores" :key="s.id" :value="s.id">{{ s.name }}</ion-select-option>
          </ion-select>

          <label class="lbl">{{ $t('marketplace.sellerPosts.linkTo') }} *</label>
          <ion-select v-model="draft.target" interface="popover" :placeholder="$t('marketplace.sellerPosts.pickTarget')" @ionChange="prefill">
            <ion-select-option v-for="d in targetDrops" :key="'d:' + d.id" :value="'d:' + d.id">{{ $t('marketplace.sellerPosts.dropPrefix') }} {{ d.title }}</ion-select-option>
            <ion-select-option v-for="p in targetProducts" :key="'p:' + p.id" :value="'p:' + p.id">{{ p.name }}</ion-select-option>
          </ion-select>

          <label class="lbl">{{ $t('marketplace.sellerPosts.caption') }}</label>
          <ion-textarea v-model="draft.caption" :rows="3" :maxlength="1000" />
          <label class="lbl">{{ $t('marketplace.sellerPosts.captionZh') }}</label>
          <ion-textarea v-model="draft.caption_zh" :rows="2" :maxlength="1000" />

          <label class="lbl">{{ $t('marketplace.sellerDrops.photos') }} ({{ draft.images.length }}/5)</label>
          <div class="photos">
            <div v-for="(src, i) in draft.images" :key="src" class="photo">
              <img :src="src" alt="" />
              <button type="button" class="photo-x" :aria-label="$t('marketplace.checkout.remove')" @click="draft.images.splice(i, 1)">×</button>
            </div>
            <label v-if="draft.images.length < 5" class="photo add">
              <input type="file" accept="image/*" @change="onPhoto" />
              <ion-spinner v-if="uploading" name="dots" />
              <ion-icon v-else :icon="addOutline" />
            </label>
          </div>

          <label class="lbl">{{ $t('marketplace.sellerPosts.videoUrl') }}</label>
          <ion-input v-model="draft.external_video_url" type="url" :maxlength="500" placeholder="https://www.instagram.com/reel/..." />
          <p class="hint">{{ $t('marketplace.sellerPosts.videoHint') }}</p>

          <div class="row">
            <ion-button color="carrot" class="black-text" :disabled="saving" @click="publish">{{ $t('marketplace.sellerPosts.publish') }}</ion-button>
            <ion-button fill="clear" color="medium" @click="composing = false">{{ $t('marketplace.orders.keep') }}</ion-button>
          </div>
        </div>

        <div v-if="loading" class="ion-text-center ion-padding"><ion-spinner name="dots" /></div>
        <p v-else-if="posts.length === 0 && !composing" class="empty">{{ $t('marketplace.sellerPosts.empty') }}</p>

        <div v-for="p in posts" :key="p.id" class="post-row">
          <img v-if="p.images?.[0]" :src="p.images[0]" alt="" class="thumb" />
          <div v-else class="thumb placeholder"><ion-icon :icon="videocamOutline" /></div>
          <div class="info">
            <strong>{{ p.caption || $t('marketplace.sellerPosts.noCaption') }}</strong>
            <span class="meta">{{ new Date(p.created_at).toLocaleDateString() }} · {{ $t('marketplace.sellerPosts.state.' + p.status) }}</span>
          </div>
          <ion-button v-if="p.status !== 'removed'" size="small" fill="clear" color="carrot" @click="setStatus(p, p.status === 'published' ? 'hidden' : 'published')">
            {{ p.status === 'published' ? $t('marketplace.sellerPosts.hide') : $t('marketplace.sellerPosts.show') }}
          </ion-button>
          <ion-button size="small" fill="clear" color="danger" :aria-label="$t('marketplace.sellerPosts.delete')" @click="remove(p)">
            <ion-icon :icon="trashOutline" slot="icon-only" />
          </ion-button>
        </div>
      </div>
    </ion-content>
  </ion-page>
</template>

<script setup lang="ts">
import { ref, reactive, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import {
  IonPage, IonHeader, IonContent, IonButton, IonIcon, IonSpinner, IonInput, IonTextarea, IonSelect, IonSelectOption,
  toastController, alertController
} from '@ionic/vue'
import { addOutline, trashOutline, videocamOutline } from 'ionicons/icons'
import { useI18n } from 'vue-i18n'
import AppHeader from '@/components/AppHeader.vue'
import { supabase } from '@/plugins/supabaseClient'
import { SOCIAL_VIDEO_RE, getManagedStores, marketplaceErrorMessage, reelPostFrom, uploadStoreImage } from '@/services/MarketplaceService'

const { t } = useI18n()
const route = useRoute()

const loading = ref(true)
const saving = ref(false)
const uploading = ref(false)
const composing = ref(false)
const stores = ref<any[]>([])
const posts = ref<any[]>([])
const targetDrops = ref<any[]>([])
const targetProducts = ref<any[]>([])
const draft = reactive({ store_id: '', target: '', caption: '', caption_zh: '', images: [] as string[], external_video_url: '' })

async function toast(message: string, color = 'success') {
  const el = await toastController.create({ message, duration: 2500, color, position: 'bottom' })
  el.present()
}

async function loadTargets() {
  if (!draft.store_id) return
  const [{ data: drops }, { data: products }] = await Promise.all([
    supabase.from('store_drops').select('id, title').eq('store_id', draft.store_id).eq('status', 'published').gt('closes_at', new Date().toISOString()).order('closes_at'),
    supabase.from('store_products').select('id, name').eq('store_id', draft.store_id).eq('is_active', true).order('name'),
  ])
  targetDrops.value = drops || []
  targetProducts.value = products || []
}

async function openComposer(dropId?: string) {
  Object.assign(draft, { store_id: draft.store_id || stores.value[0]?.id || '', target: '', caption: '', caption_zh: '', images: [], external_video_url: '' })
  if (dropId) {
    const { data } = await supabase.from('store_drops').select('store_id').eq('id', dropId).maybeSingle()
    if (data) draft.store_id = data.store_id
  }
  await loadTargets()
  if (dropId) { draft.target = 'd:' + dropId; await prefill() }
  composing.value = true
}

/** Copies the description and photos of what was picked, without touching anything already written. */
async function prefill() {
  const [kind, id] = draft.target.split(':')
  if (!id) return
  const post = await reelPostFrom(kind === 'd' ? { dropId: id } : { productId: id }).catch(() => null)
  if (!post || draft.target !== `${kind}:${id}`) return
  draft.caption ||= post.caption || ''
  draft.caption_zh ||= post.caption_zh || ''
  if (!draft.images.length) draft.images = post.images
}

async function onPhoto(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0]
  if (!file) return
  uploading.value = true
  try {
    const { data: { session } } = await supabase.auth.getSession()
    draft.images.push(await uploadStoreImage(session!.user.id, 'posts', file))
  } catch (err: any) {
    toast(err?.message === 'image_too_big' ? t('marketplace.orders.screenshotTooBig') : marketplaceErrorMessage(err), 'danger')
  } finally {
    uploading.value = false
    ;(e.target as HTMLInputElement).value = ''
  }
}

async function publish() {
  if (!draft.target) return toast(t('marketplace.sellerPosts.pickTarget'), 'warning')
  const video = draft.external_video_url.trim()
  if (video && !SOCIAL_VIDEO_RE.test(video)) return toast(t('marketplace.sellerPosts.badVideo'), 'warning')
  if (draft.images.length === 0 && !video) return toast(t('marketplace.sellerPosts.needMedia'), 'warning')
  const [kind, id] = draft.target.split(':')
  saving.value = true
  const { error } = await supabase.from('store_promo_posts').insert({
    store_id: draft.store_id,
    drop_id: kind === 'd' ? id : null,
    product_id: kind === 'p' ? id : null,
    caption: draft.caption.trim() || null,
    caption_zh: draft.caption_zh.trim() || null,
    images: draft.images,
    external_video_url: video || null,
  })
  saving.value = false
  if (error) return toast(marketplaceErrorMessage(error), 'danger')
  composing.value = false
  toast(t('marketplace.sellerPosts.published'))
  load()
}

async function setStatus(p: any, status: 'published' | 'hidden') {
  const { error } = await supabase.from('store_promo_posts').update({ status }).eq('id', p.id)
  if (error) return toast(marketplaceErrorMessage(error), 'danger')
  p.status = status
}

async function remove(p: any) {
  const alert = await alertController.create({
    header: t('marketplace.sellerPosts.deleteTitle'),
    buttons: [{ text: t('marketplace.orders.keep'), role: 'cancel' }, { text: t('marketplace.sellerPosts.delete'), role: 'destructive' }],
  })
  await alert.present()
  if ((await alert.onDidDismiss()).role !== 'destructive') return
  const { error } = await supabase.from('store_promo_posts').delete().eq('id', p.id)
  if (error) return toast(marketplaceErrorMessage(error), 'danger')
  posts.value = posts.value.filter(x => x.id !== p.id)
}

async function load() {
  loading.value = true
  const ids = stores.value.map(s => s.id)
  if (ids.length) {
    const { data } = await supabase.from('store_promo_posts').select('*').in('store_id', ids).order('created_at', { ascending: false }).limit(100)
    posts.value = data || []
  }
  loading.value = false
}

onMounted(async () => {
  stores.value = await getManagedStores()
  draft.store_id = stores.value[0]?.id || ''
  await load()
  const dropId = typeof route.query.drop === 'string' ? route.query.drop : undefined
  if (route.path.endsWith('/new') || dropId) openComposer(dropId)
})
</script>

<style scoped>
.wrapper { padding: 16px; display: flex; flex-direction: column; gap: 10px; }
.intro { font-size: 0.85rem; color: var(--ion-color-medium); margin: 0; }
.black-text { --color: #000; font-weight: 700; }
.card { padding: 14px 16px; border-radius: 16px; background: var(--card-bg, var(--ion-card-background, #fff)); box-shadow: var(--card-shadow); border: 1px solid var(--card-border, transparent); display: flex; flex-direction: column; }
.lbl { font-size: 0.72rem; font-weight: 700; color: var(--ion-color-carrot); text-transform: uppercase; margin-top: 10px; }
.lbl:first-child { margin-top: 0; }
.hint { font-size: 0.78rem; color: var(--ion-color-medium); margin: 4px 0; }
.photos { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 8px; }
.photo { position: relative; width: 76px; height: 76px; border-radius: 12px; overflow: hidden; }
.photo img { width: 100%; height: 100%; object-fit: cover; }
.photo-x { position: absolute; top: 2px; right: 2px; width: 22px; height: 22px; border-radius: 50%; border: 0; background: rgba(0, 0, 0, 0.6); color: #fff; font-size: 16px; line-height: 20px; }
.photo.add { display: flex; align-items: center; justify-content: center; border: 1px dashed var(--ion-color-medium); color: var(--ion-color-carrot); font-size: 26px; cursor: pointer; }
.photo.add input { display: none; }
.row { display: flex; gap: 8px; margin-top: 12px; }
.empty { text-align: center; color: var(--ion-color-medium); padding: 32px 0; }
.post-row { display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: 14px; background: var(--card-bg, var(--ion-card-background, #fff)); box-shadow: var(--card-shadow); border: 1px solid var(--card-border, transparent); }
.thumb { width: 48px; height: 48px; border-radius: 10px; object-fit: cover; flex-shrink: 0; }
.thumb.placeholder { display: flex; align-items: center; justify-content: center; background: rgba(var(--ion-color-carrot-rgb), 0.12); color: var(--ion-color-carrot); font-size: 22px; }
.info { flex: 1; display: flex; flex-direction: column; min-width: 0; }
.info strong { font-size: 0.88rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--ion-text-color); }
.meta { font-size: 0.75rem; color: var(--ion-color-medium); }
</style>
