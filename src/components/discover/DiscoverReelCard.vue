<template>
  <article ref="root" class="reel-card" data-testid="discover-reel">
    <!-- A sneak peek: the first few seconds, muted, on repeat. The whole video is on Instagram or TikTok. -->
    <button type="button" class="reel-media" :aria-label="t('discover.reel.watchOn', { platform: platforms[0].name })" @click="open(platforms[0])">
      <img :src="cover" alt="" loading="lazy" decoding="async" @error="coverFailed = true" />
      <video
        v-if="playing" :src="reel.video_url" autoplay :muted="!soundOn" loop playsinline referrerpolicy="no-referrer"
        @timeupdate="keepShort" @error="videoFailed = true" @loadeddata="ensurePlaying"
      ></video>
    </button>
    <div class="reel-info">
      <button
        v-if="playing" type="button" class="sound" data-testid="reel-sound" :aria-pressed="soundOn"
        :aria-label="t(soundOn ? 'discover.reel.mute' : 'discover.reel.unmute')" @click="soundOn = !soundOn"
      >
        <ion-icon :icon="soundOn ? volumeHigh : volumeMute" />
      </button>
      <span class="eyebrow">{{ t('discover.reel.eyebrow') }}</span>
      <span class="who">
        <b v-if="reel.username">@{{ reel.username }}</b>
        <time v-if="reel.timestamp" :datetime="reel.timestamp">{{ ago }}</time>
      </span>
      <p v-if="reel.caption">{{ reel.caption }}</p>
      <div class="watch">
        <button v-for="p in platforms" :key="p.key" type="button" :data-testid="`reel-open-${p.key}`" @click="open(p)">
          <ion-icon :icon="p.icon" />
          {{ t('discover.reel.watchOn', { platform: p.name }) }}
        </button>
      </div>
    </div>
  </article>
</template>

<script lang="ts">
import { ref as sharedRef } from 'vue'

// Muted until someone turns it on; then the next previews play with sound too.
const soundOn = sharedRef(false)
</script>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { IonIcon } from '@ionic/vue'
import dayjs from 'dayjs'
import relativeTime from 'dayjs/plugin/relativeTime'
import { logoInstagram, logoTiktok, volumeHigh, volumeMute } from 'ionicons/icons'
import { ActivityLogService } from '@/services/ActivityLogService'
import type { SocialPost } from '@/services/SocialMediaService'

dayjs.extend(relativeTime)
const PREVIEW_SECONDS = 5

const props = defineProps<{ reel: SocialPost }>()
const { t } = useI18n()

const root = ref<HTMLElement | null>(null)
const onScreen = ref(false)
const videoFailed = ref(false)
const coverFailed = ref(false)
const stillOnly = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

// The video is only fetched while the card is on screen; an expired link leaves the cover showing.
const playing = computed(() => onScreen.value && !!props.reel.video_url && !videoFailed.value && !stillOnly)
const cover = computed(() => (coverFailed.value ? '/logo-raw/logo.png' : props.reel.thumbnail_url || props.reel.media_url))

const platforms = computed(() => {
  const r = props.reel
  const ig = { key: 'instagram', name: 'Instagram', icon: logoInstagram, url: r.permalink_ig || r.permalink }
  const tt = { key: 'tiktok', name: 'TikTok', icon: logoTiktok, url: r.permalink_tt || r.permalink }
  if (r.isMultiPlatform) return [ig, tt]
  return [r.platform === 'tiktok' ? tt : ig]
})

const ago = computed(() => dayjs(props.reel.timestamp).fromNow())

function keepShort(e: Event) {
  const video = e.target as HTMLVideoElement
  if (video.currentTime >= PREVIEW_SECONDS) video.currentTime = 0
}

/** A phone or browser that refuses to start a video with sound still gets the silent preview. */
function ensurePlaying(e: Event) {
  const video = e.target as HTMLVideoElement
  video.play()?.catch(() => {
    soundOn.value = false
    video.muted = true
    void video.play()?.catch(() => {})
  })
}

function open(p: { key: string; url: string }) {
  ActivityLogService.log('discover_reel_open', { reel_id: props.reel.id, platform: p.key })
  window.open(p.url, '_blank')
}

let observer: IntersectionObserver | null = null
onMounted(() => {
  if (!root.value || typeof IntersectionObserver === 'undefined') return
  observer = new IntersectionObserver(([entry]) => { onScreen.value = entry.intersectionRatio >= 0.6 }, { threshold: [0, 0.6] })
  observer.observe(root.value)
})
onBeforeUnmount(() => observer?.disconnect())
</script>

<style scoped>
.reel-card { position: relative; width: 100%; height: 100%; border-radius: 22px; overflow: hidden; background: #111; color: #fff; }
.reel-media { position: absolute; inset: 0; width: 100%; height: 100%; padding: 0; border: 0; background: none; cursor: pointer; }
.reel-media img, .reel-media video { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
.reel-info {
  position: absolute; inset: auto 0 0 0; padding: 60px 14px 16px; display: flex; flex-direction: column; align-items: flex-start; gap: 6px;
  background: linear-gradient(to top, rgba(0, 0, 0, 0.88), rgba(0, 0, 0, 0.55) 60%, transparent); pointer-events: none;
}
.sound {
  position: absolute; right: 14px; top: 20px; width: 42px; height: 42px; border: 0; border-radius: 50%; display: flex; align-items: center; justify-content: center;
  background: rgba(0, 0, 0, 0.55); color: #fff; font-size: 1.3rem; cursor: pointer; pointer-events: auto;
}
.eyebrow { padding: 3px 10px; border-radius: 999px; background: var(--ion-color-carrot); color: #000; font-size: 0.72rem; font-weight: 800; }
.who { display: flex; align-items: baseline; flex-wrap: wrap; gap: 8px; }
.who time { font-size: 12px; color: rgba(255, 255, 255, 0.75); }
.reel-info p { margin: 0; font-size: 13px; line-height: 1.35; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.watch { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 4px; pointer-events: auto; }
.watch button {
  display: inline-flex; align-items: center; gap: 6px; padding: 9px 16px; border: 0; border-radius: 999px;
  background: var(--ion-color-carrot); color: #000; font: inherit; font-size: 0.82rem; font-weight: 700; cursor: pointer;
}
</style>
