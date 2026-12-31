<template>
  <ion-page>
    <ion-header>
      <app-header :title="$t('learn.article')" :showBack="true" backRoute="/learn" icon="none" />
    </ion-header>
    <ion-content class="ion-padding">
      <p v-if="failed">{{ $t('learn.loadFailed') }}</p>
      <ion-spinner v-else-if="!article" name="crescent" color="carrot" />

      <article v-else>
        <h1>{{ article.title }}</h1>
        <p class="by">
          <img :src="source.logo || '/placeholders/image.svg'" alt="" />
          {{ $t('learn.sourcedFrom', { name: source.name }) }}<template v-if="article.published_at"> · {{ article.published_at.slice(0, 10) }}</template>
        </p>
        <img v-if="article.image?.url" class="cover" :src="article.image.url" alt="" />
        <div v-if="visible" class="learn-text" v-html="html"></div>
        <a v-if="source.name === 'IslamTaiwan'" class="original" :href="`${ISLAMTAIWAN.site}/en/articles/${route.params.slug}`" target="_blank" rel="noopener">{{ $t('learn.original') }}</a>
      </article>
    </ion-content>
  </ion-page>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { IonPage, IonHeader, IonContent, IonSpinner, onIonViewWillEnter, onIonViewWillLeave } from '@ionic/vue'
import { toHtml } from './articleHtml'
import './articleText.css'
import AppHeader from '@/components/AppHeader.vue'
import { getLearn, isCommunityItem } from './communityLearn'
import { readCopy } from './islamTaiwanCopy'
import { ISLAMTAIWAN } from './partner'

const source = ref<{ name: string; logo: string }>(ISLAMTAIWAN)
const route = useRoute()
const article = ref<{ title: string; content: string | null; published_at: string | null; image: { url: string } | null } | null>(null)
const failed = ref(false)
const visible = ref(true)

const html = computed(() => toHtml(article.value?.content ?? ''))

async function load(slug: string) {
  article.value = null
  failed.value = false
  source.value = ISLAMTAIWAN
  if (isCommunityItem(slug)) {
    const item = await getLearn(slug)
    if (item?.body) {
      source.value = { name: item.communities?.name ?? '', logo: item.communities?.logo_url ?? '' }
      article.value = { title: item.title, content: item.body, published_at: item.created_at, image: null }
    }
    failed.value = !article.value
    return
  }
  try {
    article.value = await readCopy('article', slug)
    failed.value = !article.value
  } catch (e) {
    console.warn('[IslamTaiwan] could not load the article', e)
    failed.value = true
  }
}

watch(() => route.params.slug, slug => { if (typeof slug === 'string') void load(slug) }, { immediate: true })
// Stop any video when leaving the page.
onIonViewWillLeave(() => { visible.value = false })
onIonViewWillEnter(() => { visible.value = true })
</script>

<style scoped>
h1 { margin: 0 0 8px; font-size: 20px; font-weight: 800; line-height: 1.4; color: var(--ion-color-dark); }
.by { display: flex; align-items: center; gap: 6px; margin: 0 0 14px; font-size: 12px; font-weight: 700; color: var(--hf-muted-text); }
.by img { width: 20px; height: 20px; border-radius: 5px; background: #fff; }
.cover { width: 100%; border-radius: 16px; }
.original { display: block; margin: 24px 0 32px; font-size: 13px; font-weight: 700; color: var(--ion-color-carrot); }
</style>
