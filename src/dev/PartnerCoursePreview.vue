<!-- PREVIEW ONLY: an IslamTaiwan course played inside the app. Never in a release.
     Videos stay on YouTube and play in YouTube's own player; nothing is copied. -->
<template>
  <ion-page>
    <ion-header>
      <app-header title="Course" :showBack="true" backRoute="/dev/partner-learn" icon="none" />
    </ion-header>
    <ion-content>
      <div class="player">
        <iframe
          v-if="videoId && visible"
          :key="videoId"
          :src="`https://www.youtube.com/embed/${videoId}?playsinline=1&rel=0`"
          :title="lesson?.title"
          referrerpolicy="strict-origin-when-cross-origin"
          allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen"
          allowfullscreen
        ></iframe>
        <p v-else-if="lesson">This lesson has no YouTube video.</p>
      </div>

      <div class="body">
        <p v-if="failed">Could not load this course. Check your connection and open it again.</p>
        <ion-spinner v-else-if="!course" name="crescent" color="carrot" />

        <template v-else>
          <h1>{{ course.title }}</h1>
          <p class="by"><img :src="source.logo || '/placeholders/image.svg'" alt="" />By {{ source.name }} · {{ lessons.length }} lessons</p>

          <div v-if="lesson" class="now">
            <b>{{ lesson.title }}</b>
            <p v-if="lesson.description">{{ lesson.description }}</p>
            <a v-if="web(lesson.resource_url)" :href="lesson.resource_url!" target="_blank" rel="noopener">{{ lesson.resource_title || 'Lesson resource' }}</a>
            <a v-if="web(lesson.video_url)" :href="lesson.video_url!" target="_blank" rel="noopener">{{ videoId ? 'Open in YouTube' : 'Open lesson' }}</a>
          </div>

          <h2>Lessons</h2>
          <button v-for="(l, i) in lessons" :key="l.id" class="row" :class="{ on: i === index }" @click="index = i">
            <span class="num">{{ i + 1 }}</span>
            <span class="name">{{ l.title }}</span>
            <span class="time">{{ l.duration }}</span>
          </button>
        </template>
      </div>
    </ion-content>
  </ion-page>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { IonPage, IonHeader, IonContent, IonSpinner, onIonViewWillEnter, onIonViewWillLeave } from '@ionic/vue'
import AppHeader from '@/components/AppHeader.vue'
import { getLearn, isCommunityItem } from './communityLearn'

interface Lesson {
  id: string; title: string; description: string | null; video_url: string | null
  duration: string | null; resource_title: string | null; resource_url: string | null; order: number | null
}

const API = 'https://islam-taiwan.herokuapp.com/graphql'
const QUERY = `query ($slug: String!) {
  videoCourses(where: { slug: $slug }) {
    title video_lessons { id title description video_url duration resource_title resource_url order }
  }
}`

const ISLAMTAIWAN = { name: 'IslamTaiwan', logo: 'https://www.islamtaiwan.com/icons/app-icon-transparent-bg.png' }
const source = ref(ISLAMTAIWAN)
const route = useRoute()
const course = ref<{ title: string; video_lessons: Lesson[] } | null>(null)
const failed = ref(false)
const index = ref(0)
const visible = ref(true)

const lessons = computed(() => [...(course.value?.video_lessons ?? [])].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)))
const lesson = computed(() => lessons.value[index.value])
const videoId = computed(() =>
  lesson.value?.video_url?.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/))([\w-]{11})/)?.[1])
// Their data is outside our control: only ever link to web addresses.
const web = (url: string | null) => /^https?:\/\//i.test(url ?? '')

async function load(slug: string) {
  course.value = null
  failed.value = false
  index.value = 0
  source.value = ISLAMTAIWAN
  if (isCommunityItem(slug)) {
    const item = await getLearn(slug)
    if (item?.lessons) {
      source.value = { name: item.communities?.name ?? '', logo: item.communities?.logo_url ?? '' }
      course.value = { title: item.title, video_lessons: item.lessons.map((l, i) => ({
        id: String(i), title: l.title, description: i === 0 ? item.description : null, order: i,
        video_url: `https://youtu.be/${l.video_id}`, duration: null, resource_title: null, resource_url: null,
      })) }
    }
    failed.value = !course.value
    return
  }
  try {
    const response = await fetch(API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: QUERY, variables: { slug } }),
      signal: AbortSignal.timeout(20000),
    })
    const { data } = await response.json()
    course.value = data?.videoCourses?.[0] ?? null
    failed.value = !course.value
  } catch (e) {
    console.warn('[IslamTaiwan preview] could not load the course', e)
    failed.value = true
  }
}

watch(() => route.params.slug, slug => { if (typeof slug === 'string') void load(slug) }, { immediate: true })
// Ionic keeps the page in memory, so drop the player or it keeps playing after leaving.
onIonViewWillLeave(() => { visible.value = false })
onIonViewWillEnter(() => { visible.value = true })
</script>

<style scoped>
.player { position: sticky; top: 0; z-index: 2; aspect-ratio: 16 / 9; display: flex; align-items: center; justify-content: center; background: #000; color: #fff; font-size: 13px; }
.player iframe { width: 100%; height: 100%; border: 0; }
.body { padding: 16px 16px 32px; }
h1 { margin: 0 0 4px; font-size: 18px; font-weight: 800; color: var(--ion-color-dark); }
.by img { width: 20px; height: 20px; border-radius: 5px; background: #fff; }
.by { display: flex; align-items: center; gap: 6px; margin: 0 0 14px; font-size: 12px; color: var(--hf-muted-text); }
.now, .row { background: var(--card-bg); border: 1px solid var(--card-border); border-radius: 16px; box-shadow: var(--card-shadow); }
.now { display: flex; flex-direction: column; gap: 8px; padding: 14px; }
.now b { font-size: 15px; color: var(--ion-color-dark); }
.now p { margin: 0; font-size: 13px; line-height: 1.6; white-space: pre-line; color: var(--hf-muted-text); }
.now a { font-size: 13px; font-weight: 700; color: var(--ion-color-carrot); }
h2 { margin: 20px 0 10px; font-size: 13px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.05em; color: var(--ion-color-carrot); }
.row { display: flex; align-items: center; gap: 12px; width: 100%; padding: 12px; margin-bottom: 8px; text-align: left; font: inherit; color: var(--ion-color-dark); }
.row.on { border-color: var(--ion-color-carrot); }
.num { flex: 0 0 22px; font-weight: 800; color: var(--ion-color-carrot); }
.name { flex: 1; font-size: 13px; font-weight: 700; line-height: 1.35; }
.time { font-size: 11px; color: var(--hf-muted-text); }
</style>
