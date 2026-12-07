<template>
  <div
      class="qc"
      :class="{ aligned, manual, ready: hasHeading, near }"
      role="img"
      :aria-label="ariaLabel"
  >
    <svg
        ref="svgEl"
        class="qc-svg"
        viewBox="-30 -30 420 420"
        @pointerdown="onPointerDown"
        @pointermove="onPointerMove"
        @pointerup="onPointerUp"
        @pointercancel="onPointerUp"
    >
      <defs>
        <linearGradient id="qc-needle" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0%" stop-color="var(--ion-color-carrot-tint)" stop-opacity="0" />
          <stop offset="100%" stop-color="var(--ion-color-carrot)" />
        </linearGradient>
        <filter id="qc-glow" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="6" result="b" />
          <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
      </defs>

      <!-- Alignment ripples (fixed frame) -->
      <g class="ripples" aria-hidden="true">
        <circle cx="180" cy="180" r="150" />
        <circle cx="180" cy="180" r="150" />
        <circle cx="180" cy="180" r="150" />
      </g>

      <!-- Face -->
      <circle cx="180" cy="180" r="160" class="bezel" />
      <circle cx="180" cy="180" r="150" class="face" />
      <circle cx="180" cy="180" r="62" class="face-inner" />

      <!-- Sweep arc from where you point to the Qibla (fixed frame, updated per frame) -->
      <path ref="arcEl" class="sweep" d="" />

      <!-- Rotating dial -->
      <g ref="dialEl" class="dial">
        <g class="ticks">
          <line
              v-for="t in ticks"
              :key="t.deg"
              :x1="180" :y1="t.major ? 34 : 38"
              :x2="180" :y2="t.major ? 50 : 44"
              :class="['tick', { major: t.major, north: t.deg === 0 }]"
              :style="{ transform: `rotate(${t.deg}deg)`, transitionDelay: `${t.deg * 1.2}ms` }"
          />
        </g>

        <!-- Labels stay upright: each is counter-rotated per frame -->
        <g
            v-for="(l, i) in labels"
            :key="l.text"
            :ref="el => setLabelRef(el, i)"
            class="label-wrap"
        >
          <text
              :x="l.x" :y="l.y"
              :class="['label', l.kind, { north: l.text === 'N' }]"
              text-anchor="middle"
              dominant-baseline="central"
          >{{ l.text }}</text>
        </g>

        <!-- Qibla needle + Kaaba marker on the dial at the Qibla bearing -->
        <g v-if="qibla != null" class="qibla-arm" :style="{ transform: `rotate(${qibla}deg)` }">
          <path class="needle" d="M180 180 L174 120 L180 64 L186 120 Z" />
          <circle cx="180" cy="180" r="9" class="hub" />
        </g>

        <g
            v-if="qibla != null"
            ref="kaabaEl"
            class="kaaba-wrap"
        >
          <g class="kaaba">
            <circle r="21" class="kaaba-halo" />
            <rect x="-11" y="-11" width="22" height="22" rx="2.5" class="kaaba-body" />
            <rect x="-11" y="-5.5" width="22" height="3.2" class="kaaba-band" />
            <rect x="2" y="2" width="5" height="9" rx="1" class="kaaba-door" />
          </g>
        </g>

        <g v-if="sunVisible" ref="sunEl" class="sun-wrap">
          <g class="sun">
            <circle r="7" class="sun-core" />
            <g class="sun-rays">
              <line v-for="r in 8" :key="r" x1="0" y1="-10" x2="0" y2="-13" :style="{ transform: `rotate(${r * 45}deg)` }" />
            </g>
          </g>
        </g>
      </g>

      <!-- Fixed lubber mark: where the phone points -->
      <path class="lubber" d="M180 2 L171 20 L189 20 Z" />

      <!-- Spirit level -->
      <g class="level" aria-hidden="true">
        <circle cx="180" cy="180" r="30" class="level-ring" />
        <circle cx="180" cy="180" r="7" class="level-target" />
        <circle ref="bubbleEl" cx="180" cy="180" r="6" class="bubble" />
      </g>
    </svg>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { angleDiff } from '@/utils/qibla/geodesy'
import type { Tilt } from '@/utils/qibla/heading'

const props = defineProps<{
  /** True-north Qibla bearing. */
  qibla: number | null
  /** Called every animation frame: current true heading (NaN when unknown). */
  readHeading: () => number
  /** Called every animation frame for the level; omit to hide motion. */
  readTilt?: () => Tilt | null
  sunAzimuth?: number | null
  aligned?: boolean
  /** Manual mode: user drags the dial (no compass). */
  manual?: boolean
  ariaLabel?: string
}>()

const emit = defineEmits<{ (e: 'rotate', deltaDeg: number): void }>()

const CX = 180
const CY = 180
const OUTER_R = 172

const ticks = Array.from({ length: 72 }, (_, i) => ({ deg: i * 5, major: i % 6 === 0 }))

type LabelKind = 'cardinal' | 'degree'
const labels = (() => {
  const out: Array<{ text: string; deg: number; x: number; y: number; kind: LabelKind }> = []
  const card: Record<number, string> = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }
  for (let d = 0; d < 360; d += 30) {
    const isCard = d in card
    const r = isCard ? 100 : 108
    const rad = (d * Math.PI) / 180
    out.push({
      text: isCard ? card[d] : String(d),
      deg: d,
      x: CX + r * Math.sin(rad),
      y: CY - r * Math.cos(rad),
      kind: isCard ? 'cardinal' : 'degree',
    })
  }
  return out
})()

const svgEl = ref<SVGSVGElement | null>(null)
const dialEl = ref<SVGGElement | null>(null)
const arcEl = ref<SVGPathElement | null>(null)
const kaabaEl = ref<SVGGElement | null>(null)
const sunEl = ref<SVGGElement | null>(null)
const bubbleEl = ref<SVGCircleElement | null>(null)
const labelEls: (SVGGElement | null)[] = []
function setLabelRef(el: unknown, i: number) {
  labelEls[i] = (el as SVGGElement) ?? null
}

const hasHeading = ref(false)
const near = ref(false)
const sunVisible = computed(() => props.sunAzimuth != null)

/* ---------------- spring animation ---------------- */

// Slightly under-damped: a real needle settles with a tiny, natural overshoot.
const STIFFNESS = 70
const DAMPING = 2 * Math.sqrt(STIFFNESS) * 0.82

let angle = 0 // displayed heading, unwrapped
let velocity = 0
let started = false
let raf = 0
let lastT = 0
let bubbleX = 0
let bubbleY = 0

function polar(r: number, deg: number) {
  const rad = (deg * Math.PI) / 180
  return { x: CX + r * Math.sin(rad), y: CY - r * Math.cos(rad) }
}

function frame(t: number) {
  raf = requestAnimationFrame(frame)
  const dt = Math.min(0.05, lastT ? (t - lastT) / 1000 : 0.016)
  lastT = t

  const h = props.readHeading()
  if (!Number.isNaN(h)) {
    if (!started) {
      // First reading: sweep in from north for a satisfying entrance
      angle = 0
      velocity = 0
      started = true
      hasHeading.value = true
    }
    const target = angle + angleDiff(((angle % 360) + 360) % 360, h)
    const accel = STIFFNESS * (target - angle) - DAMPING * velocity
    velocity += accel * dt
    angle += velocity * dt
  }

  const a = started ? angle : 0
  dialEl.value?.setAttribute('transform', `rotate(${-a} ${CX} ${CY})`)

  // Keep labels upright
  for (let i = 0; i < labels.length; i++) {
    const el = labelEls[i]
    if (el) el.setAttribute('transform', `rotate(${a} ${labels[i].x} ${labels[i].y})`)
  }

  // Outer markers: positioned on the dial, kept upright
  if (props.qibla != null && kaabaEl.value) {
    const p = polar(OUTER_R, props.qibla)
    kaabaEl.value.setAttribute('transform', `translate(${p.x} ${p.y}) rotate(${a})`)
  }
  if (props.sunAzimuth != null && sunEl.value) {
    const p = polar(OUTER_R, props.sunAzimuth)
    sunEl.value.setAttribute('transform', `translate(${p.x} ${p.y}) rotate(${a})`)
  }

  // Sweep arc from the lubber mark (top) to the Kaaba
  if (arcEl.value) {
    if (props.qibla != null && started) {
      const rel = angleDiff(((a % 360) + 360) % 360, props.qibla)
      near.value = Math.abs(rel) < 20
      if (Math.abs(rel) < 0.5) {
        arcEl.value.setAttribute('d', '')
      } else {
        const r = 155
        const s = polar(r, 0)
        const e = polar(r, rel)
        const large = Math.abs(rel) > 180 ? 1 : 0
        const sweep = rel > 0 ? 1 : 0
        arcEl.value.setAttribute('d', `M${s.x} ${s.y} A${r} ${r} 0 ${large} ${sweep} ${e.x} ${e.y}`)
      }
    } else {
      arcEl.value.setAttribute('d', '')
    }
  }

  // Spirit level bubble (eased)
  const tilt = props.readTilt?.()
  if (bubbleEl.value) {
    const tx = tilt ? Math.max(-1, Math.min(1, tilt.bubbleX * 2.2)) * 22 : 0
    const ty = tilt ? Math.max(-1, Math.min(1, tilt.bubbleY * 2.2)) * 22 : 0
    bubbleX += (tx - bubbleX) * Math.min(1, dt * 12)
    bubbleY += (ty - bubbleY) * Math.min(1, dt * 12)
    bubbleEl.value.setAttribute('cx', String(CX + bubbleX))
    bubbleEl.value.setAttribute('cy', String(CY + bubbleY))
  }
}

onMounted(() => {
  raf = requestAnimationFrame(frame)
})
onBeforeUnmount(() => cancelAnimationFrame(raf))

/* ---------------- manual drag (no compass) ---------------- */

let dragging = false
let lastPointerAngle = 0

function pointerAngle(e: PointerEvent) {
  const box = svgEl.value!.getBoundingClientRect()
  const x = e.clientX - (box.left + box.width / 2)
  const y = e.clientY - (box.top + box.height / 2)
  return (Math.atan2(x, -y) * 180) / Math.PI
}

function onPointerDown(e: PointerEvent) {
  if (!props.manual || !svgEl.value) return
  dragging = true
  lastPointerAngle = pointerAngle(e)
  svgEl.value.setPointerCapture(e.pointerId)
}
function onPointerMove(e: PointerEvent) {
  if (!dragging) return
  const now = pointerAngle(e)
  const d = angleDiff(lastPointerAngle, now)
  lastPointerAngle = now
  // Dragging the dial clockwise means the phone "points" further anticlockwise
  emit('rotate', -d)
}
function onPointerUp(e: PointerEvent) {
  if (!dragging) return
  dragging = false
  svgEl.value?.releasePointerCapture(e.pointerId)
}

</script>

<style scoped>
.qc {
  width: var(--qc-size, min(84vw, 340px));
  aspect-ratio: 1;
  position: relative;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
  animation: qc-enter 0.7s cubic-bezier(0.2, 0.9, 0.25, 1.15) both;
}

.qc-svg {
  width: 100%;
  height: 100%;
  overflow: visible;
}

.qc.manual .qc-svg { cursor: grab; }
.qc.manual .qc-svg:active { cursor: grabbing; }

@keyframes qc-enter {
  from { opacity: 0; transform: scale(0.86) rotate(-8deg); }
  to { opacity: 1; transform: none; }
}

/* ---------- face ---------- */
.bezel {
  fill: var(--card-bg);
  stroke: var(--card-border);
  stroke-width: 1;
  transition: stroke 0.35s ease, stroke-width 0.35s ease;
}
.face { fill: var(--card-bg); stroke: rgba(var(--ion-color-carrot-rgb), 0.18); stroke-width: 1; }
.face-inner { fill: rgba(var(--ion-color-carrot-rgb), 0.04); stroke: var(--card-border); stroke-width: 1; }

.qc.aligned .bezel {
  stroke: var(--ion-color-carrot);
  stroke-width: 3;
  filter: url(#qc-glow);
}

/* ---------- ticks ---------- */
.tick {
  stroke: var(--ion-color-medium);
  stroke-opacity: 0.45;
  stroke-width: 1.4;
  stroke-linecap: round;
  transform-origin: 180px 180px;
  transform-box: view-box;
}
.tick.major { stroke-opacity: 0.85; stroke-width: 2.2; stroke: var(--ion-text-color, #111); }
.tick.north { stroke: var(--ion-color-carrot); stroke-width: 3.2; stroke-opacity: 1; }

/* Ticks fade in clockwise on first reading */
.qc:not(.ready) .tick { opacity: 0.25; }
.qc .tick { transition: opacity 0.5s ease; }

/* ---------- labels ---------- */
.label {
  fill: var(--ion-text-color, #111);
  font-family: inherit;
  user-select: none;
}
.label.cardinal { font-size: 22px; font-weight: 800; }
.label.degree { font-size: 11px; font-weight: 600; fill: var(--ion-color-medium); }
.label.north { fill: var(--ion-color-carrot); }

/* ---------- sweep arc ---------- */
.sweep {
  fill: none;
  stroke: var(--ion-color-carrot);
  stroke-width: 6;
  stroke-linecap: round;
  stroke-opacity: 0.35;
  transition: stroke-opacity 0.3s ease;
}
.qc.near .sweep { stroke-opacity: 0.75; }

/* ---------- needle ---------- */
.needle {
  fill: url(#qc-needle);
  stroke: var(--ion-color-carrot);
  stroke-width: 1;
  stroke-linejoin: round;
  transition: filter 0.3s ease;
}
.qc.aligned .needle { filter: url(#qc-glow); }
.hub { fill: var(--ion-color-carrot); stroke: var(--card-bg); stroke-width: 3; }

.qibla-arm {
  transform-origin: 180px 180px;
  transform-box: view-box;
  animation: arm-in 0.9s 0.25s cubic-bezier(0.2, 0.9, 0.3, 1.2) both;
}
@keyframes arm-in {
  from { opacity: 0; }
  to { opacity: 1; }
}

/* ---------- Kaaba ---------- */
.kaaba { transition: transform 0.35s cubic-bezier(0.3, 1.6, 0.5, 1); }
.qc.aligned .kaaba { transform: scale(1.28); }
.kaaba-halo {
  fill: var(--card-bg);
  stroke: var(--ion-color-carrot);
  stroke-width: 2;
}
.qc.aligned .kaaba-halo {
  fill: rgba(var(--ion-color-carrot-rgb), 0.16);
  animation: halo 1.6s ease-in-out infinite;
}
@keyframes halo {
  0%, 100% { stroke-width: 2; }
  50% { stroke-width: 4; }
}
.kaaba-body { fill: #141414; stroke: var(--ion-color-medium); stroke-width: 1.2; }
.kaaba-band { fill: var(--ion-color-carrot-tint); }
.kaaba-door { fill: var(--ion-color-carrot-shade); opacity: 0.9; }

/* ---------- sun ---------- */
.sun-core { fill: var(--ion-color-carrot-tint); stroke: var(--card-bg); stroke-width: 1.5; }
.sun-rays line { stroke: var(--ion-color-carrot-tint); stroke-width: 2; stroke-linecap: round; transform-origin: 0 0; }
.sun-rays { animation: spin 18s linear infinite; transform-origin: 0 0; }
@keyframes spin { to { transform: rotate(360deg); } }

/* ---------- lubber ---------- */
.lubber {
  fill: var(--ion-text-color, #111);
  transition: fill 0.3s ease, transform 0.35s cubic-bezier(0.3, 1.6, 0.5, 1);
  transform-origin: 180px 12px;
  transform-box: view-box;
}
.qc.aligned .lubber { fill: var(--ion-color-carrot); transform: scale(1.25); }

/* ---------- level ---------- */
.level-ring { fill: var(--card-bg); stroke: var(--card-border); stroke-width: 1.5; }
.level-target { fill: none; stroke: var(--ion-color-medium); stroke-opacity: 0.5; stroke-width: 1; stroke-dasharray: 2 2; }
.bubble { fill: rgba(var(--ion-color-carrot-rgb), 0.85); }
.qc.manual .level { opacity: 0; }

/* ---------- ripples when aligned ---------- */
.ripples circle {
  fill: none;
  stroke: var(--ion-color-carrot);
  stroke-width: 2;
  opacity: 0;
  transform-origin: 180px 180px;
  transform-box: view-box;
}
.qc.aligned .ripples circle { animation: ripple 2.4s cubic-bezier(0.2, 0.6, 0.35, 1) infinite; }
.qc.aligned .ripples circle:nth-child(2) { animation-delay: 0.8s; }
.qc.aligned .ripples circle:nth-child(3) { animation-delay: 1.6s; }
@keyframes ripple {
  0% { transform: scale(1); opacity: 0.55; }
  100% { transform: scale(1.22); opacity: 0; }
}

@media (prefers-reduced-motion: reduce) {
  .qc, .qibla-arm { animation: none; }
  .qc.aligned .ripples circle, .qc.aligned .kaaba-halo, .sun-rays { animation: none; }
}
</style>
