<template>
  <ion-modal :is-open="isOpen" :initial-breakpoint="0.6" :breakpoints="[0, 0.6, 0.95]" @didDismiss="emit('dismiss')">
    <section v-if="post" class="sheet" :aria-label="t('discover.why.title')">
      <div class="head">
        <span class="eyebrow">{{ t('discover.why.title') }}</span>
        <h2>{{ post.name }}</h2>
        <span class="verdict" :class="post.status.toLowerCase()">{{ t('search.status.' + post.status) }}</span>
      </div>

      <p v-if="loading" class="note">{{ t('discover.why.loading') }}</p>
      <p v-else-if="failed" class="note">{{ t('discover.why.error') }}</p>
      <p v-else-if="post.status === 'Halal'" class="note">{{ t('discover.why.halal') }}</p>
      <p v-else-if="!hasIngredients" class="note">{{ t('discover.why.noIngredients') }}</p>
      <p v-else-if="relevant.length === 0" class="note">{{ t('discover.why.none') }}</p>
      <ul v-else class="flags">
        <li v-for="(f, i) in shown" :key="i" :class="f.level">
          <span class="dot" aria-hidden="true"></span>
          <span class="name">{{ f.name }}</span>
          <span class="level">{{ t('discover.why.level.' + f.level) }}</span>
        </li>
      </ul>

      <button v-if="hidden > 0" type="button" class="more" @click="emit('open', post)">{{ t('discover.why.more', { n: hidden }) }}</button>

      <button type="button" class="open" @click="emit('open', post)">{{ t('discover.why.open') }}</button>
    </section>
  </ion-modal>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { IonModal } from '@ionic/vue'
import { useI18n } from 'vue-i18n'
import { supabase } from '@/plugins/supabaseClient'
import useHighlightCache from '@/composables/useHighlightCache'
import { flaggedIngredients, type FlaggedIngredient } from '@/utils/flaggedIngredients'
import type { DiscoverPost } from '@/types/Discover'

const props = defineProps<{ isOpen: boolean; post: DiscoverPost | null }>()
const emit = defineEmits<{ (e: 'dismiss'): void; (e: 'open', post: DiscoverPost): void }>()
const { t } = useI18n()
const { fetchHighlightsWithCache } = useHighlightCache()

const loading = ref(false)
const failed = ref(false)
const hasIngredients = ref(true)
const flagged = ref<FlaggedIngredient[]>([])

// A Syubhah or Haram verdict is explained by those ingredients alone, so the Muslim-friendly ones stay out of it.
// A Muslim-friendly verdict lists three, and the rest are on the product page.
const SHOWN_WHEN_MUSLIM_FRIENDLY = 3
const relevant = computed(() => props.post?.status === 'Muslim-friendly' ? flagged.value : flagged.value.filter((f) => f.level !== 'muslim-friendly'))
const shown = computed(() => props.post?.status === 'Muslim-friendly' ? relevant.value.slice(0, SHOWN_WHEN_MUSLIM_FRIENDLY) : relevant.value)
const hidden = computed(() => relevant.value.length - shown.value.length)

async function load(post: DiscoverPost) {
  loading.value = true; failed.value = false; flagged.value = []; hasIngredients.value = true
  try {
    const [prod, cache] = await Promise.all([
      supabase.from('products').select('ingredients').eq('id', post.id).maybeSingle(),
      post.status === 'Halal' ? Promise.resolve(null) : fetchHighlightsWithCache(),
    ])
    if (prod.error) throw prod.error
    if (props.post?.id !== post.id) return
    const text = (prod.data?.ingredients as string | null | undefined)?.trim() ?? ''
    hasIngredients.value = text.length > 0
    const dictionary = Object.fromEntries((cache?.highlights ?? []).map((h) => [h.keyword, h.color]))
    flagged.value = flaggedIngredients(text, post.status, dictionary)
  } catch {
    failed.value = true
  } finally {
    loading.value = false
  }
}

watch(() => [props.isOpen, props.post?.id] as const, ([open]) => {
  if (open && props.post) void load(props.post)
}, { immediate: true })
</script>

<style scoped>
.sheet { padding: 20px 20px 28px; display: flex; flex-direction: column; gap: 14px; }
.head { display: flex; flex-direction: column; gap: 6px; align-items: flex-start; }
.eyebrow { font-size: 11px; font-weight: 800; letter-spacing: 0.06em; color: var(--ion-color-carrot-shade, #c96718); text-transform: uppercase; }
h2 { margin: 0; font-size: 20px; font-weight: 800; line-height: 1.25; }
.verdict { padding: 6px 14px; border-radius: 999px; font-size: 14px; font-weight: 700; color: #fff; }
.verdict.halal { background: var(--ion-color-success); }
.verdict.muslim-friendly { background: var(--ion-color-primary); }
.verdict.syubhah { background: var(--ion-color-warning); color: var(--ion-color-warning-contrast, #000); }
.verdict.haram { background: var(--ion-color-danger); }
.note { margin: 0; font-size: 14px; line-height: 1.45; color: var(--ion-color-medium); }
.flags { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
.flags li { display: flex; align-items: center; gap: 10px; padding: 12px 14px; border-radius: 14px; border: 1px solid rgba(0, 0, 0, 0.08); }
.dot { width: 12px; height: 12px; border-radius: 50%; flex-shrink: 0; }
.haram .dot { background: var(--ion-color-danger); }
.syubhah .dot { background: var(--ion-color-warning); }
.muslim-friendly .dot { background: var(--ion-color-primary); }
.name { flex: 1; font-size: 15px; font-weight: 600; overflow-wrap: anywhere; }
.level { font-size: 12px; font-weight: 700; color: var(--ion-color-medium); }
.more { align-self: flex-start; border: 0; background: none; color: var(--ion-color-carrot-shade, #c96718); font: inherit; font-size: 14px; font-weight: 700; padding: 2px 4px; cursor: pointer; }
.open { height: 50px; border-radius: 999px; border: 0; background: var(--ion-color-carrot); color: #000; font: inherit; font-size: 16px; font-weight: 700; cursor: pointer; }
</style>
