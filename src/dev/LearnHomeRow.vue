<!-- PREVIEW ONLY: IslamTaiwan's courses and lectures on Home. Never in a release. -->
<template>
  <!-- Same card markup as the other Home sections, so the title and spacing match. -->
  <ion-card class="learn">
    <ion-card-header>
      <div class="card-header-row">
        <ion-card-title>Learn about Islam</ion-card-title>
        <ion-button fill="clear" size="small" color="carrot" router-link="/dev/partner-learn">View more</ion-button>
      </div>
    </ion-card-header>
    <ion-card-content>
    <div class="scroller">
      <router-link v-for="c in cards" :key="c.key" class="card" :to="`/dev/partner-course/${c.key}`">
        <img :src="c.image || '/placeholders/image.svg'" alt="" loading="lazy" />
        <b>{{ c.title }}</b>
        <span class="by"><img :src="c.logo || '/placeholders/image.svg'" alt="" />By {{ c.by }} · {{ c.lessons }} lessons</span>
      </router-link>
    </div>
    </ion-card-content>
  </ion-card>
</template>

<script setup lang="ts">
import { IonButton, IonCard, IonCardContent, IonCardHeader, IonCardTitle } from '@ionic/vue'
import { computed, ref } from 'vue'
import { listLearn, videoCover, type LearnItem } from './communityLearn'
import { useIslamTaiwanLearn } from './useIslamTaiwanLearn'
const LOGO = 'https://www.islamtaiwan.com/icons/app-icon-transparent-bg.png'
const data = useIslamTaiwanLearn()
const added = ref<LearnItem[]>([])
listLearn({ publishedOnly: true }).then(items => { added.value = items.filter(i => i.kind === 'course') })

// Newest community courses first, at most two each so one community cannot fill the row.
const cards = computed(() => {
  const seen: Record<string, number> = {}
  const theirs = added.value.filter(i => (seen[i.community_id] = (seen[i.community_id] ?? 0) + 1) <= 2).map(i => ({
    key: i.id, title: i.title, image: videoCover(i.lessons?.[0]?.video_id), lessons: i.lessons?.length ?? 0,
    by: i.communities?.name ?? '', logo: i.communities?.logo_url ?? null,
  }))
  const islamTaiwan = data.value.courses.map(c => ({
    key: c.slug, title: c.title, image: c.image, lessons: c.lessons, by: 'IslamTaiwan', logo: LOGO,
  }))
  return [...theirs, ...islamTaiwan].slice(0, 6)
})
</script>

<style scoped>
.card .by { display: flex; align-items: center; gap: 6px; }
.card .by img { width: 18px; height: 18px; aspect-ratio: 1; flex-shrink: 0; border-radius: 5px; background: #fff; object-fit: contain; }
.scroller { display: flex; gap: 12px; overflow-x: auto; scrollbar-width: none; }
.card { flex: 0 0 200px; display: flex; flex-direction: column; gap: 4px; padding: 8px; text-decoration: none; background: var(--card-bg); border: 1px solid var(--card-border); border-radius: 16px; box-shadow: var(--card-shadow); }
.card img { width: 100%; aspect-ratio: 16 / 9; object-fit: cover; border-radius: 10px; }
.card b { font-size: 13px; line-height: 1.35; color: var(--ion-color-dark); }
.card span { font-size: 11px; color: var(--hf-muted-text); }
</style>
