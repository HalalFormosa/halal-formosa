<template>
  <section v-if="canManage || items.length || theirs.length" class="learn">
    <h2>{{ $t('learn.communityTitle') }}</h2>
    <div v-for="item in items" :key="item.id" class="row">
      <router-link :to="`/learn/${item.kind}/${item.id}`">
        <b>{{ item.title }}</b>
        <em v-if="canManage" class="tag here">{{ $t('learn.inApp') }}</em>
        <span>{{ item.kind === 'course' ? $t('learn.lessonsCount', { n: item.lessons?.length }) : $t('learn.article') }}<template v-if="item.status !== 'published'"> · {{ $t(`learn.status.${item.status}`) }}</template></span>
      </router-link>
      <ion-button v-if="isAdmin && item.status === 'pending'" size="small" color="carrot" @click="approve(item.id)">{{ $t('learn.approve') }}</ion-button>
    </div>
    <p v-if="canManage && theirs.length" class="source">
      {{ $t('learn.apiNote') }}
      <a :href="ISLAMTAIWAN.site" target="_blank" rel="noopener">{{ ISLAMTAIWAN.name }}</a>
    </p>
    <router-link v-for="t in showAll ? theirs : theirs.slice(0, 4)" :key="t.to" :to="t.to" class="row theirs">
      <img :src="t.image || '/placeholders/image.svg'" alt="" loading="lazy" />
      <span class="text"><b>{{ t.title }}</b><span>{{ t.detail }}</span><em v-if="canManage" class="tag">API</em></span>
    </router-link>
    <ion-button v-if="theirs.length > 4" expand="block" fill="clear" color="carrot" @click="showAll = !showAll">
      {{ showAll ? $t('learn.showLess') : $t('learn.showAll', { n: theirs.length }) }}
    </ion-button>
    <ion-button v-if="canManage" expand="block" fill="outline" color="carrot" :router-link="`/learn/manage/${slug}`">{{ $t('learn.add') }}</ion-button>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import { IonButton } from '@ionic/vue'
import { supabase } from '@/plugins/supabaseClient'
import { listLearn, type LearnItem } from './communityLearn'
import { useIslamTaiwanLearn } from './useIslamTaiwanLearn'
import { ISLAMTAIWAN } from './partner'
import { isAdmin } from '@/composables/userProfile'

const props = defineProps<{ communityId: string; slug: string; canManage: boolean }>()
const route = useRoute()
const { t } = useI18n()
const items = ref<LearnItem[]>([])

const showAll = ref(false)
// IslamTaiwan's own page also lists what comes from their site.
const isIslamTaiwan = computed(() => props.slug === ISLAMTAIWAN.communitySlug)
const data = useIslamTaiwanLearn()
const theirs = computed(() => !isIslamTaiwan.value ? [] : [
  ...data.value.courses.map(c => ({ to: `/learn/course/${c.slug}`, title: c.title, image: c.image, detail: t('learn.lessonsCount', { n: c.lessons }) })),
  ...data.value.articles.map(a => ({ to: `/learn/article/${a.slug}`, title: a.title, image: a.image, detail: t('learn.article') })),
])

async function load() {
  items.value = await listLearn({ communityId: props.communityId })
}

async function approve(id: string) {
  const { error } = await supabase.from('learn_items').update({ status: 'published' }).eq('id', id)
  if (error) console.warn('[learn]', error.message)
  await load()
}

// Reload when returning from the form.
watch(() => [props.communityId, route.path], load, { immediate: true })
</script>

<style scoped>
.learn { margin: 16px 0; }
h2 { margin: 0 0 10px; font-size: 13px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.05em; color: var(--ion-color-carrot); }
.row { display: flex; align-items: center; gap: 8px; padding: 10px 12px; margin-bottom: 8px; background: var(--card-bg); border: 1px solid var(--card-border); border-radius: 16px; }
.row > a:not(.theirs) { display: flex; flex: 1; flex-direction: column; gap: 4px; min-width: 0; text-decoration: none; }
b { font-size: 14px; color: var(--ion-color-dark); }
span { font-size: 12px; color: var(--hf-muted-text); }
.source { margin: 0 0 10px; font-size: 12px; line-height: 1.5; color: var(--hf-muted-text); }
.source a { color: var(--ion-color-carrot); font-weight: 700; }
.tag { align-self: flex-start; padding: 2px 8px; border-radius: 999px; border: 1px solid var(--card-border); font-size: 10px; font-style: normal; font-weight: 700; color: var(--hf-muted-text); }
.tag.here { border-color: var(--ion-color-carrot); color: var(--ion-color-carrot); }
.theirs { text-decoration: none; }
.theirs img { width: 76px; height: 56px; flex-shrink: 0; object-fit: cover; border-radius: 10px; }
.theirs .text { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
</style>
