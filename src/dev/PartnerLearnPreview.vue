<!-- PREVIEW ONLY: "Learn about Islam" from every source, newest first. Never in a release.
     Titles and pictures are a snapshot of their public data; every card opens their website. -->
<template>
  <ion-page>
    <ion-header>
      <app-header title="Learn about Islam" :showBack="true" backRoute="/home" icon="none" />
    </ion-header>
    <ion-content class="ion-padding">
      <template v-for="section in sections" :key="section.title">
        <h2>{{ section.title }}</h2>
        <component
          :is="c.to ? 'router-link' : 'a'" v-for="c in section.items" :key="c.key" class="row"
          v-bind="c.to ? { to: c.to } : { href: c.href, target: '_blank', rel: 'noopener' }"
        >
          <img :src="c.image || '/placeholders/image.svg'" alt="" loading="lazy" />
          <div>
            <b>{{ c.title }}</b>
            <span v-if="c.kind === 'course'">{{ c.lessons }} lessons<template v-if="c.languages.length"> · {{ languageLabel(c.languages) }}</template></span>
            <span class="by"><img :src="c.logo || '/placeholders/image.svg'" alt="" />By {{ c.by }}</span>
            <span>{{ postedAgo(c.at, c.updated) }}</span>
          </div>
        </component>
      </template>
    </ion-content>
  </ion-page>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { IonPage, IonHeader, IonContent, onIonViewWillEnter } from '@ionic/vue'
import AppHeader from '@/components/AppHeader.vue'
import { useLearnFeed } from './useLearnFeed'
import { postedAgo } from './ago'

const NAMES: Record<string, string> = { chinese: 'Chinese', english: 'English' }
const languageLabel = (list: string[]) => list.map(l => NAMES[l] ?? l).join(' and ')
const { items, reload } = useLearnFeed()
const sections = computed(() => [
  { title: 'Courses and lectures', items: items.value.filter(i => i.kind === 'course') },
  { title: 'Latest articles', items: items.value.filter(i => i.kind === 'article') },
])
onIonViewWillEnter(reload)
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
