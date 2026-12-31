<!-- PREVIEW ONLY: what "Learn with IslamTaiwan" could look like. Never in a release.
     Titles and pictures are a snapshot of their public data; every card opens their website. -->
<template>
  <ion-page>
    <ion-header>
      <app-header title="Learn about Islam" :showBack="true" backRoute="/home" icon="none" />
    </ion-header>
    <ion-content class="ion-padding">
      <h2>Courses and lectures</h2>
      <router-link v-for="c in courses" :key="c.id" class="row" :to="`/dev/partner-course/${c.id}`">
        <img :src="videoCover(c.lessons?.[0]?.video_id) || '/placeholders/image.svg'" alt="" loading="lazy" />
        <div>
          <b>{{ c.title }}</b>
          <span>{{ c.lessons?.length }} lessons</span>
          <span class="by"><img :src="c.communities?.logo_url || '/placeholders/image.svg'" alt="" />By {{ c.communities?.name }}</span>
        </div>
      </router-link>
      <router-link v-for="c in data.courses" :key="c.slug" class="row" :to="`/dev/partner-course/${c.slug}`">
        <img :src="c.image || '/placeholders/image.svg'" alt="" loading="lazy" />
        <div>
          <b>{{ c.title }}</b>
          <span>{{ c.lessons }} lessons · {{ languageLabel(c.languages) }}</span>
          <span class="by"><img src="https://www.islamtaiwan.com/icons/app-icon-transparent-bg.png" alt="" />By IslamTaiwan</span>
        </div>
      </router-link>

      <h2>Latest articles</h2>
      <router-link v-for="a in articles" :key="a.id" class="row" :to="`/dev/partner-article/${a.id}`">
        <img :src="a.communities?.logo_url || '/placeholders/image.svg'" alt="" loading="lazy" />
        <div>
          <b>{{ a.title }}</b>
          <span class="by"><img :src="a.communities?.logo_url || '/placeholders/image.svg'" alt="" />By {{ a.communities?.name }}</span>
        </div>
      </router-link>
      <router-link v-for="a in data.articles" :key="a.slug" class="row" :to="`/dev/partner-article/${a.slug}`">
        <img :src="a.image || '/placeholders/image.svg'" alt="" loading="lazy" />
        <div>
          <b>{{ a.title }}</b>
          <span class="by"><img src="https://www.islamtaiwan.com/icons/app-icon-transparent-bg.png" alt="" />By IslamTaiwan</span>
        </div>
      </router-link>
    </ion-content>
  </ion-page>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { IonPage, IonHeader, IonContent, onIonViewWillEnter } from '@ionic/vue'
import { listLearn, videoCover, type LearnItem } from './communityLearn'
import AppHeader from '@/components/AppHeader.vue'
import { useIslamTaiwanLearn } from './useIslamTaiwanLearn'

const NAMES: Record<string, string> = { chinese: 'Chinese', english: 'English' }
const languageLabel = (list: string[]) => list.map(l => NAMES[l] ?? l).join(' and ')
const data = useIslamTaiwanLearn()
const added = ref<LearnItem[]>([])
const courses = computed(() => added.value.filter(i => i.kind === 'course'))
const articles = computed(() => added.value.filter(i => i.kind === 'article'))
onIonViewWillEnter(async () => { added.value = await listLearn({ publishedOnly: true }) })
</script>

<style scoped>
.row {
  display: flex;
  align-items: center;
  gap: 12px;
  background: var(--card-bg);
  border: 1px solid var(--card-border);
  border-radius: 16px;
  box-shadow: var(--card-shadow);
}
.row div { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
span { font-size: 12px; color: var(--hf-muted-text); }
.row .by { display: flex; align-items: center; gap: 6px; }
.row .by img { width: 18px; height: 18px; border-radius: 5px; background: #fff; object-fit: contain; }
h2 { margin: 20px 0 10px; font-size: 13px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.05em; color: var(--ion-color-carrot); }
.row { padding: 10px; margin-bottom: 8px; text-decoration: none; }
.row > img { width: 76px; height: 56px; flex-shrink: 0; object-fit: cover; border-radius: 10px; }
.row b { font-size: 14px; font-weight: 700; line-height: 1.35; color: var(--ion-color-dark); }
</style>
