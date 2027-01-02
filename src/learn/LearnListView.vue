<template>
  <ion-page>
    <ion-header>
      <app-header :title="$t('learn.title')" :showBack="true" backRoute="/home" icon="none" />
    </ion-header>
    <ion-content class="ion-padding">
      <template v-for="section in sections" :key="section.title">
        <h2>{{ section.title }}</h2>
        <router-link v-for="c in section.items" :key="c.key" :to="c.to" class="row">
          <img :src="c.image || '/placeholders/image.svg'" alt="" loading="lazy" />
          <div>
            <b>{{ c.title }}</b>
            <span v-if="c.kind === 'course'">{{ $t('learn.lessonsCount', { n: c.lessons }) }}<template v-if="c.languages.length"> · {{ languageLabel(c.languages) }}</template></span>
            <span class="by"><img :src="c.logo || '/placeholders/image.svg'" alt="" />{{ $t('learn.by', { name: c.by }) }}</span>
            <span>{{ postedAgo(t, locale, c.at, c.updated) }}</span>
          </div>
        </router-link>
      </template>
    </ion-content>
  </ion-page>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { IonPage, IonHeader, IonContent, onIonViewWillEnter } from '@ionic/vue'
import AppHeader from '@/components/AppHeader.vue'
import { useLearnFeed } from './useLearnFeed'
import { postedAgo } from './ago'

const { t, locale } = useI18n()
const CODES: Record<string, string> = { chinese: 'zh', english: 'en' }
const languageLabel = (list: string[]) => {
  const names = new Intl.DisplayNames([locale.value], { type: 'language' })
  return new Intl.ListFormat(locale.value).format(list.map(l => CODES[l] ? names.of(CODES[l])! : l))
}
const { items, reload } = useLearnFeed()
const sections = computed(() => [
  { title: t('learn.courses'), items: items.value.filter(i => i.kind === 'course') },
  { title: t('learn.articles'), items: items.value.filter(i => i.kind === 'article') },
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
