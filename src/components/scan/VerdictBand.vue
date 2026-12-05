<template>
  <!-- The verdict as a full-width band across the top of the results sheet, so it
       cannot be missed. Icon and word as well as colour. -->
  <div
      class="verdict-band"
      data-tour="verdict-band"
      :class="{ flush }"
      :style="{ background: `var(--ion-color-${style.color})`, color: `var(--ion-color-${style.color}-contrast)` }"
  >
    <!-- Drawn here (not ionicons) so each part can move. Keyed to replay on a new verdict. -->
    <svg
        v-if="style.motion"
        :key="status"
        class="verdict-band-icon"
        :class="style.motion"
        :style="{ '--mark': `var(--ion-color-${style.color})` }"
        viewBox="0 0 48 48"
        aria-hidden="true"
    >
      <circle class="pulse" cx="24" cy="24" r="20" />
      <g class="badge">
        <circle class="disc" cx="24" cy="24" r="20" />
        <path v-if="style.motion === 'check'" class="stroke" pathLength="1" d="M14 25l7 7 13-15" />
        <template v-else-if="style.motion === 'caution'">
          <path class="stroke" pathLength="1" d="M24 13v14" />
          <path class="stroke second" pathLength="1" d="M24 35v.1" />
        </template>
        <template v-else>
          <path class="stroke" pathLength="1" d="M16 16l16 16" />
          <path class="stroke second" pathLength="1" d="M32 16L16 32" />
        </template>
      </g>
    </svg>
    <div class="verdict-band-text">
      <strong class="verdict-band-label">{{ $t(`search.status.${status}`, status) }}</strong>
      <span v-if="reason" class="verdict-band-reason">{{ reason }}</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { extractIonColor } from '@/utils/ingredientHelpers'
import type { IngredientHighlight } from '@/types/Ingredient'

const props = defineProps<{
  status: string
  /** Flagged ingredients that explain the verdict. Pass none when the rating does
   *  not come from this scan (a database match that disagrees with it). */
  highlights?: IngredientHighlight[]
  /** No photo above: don't pull the band up to the sheet's edge */
  flush?: boolean
}>()

const STYLES: Record<string, { color: string; motion?: 'check' | 'caution' | 'danger' }> = {
  Halal: { color: 'success', motion: 'check' },
  'Muslim-friendly': { color: 'primary', motion: 'check' },
  Syubhah: { color: 'warning', motion: 'caution' },
  Haram: { color: 'danger', motion: 'danger' },
}
const style = computed(() => STYLES[props.status] ?? { color: 'medium' })

const SHOWN = 2
// Only the ingredients of the verdict's own severity: they are the "why"
const reason = computed(() => {
  if (props.status !== 'Haram' && props.status !== 'Syubhah') return ''
  const names = [...new Set((props.highlights ?? [])
      .filter((h) => extractIonColor(h.color) === style.value.color)
      .map((h) => h.keyword || h.keyword_zh || '')
      .filter(Boolean))]
  const more = names.length - SHOWN
  return names.slice(0, SHOWN).join(', ') + (more > 0 ? ` +${more}` : '')
})
</script>

<style scoped>
.verdict-band {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  /* Cancels the sheet's 20px 16px padding */
  margin: -20px -16px 14px;
  padding: 14px 16px;
  border-radius: var(--radius-xl, 24px) var(--radius-xl, 24px) 0 0;
  text-align: left;
}

.verdict-band.flush {
  margin-top: 0;
}

.verdict-band-icon {
  /* Starts as the verdict transition clears, so the movement is seen */
  --delay: 0.8s;
  flex: none;
  width: 44px;
  height: 44px;
  overflow: visible;
}

.badge,
.pulse {
  transform-origin: 24px 24px;
}

.disc {
  fill: currentColor;
}

.pulse {
  fill: currentColor;
  opacity: 0;
}

.stroke {
  fill: none;
  stroke: var(--mark);
  stroke-width: 5;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-dasharray: 1 2;
  animation: draw 0.3s ease-out calc(var(--delay) + 0.2s) both;
}

.stroke.second {
  animation-delay: calc(var(--delay) + 0.4s);
}

/* Muslim-friendly / Halal: the badge pops, then the tick is drawn */
.check .badge {
  animation: pop 0.4s cubic-bezier(0.34, 1.56, 0.64, 1) var(--delay) both;
}

/* Syubhah: a slow side-to-side tilt, like "hold on" */
.caution .badge {
  animation: tilt 1s ease-in-out calc(var(--delay) + 0.5s) 2;
}

/* Haram: a quick shake with two warning pulses */
.danger .badge {
  animation: shake 0.5s ease-in-out calc(var(--delay) + 0.65s);
}

.danger .pulse {
  animation: pulse 0.8s ease-out calc(var(--delay) + 0.65s) 2;
}

@keyframes draw {
  from { stroke-dashoffset: 1; opacity: 0; }
  1% { opacity: 1; }
  to { stroke-dashoffset: 0; opacity: 1; }
}

@keyframes pop {
  from { transform: scale(0.4); }
  to { transform: scale(1); }
}

@keyframes tilt {
  0%, 100% { transform: rotate(0); }
  25% { transform: rotate(-14deg); }
  75% { transform: rotate(14deg); }
}

@keyframes shake {
  0%, 100% { transform: translateX(0); }
  20%, 60% { transform: translateX(-4px); }
  40%, 80% { transform: translateX(4px); }
}

@keyframes pulse {
  from { transform: scale(1); opacity: 0.55; }
  to { transform: scale(1.7); opacity: 0; }
}

@media (prefers-reduced-motion: reduce) {
  .verdict-band-icon * { animation: none !important; }
}

.verdict-band-text {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.verdict-band-label {
  font-size: 24px;
  font-weight: 800;
  line-height: 1.15;
  text-transform: uppercase;
}

.verdict-band-reason {
  overflow: hidden;
  font-size: 13px;
  font-weight: 600;
  white-space: nowrap;
  text-overflow: ellipsis;
}
</style>
