<template>
  <!-- Under a Syubhah or Haram verdict: why it was flagged, in plain words, and one
       thing to do next. The reason comes from the ingredient encyclopedia when it has an
       article for the main flagged ingredient. Nothing here calls a paid service. -->
  <div v-if="show" class="next-step">
    <div class="next-step-block">
      <p class="next-step-label">{{ $t('scanIngredients.nextStep.why') }}</p>
      <p class="next-step-text">{{ reasonText }}</p>
    </div>
    <div class="next-step-block">
      <p class="next-step-label">{{ $t('scanIngredients.nextStep.whatToDo') }}</p>
      <p class="next-step-text">
        {{ status === 'Haram' ? $t('scanIngredients.nextStep.haramAction') : $t('scanIngredients.nextStep.syubhahAction') }}
      </p>
    </div>
    <ion-button
        v-if="article"
        expand="block"
        fill="outline"
        color="carrot"
        size="small"
        class="next-step-button"
        @click="openArticle"
    >
      {{ $t('scanIngredients.nextStep.readAbout', { name: article.title }) }}
    </ion-button>
  </div>
</template>

<script lang="ts">
import { fetchIngredientArticles, type IngredientArticleListItem } from '@/composables/useIngredientArticles'

// One small read per app session, shared by every scan result
let articlesPromise: Promise<IngredientArticleListItem[]> | null = null
function loadArticles() {
  if (!articlesPromise) {
    articlesPromise = fetchIngredientArticles().catch(() => {
      articlesPromise = null
      return []
    })
  }
  return articlesPromise
}
</script>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { IonButton } from '@ionic/vue'
import { useI18n } from 'vue-i18n'
import { extractIonColor } from '@/utils/ingredientHelpers'
import type { IngredientHighlight } from '@/types/Ingredient'

const props = defineProps<{
  status: string
  /** Flagged ingredients of this scan. Pass none when the rating does not come from it. */
  highlights?: IngredientHighlight[]
}>()

const router = useRouter()
const { t } = useI18n()
const articles = ref<IngredientArticleListItem[]>([])

const show = computed(() =>
  (props.status === 'Haram' || props.status === 'Syubhah') && (props.highlights?.length ?? 0) > 0)

// Same rule as the verdict band: only ingredients of the verdict's own severity
const flaggedNames = computed(() => {
  const color = props.status === 'Haram' ? 'danger' : 'warning'
  return [...new Set((props.highlights ?? [])
      .filter((h) => extractIonColor(h.color) === color)
      .map((h) => h.keyword || h.keyword_zh || '')
      .filter(Boolean))]
})

const article = computed(() => {
  const wanted = flaggedNames.value.map((n) => n.toLowerCase())
  for (const name of wanted) {
    const hit = articles.value.find((a) => (a.highlight_keyword || '').toLowerCase() === name)
    if (hit) return hit
  }
  return null
})

const reasonText = computed(() =>
  article.value?.summary
    || t('scanIngredients.nextStep.generic', { names: flaggedNames.value.slice(0, 3).join(', ') }))

watch(show, async (visible) => {
  if (visible && !articles.value.length) articles.value = await loadArticles()
}, { immediate: true })

function openArticle() {
  if (article.value) router.push(`/profile/ingredient-encyclopedia/${article.value.slug}`)
}
</script>

<style scoped>
.next-step {
  margin: 0 0 14px;
  padding: 4px 14px 12px;
  border: 1px solid var(--ion-border-color, rgba(0, 0, 0, 0.07));
  border-radius: var(--radius-lg, 16px);
}

.next-step-block {
  padding-top: 10px;
}

.next-step-label {
  margin: 0;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--ion-color-medium);
}

.next-step-text {
  margin: 2px 0 0;
  font-size: 14px;
  line-height: 1.45;
}

.next-step-button {
  margin: 12px 0 0;
}
</style>
