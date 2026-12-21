<template>
  <!-- One tour step on one screen. The screen supplies the step, the element to point at and
       whether it is ready (nothing covers it); this shows the translated bubble and keeps the
       stored tour state and the activity log up to date. `next` fires only for the Next button:
       a tap on the real button is the screen's own handler, not ours. -->
  <TourSpotlight
      v-if="visible"
      :selector="selector"
      :title="t(title)"
      :body="bodyLines"
      :step-label="t('tour.stepLabel', { n })"
      :next-label="last ? t('tour.gotIt') : t('tour.next')"
      :skip-label="t('tour.skip')"
      @next="onNext"
      @skip="skip"
      @missing="next"
      @target-tap="targetTapped"
  />
</template>

<script setup lang="ts">
import { computed, toRef } from 'vue'
import { useI18n } from 'vue-i18n'
import TourSpotlight from '@/components/tour/TourSpotlight.vue'
import { useTourStep } from '@/composables/useTourStep'
import type { TourStep } from '@/utils/tourState'

const props = defineProps<{
  step: TourStep
  /** The screen is showing, its target is on it, and no sheet covers it */
  ready: boolean
  selector: string
  /** 1-based number shown in "Step n of 3" */
  n: number
  /** i18n key */
  title: string
  /** i18n key, or several keys shown as separate lines */
  body: string | string[]
  /** The final step reads "Got it" instead of "Next" */
  last?: boolean
}>()

const emit = defineEmits<{ next: [] }>()

const { t } = useI18n()
const { visible, next, skip, targetTapped } = useTourStep(props.step, { ready: toRef(props, 'ready') })

const bodyLines = computed(() => (Array.isArray(props.body) ? props.body : [props.body]).map((k) => t(k)))

function onNext() {
  next()
  emit('next')
}
</script>
