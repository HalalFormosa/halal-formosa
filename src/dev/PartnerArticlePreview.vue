<!-- PREVIEW ONLY: an IslamTaiwan article read inside the app. Never in a release. -->
<template>
  <ion-page>
    <ion-header>
      <app-header title="Article" :showBack="true" backRoute="/dev/partner-learn" icon="none" />
    </ion-header>
    <ion-content class="ion-padding">
      <p v-if="failed">Could not load this article. Check your connection and open it again.</p>
      <ion-spinner v-else-if="!article" name="crescent" color="carrot" />

      <article v-else>
        <h1>{{ article.title }}</h1>
        <p class="by">
          <img :src="source.logo || '/placeholders/image.svg'" alt="" />
          Sourced from {{ source.name }}<template v-if="article.published_at"> · {{ article.published_at.slice(0, 10) }}</template>
        </p>
        <img v-if="article.image?.url" class="cover" :src="article.image.url" alt="" />
        <div v-if="visible" class="learn-text" v-html="html"></div>
        <a v-if="source.name === 'IslamTaiwan'" class="original" :href="`${SITE}/en/articles/${route.params.slug}`" target="_blank" rel="noopener">View the original on IslamTaiwan</a>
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

const SITE = 'https://www.islamtaiwan.com'
const API = 'https://islam-taiwan.herokuapp.com/graphql'
const QUERY = `query ($slug: String!) {
  contents(where: { slug: $slug }) { title content published_at image { url } }
}`

const ISLAMTAIWAN = { name: 'IslamTaiwan', logo: 'https://www.islamtaiwan.com/icons/app-icon-transparent-bg.png' }
const source = ref(ISLAMTAIWAN)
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
    const response = await fetch(API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: QUERY, variables: { slug } }),
      signal: AbortSignal.timeout(20000),
    })
    const { data } = await response.json()
    article.value = data?.contents?.[0] ?? null
    failed.value = !article.value
  } catch (e) {
    console.warn('[IslamTaiwan preview] could not load the article', e)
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
