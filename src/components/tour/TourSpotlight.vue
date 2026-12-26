<template>
  <!-- One step of the first-scan tour: the screen is dimmed except around the element found by
       `selector`, and a small bubble says what to do. The dim panels block taps; the hole does
       not, so the real button still works. -->
  <Teleport to="body">
    <div v-if="rect" class="tour-root" role="dialog" aria-modal="false" :aria-label="title">
      <div class="tour-dim" :style="{ top: 0, left: 0, right: 0, height: rect.top + 'px' }" />
      <div class="tour-dim" :style="{ top: rect.top + rect.height + 'px', left: 0, right: 0, bottom: 0 }" />
      <div class="tour-dim" :style="{ top: rect.top + 'px', left: 0, width: rect.left + 'px', height: rect.height + 'px' }" />
      <div class="tour-dim" :style="{ top: rect.top + 'px', left: rect.left + rect.width + 'px', right: 0, height: rect.height + 'px' }" />
      <div
          class="tour-ring"
          :style="{
            top: rect.top + 'px', left: rect.left + 'px', width: rect.width + 'px', height: rect.height + 'px',
            '--pulse-x': 1 + (2 * PULSE_PX) / rect.width, '--pulse-y': 1 + (2 * PULSE_PX) / rect.height,
          }"
      />
      <div ref="bubbleEl" class="tour-bubble" :style="{ top: pos.top + 'px', left: pos.left + 'px' }">
        <p class="tour-step">{{ stepLabel }}</p>
        <h3 class="tour-title">{{ title }}</h3>
        <p v-for="line in lines" :key="line" class="tour-body">{{ line }}</p>
        <div class="tour-actions">
          <button type="button" class="tour-skip" data-tour-skip @click="emit('skip')">{{ skipLabel }}</button>
          <button type="button" class="tour-next" data-tour-next @click="emit('next')">{{ nextLabel }}</button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { placeBubble, type Box } from '@/utils/tourPlacement'

const props = defineProps<{
  /** CSS selector of the element to point at, e.g. `[data-tour="home-scan"]` */
  selector: string
  title: string
  body: string | string[]
  stepLabel: string
  nextLabel: string
  skipLabel: string
}>()

const emit = defineEmits<{
  next: []
  skip: []
  /** The element to point at never appeared: nothing was shown, the screen should do nothing */
  missing: []
  'target-tap': []
}>()

const PAD = 6
const PULSE_PX = 14 // how far the pulse travels out from the ring, on every side
const FIND_EVERY_MS = 100
const FIND_ATTEMPTS = 6 // about 600 ms, then the step is skipped forward

const rect = ref<Box | null>(null)
const pos = ref<{ top: number; left: number }>({ top: 0, left: 0 })
const bubbleEl = ref<HTMLElement | null>(null)
const lines = computed(() => (Array.isArray(props.body) ? props.body : [props.body]))

let target: HTMLElement | null = null
let observer: ResizeObserver | null = null
let findTimer: ReturnType<typeof setTimeout> | undefined
const settleTimers: ReturnType<typeof setTimeout>[] = []

function measure() {
  if (!target) return
  const r = target.getBoundingClientRect()
  const box: Box = { top: r.top - PAD, left: r.left - PAD, width: r.width + PAD * 2, height: r.height + PAD * 2 }
  rect.value = box
  const b = bubbleEl.value
  const placed = placeBubble(
      box,
      { width: window.innerWidth, height: window.innerHeight },
      { width: b?.offsetWidth || 280, height: b?.offsetHeight || 150 },
  )
  pos.value = { top: placed.top, left: placed.left }
}

function onTargetTap() {
  emit('target-tap')
}

function attach(el: HTMLElement) {
  target = el
  // A low button (the carousel above it can push it off a small screen) must be visible to point at
  el.scrollIntoView?.({ block: 'center', behavior: 'instant' })
  el.addEventListener('click', onTargetTap)
  if (typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(measure)
    observer.observe(el)
  }
  window.addEventListener('resize', measure)
  window.visualViewport?.addEventListener('resize', measure)
  measure()
  // The bubble's real size is known after it renders; the page may also still be sliding in
  void nextTick(measure)
  settleTimers.push(setTimeout(measure, 150), setTimeout(measure, 450))
}

function find(attempt = 0) {
  const el = document.querySelector<HTMLElement>(props.selector)
  if (el) {
    attach(el)
    return
  }
  if (attempt >= FIND_ATTEMPTS) {
    // Nothing to point at (for example the method picker is not shown): move on quietly
    emit('missing')
    return
  }
  findTimer = setTimeout(() => find(attempt + 1), FIND_EVERY_MS)
}

// Android hardware back counts as Skip, so the overlay can never trap anyone
function onIonBack(ev: Event) {
  const detail = (ev as CustomEvent<{ register?: (priority: number, handler: () => void) => void }>).detail
  detail?.register?.(101, () => emit('skip'))
}

onMounted(() => {
  document.addEventListener('ionBackButton', onIonBack)
  find()
})

onBeforeUnmount(() => {
  document.removeEventListener('ionBackButton', onIonBack)
  window.removeEventListener('resize', measure)
  window.visualViewport?.removeEventListener('resize', measure)
  target?.removeEventListener('click', onTargetTap)
  observer?.disconnect()
  if (findTimer) clearTimeout(findTimer)
  settleTimers.forEach(clearTimeout)
})
</script>

<style scoped>
.tour-root {
  position: fixed;
  inset: 0;
  z-index: 20000;
  pointer-events: none;
}

.tour-dim {
  position: absolute;
  background: rgba(0, 0, 0, 0.62);
  pointer-events: auto;
}

.tour-ring {
  position: absolute;
  box-sizing: border-box;
  border: 2px solid #e67e22;
  border-radius: 16px;
  pointer-events: none;
}

/* The pulse only changes transform and opacity, so the phone moves a ready-made layer. An animated
   box-shadow repaints the dimmed screen on every frame for as long as the tour is open. */
.tour-ring::after {
  content: '';
  position: absolute;
  inset: -2px;
  box-sizing: border-box;
  border: 4px solid rgba(230, 126, 34, 0.75);
  border-radius: inherit;
  animation: tour-pulse 1.6s ease-out infinite;
}

.tour-bubble {
  position: absolute;
  box-sizing: border-box;
  width: min(280px, calc(100vw - 16px));
  padding: 14px 16px 12px;
  border-radius: 16px;
  background: var(--ion-card-background, #fff);
  color: var(--ion-text-color, #111);
  text-align: start;
  box-shadow: 0 6px 24px rgba(0, 0, 0, 0.25);
  pointer-events: auto;
}

.tour-step {
  margin: 0;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: #c96718;
}

.tour-title {
  margin: 4px 0 4px;
  font-size: 17px;
  font-weight: 700;
}

.tour-body {
  margin: 2px 0 0;
  font-size: 14px;
  line-height: 1.45;
}

.tour-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 12px;
}

.tour-skip {
  padding: 8px 4px;
  border: 0;
  background: none;
  font-size: 14px;
  color: var(--ion-color-medium, #666);
}

.tour-next {
  padding: 8px 18px;
  border: 0;
  border-radius: 999px;
  background: #e67e22;
  color: #000;
  font-size: 14px;
  font-weight: 700;
}

@keyframes tour-pulse {
  0% { transform: scale(1); opacity: 1; }
  100% { transform: scale(var(--pulse-x, 1.1), var(--pulse-y, 1.1)); opacity: 0; }
}

@media (prefers-reduced-motion: reduce) {
  .tour-ring::after { animation: none; opacity: 0; }
}
</style>
