<template>
  <!-- Same card markup as the other Home sections, so the title and spacing match. -->
  <ion-card v-if="cards.length" class="learn">
    <ion-card-header>
      <div class="card-header-row">
        <ion-card-title>{{ $t('learn.title') }}</ion-card-title>
        <ion-button fill="clear" size="small" color="carrot" router-link="/learn">{{ $t('home.viewMore') }}</ion-button>
      </div>
    </ion-card-header>
    <ion-card-content>
    <div class="scroller">
      <router-link v-for="c in cards" :key="c.key" :to="c.to" class="card">
        <img :src="c.image || '/placeholders/image.svg'" alt="" loading="lazy" />
        <b>{{ c.title }}</b>
        <span class="by"><img :src="c.logo || '/placeholders/image.svg'" alt="" />{{ $t('learn.by', { name: c.by }) }} · {{ c.kind === 'course' ? $t('learn.lessonsCount', { n: c.lessons }) : $t('learn.article') }}</span>
        <span>{{ postedAgo(t, locale, c.at, c.updated) }}</span>
      </router-link>
    </div>
    </ion-card-content>
  </ion-card>
</template>

<script setup lang="ts">
import { IonButton, IonCard, IonCardContent, IonCardHeader, IonCardTitle } from '@ionic/vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useLearnFeed } from './useLearnFeed'
import { postedAgo } from './ago'
const { t, locale } = useI18n()
const { items, reload } = useLearnFeed()
void reload()
// The latest additions from every source, courses and articles together.
const cards = computed(() => items.value.slice(0, 10))
</script>

<style scoped>
.card .by { display: flex; align-items: center; gap: 6px; }
.card .by img { width: 18px; height: 18px; aspect-ratio: 1; flex-shrink: 0; border-radius: 5px; background: #fff; object-fit: contain; }
.scroller { display: flex; gap: 12px; overflow-x: auto; scrollbar-width: none; }
.card { flex: 0 0 200px; display: flex; flex-direction: column; gap: 4px; padding: 8px; text-decoration: none; background: var(--card-bg); border: 1px solid var(--card-border); border-radius: 16px; box-shadow: var(--card-shadow); }
.card img { width: 100%; aspect-ratio: 16 / 9; object-fit: cover; border-radius: 10px; }
.card b { font-size: var(--hf-text-body); line-height: 1.35; color: var(--ion-color-dark); }
.card span { font-size: var(--hf-text-caption); color: var(--hf-muted-text); }
</style>
