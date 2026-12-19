<template>
  <!-- A tab's first-open tutorial: shows the current step of `tab` as a spotlight bubble when the
       screen is `ready`. The screen supplies the steps (what to point at and the i18n keys); this
       keeps the stored progress and the activity log up to date. `next` fires only for the Next
       button: a tap on the real button is the screen's own handler, not ours. -->
  <TourSpotlight
      v-if="index !== null && current"
      :key="`${tab}-${index}`"
      :selector="current.selector"
      :title="t(current.title)"
      :body="lines"
      :step-label="t('tour.stepOf', { n: index + 1, total })"
      :next-label="isLast ? t('tour.gotIt') : t('tour.next')"
      :skip-label="t('tour.skip')"
      @next="next"
      @skip="skip"
      @missing="advance('tab_tour_missing')"
      @target-tap="advance('tab_tour_tapped_target')"
  />
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import TourSpotlight from '@/components/tour/TourSpotlight.vue'
import { currentUser } from '@/composables/userProfile'
import { ActivityLogService } from '@/services/ActivityLogService'
import { getFirstOpenAt } from '@/utils/firstOpen'
import {
  TAB_TOUR_STEP_COUNT,
  advanceTabTour,
  skipTabTour,
  tabStepToShow,
  type TabId,
} from '@/utils/tabTourState'

export interface TabTourStepDef {
  /** CSS selector of the element to point at, e.g. `[data-tour="search-bar"]` */
  selector: string
  /** i18n key */
  title: string
  /** i18n key, or several keys shown as separate lines */
  body: string | string[]
}

const props = defineProps<{
  tab: TabId
  /** One entry per step, in order; the length must equal TAB_TOUR_STEP_COUNT[tab] */
  steps: TabTourStepDef[]
  /** The tab is on screen, its targets are on it, and nothing covers them */
  ready: boolean
}>()

const { t } = useI18n()
const total = TAB_TOUR_STEP_COUNT[props.tab]

// Bumped after every state change so `index` re-reads localStorage
const version = ref(0)

const index = computed<number | null>(() => {
  void version.value
  return tabStepToShow(props.tab, {
    ready: props.ready,
    firstOpenAt: getFirstOpenAt(),
    hasUser: !!currentUser.value,
    userCreatedAt: currentUser.value?.created_at,
  })
})

const current = computed(() => (index.value === null ? null : props.steps[index.value] ?? null))
const isLast = computed(() => index.value === total - 1)
const lines = computed(() => {
  const body = current.value?.body ?? []
  return (Array.isArray(body) ? body : [body]).map((k) => t(k))
})

// One "shown" event per step per visit
let shownLogged = -1
watch(
  index,
  (i) => {
    if (i !== null && i !== shownLogged) {
      shownLogged = i
      void ActivityLogService.log('tab_tour_step_shown', { tab: props.tab, step: i })
    }
  },
  { immediate: true },
)

function advance(event: string) {
  const i = index.value
  if (i === null) return
  void ActivityLogService.log(event, { tab: props.tab, step: i })
  advanceTabTour(props.tab, i)
  version.value++
}

function next() {
  advance('tab_tour_next')
}

function skip() {
  void ActivityLogService.log('tab_tour_skipped', { tab: props.tab, step: index.value })
  skipTabTour(props.tab)
  version.value++
}
</script>
