<template>
  <div class="ar" :class="{ aligned: isAligned, 'no-camera': cameraFailed }">
    <video ref="videoEl" class="ar-video" autoplay playsinline muted />
    <canvas ref="canvasEl" class="ar-canvas" />

    <!-- Top bar -->
    <div class="ar-top">
      <button class="ar-close" :aria-label="$t('qibla.arClose')" @click="emit('close')">
        <ion-icon :icon="closeOutline" />
      </button>
      <span class="ar-title">{{ $t('qibla.arTitle') }}</span>
      <span class="ar-spacer" />
    </div>

    <!-- Bottom HUD -->
    <div class="ar-hud" aria-live="polite">
      <transition name="hud-swap" mode="out-in">
        <div v-if="!hasAttitude" key="wait" class="hud-line">{{ $t('qibla.preparing') }}</div>
        <div v-else-if="isAligned" key="ok" class="hud-line hud-aligned">{{ $t('qibla.facing') }}</div>
        <div v-else-if="upright === false" key="mat" class="hud-line">{{ $t('qibla.arMatHint') }}</div>
        <div v-else-if="turnDeg != null" :key="`t-${turnDir}`" class="hud-line">
          {{ turnDir === 'left' ? $t('qibla.turnLeft', { deg: turnDeg }) : $t('qibla.turnRight', { deg: turnDeg }) }}
        </div>
      </transition>
      <div class="hud-sub">
        {{ $t('qibla.arMakkah') }} · {{ distanceText }}
        <template v-if="cameraFailed"> · {{ $t('qibla.arCameraError') }}</template>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { IonIcon } from '@ionic/vue'
import { closeOutline } from 'ionicons/icons'
import { Haptics, ImpactStyle } from '@capacitor/haptics'
import { angleDiff, normalizeDeg } from '@/utils/qibla/geodesy'
import { currentScreenAngle, headingFromEuler, tiltFromEuler } from '@/utils/qibla/heading'
import type { LiveHeading } from '@/composables/useQiblaCompass'
import type { SunPosition } from '@/utils/qibla/sun'

const props = defineProps<{
  qibla: number
  distanceKm: number | null
  live: LiveHeading
  sun: SunPosition | null
  locale: string
}>()

const emit = defineEmits<{ (e: 'close'): void }>()

const DEG = Math.PI / 180
/** Field of view along the long side of a typical phone main camera. */
const LONG_SIDE_FOV = 65
const EYE_HEIGHT = 1.4 // metres
const ALIGN_ENTER = 3
const ALIGN_EXIT = 5

const videoEl = ref<HTMLVideoElement | null>(null)
const canvasEl = ref<HTMLCanvasElement | null>(null)
const cameraFailed = ref(false)
const hasAttitude = ref(false)
const upright = ref<boolean | null>(null)
const isAligned = ref(false)
const turnDeg = ref<number | null>(null)
const turnDir = ref<'left' | 'right'>('right')

const distanceText = computed(() => props.distanceKm == null ? '–'
  : `${new Intl.NumberFormat(props.locale, { maximumFractionDigits: 0 }).format(props.distanceKm)} km`)

let stream: MediaStream | null = null
let raf = 0
let lastHud = 0
let phase = 0
let lastT = 0
// Smoothed attitude
let sa = NaN, sb = 0, sg = 0

const carrot = () => getComputedStyle(document.documentElement).getPropertyValue('--ion-color-carrot').trim() || '#e67e22'
let CARROT = '#e67e22'

async function startCamera() {
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false,
    })
    if (videoEl.value) {
      videoEl.value.srcObject = stream
      await videoEl.value.play().catch(() => {})
    }
  } catch (err) {
    console.warn('[QiblaAR] camera unavailable', err)
    cameraFailed.value = true
  }
}

function stopCamera() {
  stream?.getTracks().forEach(t => t.stop())
  stream = null
}

/* ---------------- projection ---------------- */

interface Basis { rE: number; rN: number; rU: number; uE: number; uN: number; uU: number; zE: number; zN: number; zU: number }

/** Screen right / screen up / device +z, expressed in East-North-Up. */
function basis(alpha: number, beta: number, gamma: number, screenAngle: number): Basis {
  const ca = Math.cos(alpha * DEG), sA = Math.sin(alpha * DEG)
  const cb = Math.cos(beta * DEG), sB = Math.sin(beta * DEG)
  const cg = Math.cos(gamma * DEG), sG = Math.sin(gamma * DEG)
  const X = [ca * cg - sA * sB * sG, sA * cg + ca * sB * sG, -cb * sG]
  const Y = [-sA * cb, ca * cb, sB]
  const Z = [ca * sG + sA * sB * cg, sA * sG - ca * sB * cg, cb * cg]
  const s = Math.sin(screenAngle * DEG), c = Math.cos(screenAngle * DEG)
  return {
    rE: c * X[0] - s * Y[0], rN: c * X[1] - s * Y[1], rU: c * X[2] - s * Y[2],
    uE: s * X[0] + c * Y[0], uN: s * X[1] + c * Y[1], uU: s * X[2] + c * Y[2],
    zE: Z[0], zN: Z[1], zU: Z[2],
  }
}

interface Pt { x: number; y: number; depth: number }

function project(b: Basis, e: number, n: number, u: number, cx: number, cy: number, f: number): Pt | null {
  const depth = -(b.zE * e + b.zN * n + b.zU * u)
  if (depth <= 0.05) return null
  const vx = b.rE * e + b.rN * n + b.rU * u
  const vy = b.uE * e + b.uN * n + b.uU * u
  return { x: cx + (f * vx) / depth, y: cy - (f * vy) / depth, depth }
}

function focalPx(W: number, H: number): number {
  const v = videoEl.value
  const t = Math.tan((LONG_SIDE_FOV / 2) * DEG)
  if (v && v.videoWidth && v.videoHeight) {
    const fVideo = Math.max(v.videoWidth, v.videoHeight) / 2 / t
    return fVideo * Math.max(W / v.videoWidth, H / v.videoHeight) // object-fit: cover
  }
  return Math.max(W, H) / 2 / t
}

/* ---------------- drawing ---------------- */

function drawKaaba(ctx: CanvasRenderingContext2D, x: number, y: number, scale: number, pulse: number) {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(scale, scale)
  // halo
  ctx.beginPath()
  ctx.arc(0, 0, 30 + pulse * 6, 0, Math.PI * 2)
  ctx.fillStyle = `rgba(230,126,34,${0.18 + pulse * 0.12})`
  ctx.fill()
  ctx.lineWidth = 2.5
  ctx.strokeStyle = CARROT
  ctx.stroke()
  // cube
  ctx.fillStyle = '#141414'
  ctx.strokeStyle = 'rgba(255,255,255,0.5)'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.roundRect(-15, -15, 30, 30, 3)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = '#ea9550'
  ctx.fillRect(-15, -8, 30, 4.5)
  ctx.fillStyle = '#c96718'
  ctx.fillRect(3, 3, 7, 12)
  ctx.restore()
}

function drawArrow(ctx: CanvasRenderingContext2D, x: number, y: number, dir: 1 | -1, t: number) {
  const bounce = Math.sin(t / 180) * 6 * dir
  ctx.save()
  ctx.translate(x + bounce, y)
  ctx.fillStyle = CARROT
  ctx.shadowColor = 'rgba(0,0,0,0.4)'
  ctx.shadowBlur = 8
  ctx.beginPath()
  ctx.moveTo(22 * dir, 0)
  ctx.lineTo(-10 * dir, -22)
  ctx.lineTo(-2 * dir, 0)
  ctx.lineTo(-10 * dir, 22)
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}

/* ---------------- ground drawing (where the phone points) ---------------- */

const NEAR = 0.1 // metres: anything closer to the camera is cut off
// A prayer mat is about 0.7 m x 1.2 m; its long side lies along the Qibla
const MAT_HALF_LENGTH = 0.6
const MAT_HALF_WIDTH = 0.35
const RING_R = 0.85
// How far away on the ground the guide may sit before it is too small to use
const MAX_GROUND_DIST = 4

type Cam = { vx: number; vy: number; depth: number }

/** East/North/Up (metres, camera at the origin) to camera space. */
function toCam(b: Basis, e: number, n: number, u: number): Cam {
  return {
    vx: b.rE * e + b.rN * n + b.rU * u,
    vy: b.uE * e + b.uN * n + b.uU * u,
    depth: -(b.zE * e + b.zN * n + b.zU * u),
  }
}

/**
 * A flat shape on the ground, as screen points. Parts behind the camera are cut
 * off at the near plane (rather than the whole shape vanishing), so the mat and
 * the arrow stay drawn while they run out of the bottom of the picture.
 */
function groundShape(b: Basis, pts: Array<[number, number]>, cx: number, cy: number, f: number): Array<{ x: number; y: number }> {
  const cam = pts.map(([e, n]) => toCam(b, e, n, -EYE_HEIGHT))
  const out: Cam[] = []
  for (let i = 0; i < cam.length; i++) {
    const a = cam[i], c = cam[(i + 1) % cam.length]
    const aIn = a.depth >= NEAR, cIn = c.depth >= NEAR
    if (aIn) out.push(a)
    if (aIn !== cIn) {
      const k = (NEAR - a.depth) / (c.depth - a.depth)
      out.push({ vx: a.vx + (c.vx - a.vx) * k, vy: a.vy + (c.vy - a.vy) * k, depth: NEAR })
    }
  }
  return out.map(p => ({ x: cx + (f * p.vx) / p.depth, y: cy - (f * p.vy) / p.depth }))
}

function tracePath(ctx: CanvasRenderingContext2D, pts: Array<{ x: number; y: number }>) {
  ctx.beginPath()
  pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)))
  ctx.closePath()
}

/**
 * The spot on the ground under the centre of the screen, or null when the
 * phone isn't looking down at the ground. `fade` goes 0 -> 1 as it tilts down.
 */
function groundTarget(b: Basis): { e: number; n: number; fade: number } | null {
  // The camera looks along -z
  const dE = -b.zE, dN = -b.zN, dU = -b.zU
  if (dU > -0.12) return null
  const t = Math.min(-EYE_HEIGHT / dU, MAX_GROUND_DIST / Math.max(1e-6, Math.hypot(dE, dN)))
  const fade = Math.min(1, (-dU - 0.12) / 0.2)
  return { e: dE * t, n: dN * t, fade }
}

/**
 * On the ground where the phone points: a ring, a prayer mat outline turned
 * toward the Qibla, and an arrow on it pointing to Makkah. Pointing the phone
 * at the spot where you want to pray shows how to lay the mat there, whichever
 * way you happen to be facing.
 */
function drawGroundGuide(ctx: CanvasRenderingContext2D, b: Basis, g: { e: number; n: number; fade: number }, dirE: number, dirN: number, cx: number, cy: number, f: number, pulse: number) {
  // Ground point `s` metres along the Qibla and `w` metres to its right of the spot
  const at = (s: number, w: number): [number, number] => [g.e + dirE * s + dirN * w, g.n + dirN * s - dirE * w]
  ctx.save()
  ctx.globalAlpha = g.fade

  const ring: Array<[number, number]> = []
  for (let i = 0; i < 64; i++) {
    const a = (i / 64) * Math.PI * 2
    ring.push([g.e + Math.cos(a) * RING_R, g.n + Math.sin(a) * RING_R])
  }
  const ringPts = groundShape(b, ring, cx, cy, f)
  if (ringPts.length > 2) {
    tracePath(ctx, ringPts)
    ctx.fillStyle = 'rgba(0,0,0,0.18)'
    ctx.fill()
    ctx.lineWidth = 2.5
    ctx.strokeStyle = 'rgba(255,255,255,0.8)'
    ctx.stroke()
  }

  const mat = groundShape(b, [
    at(-MAT_HALF_LENGTH, -MAT_HALF_WIDTH), at(MAT_HALF_LENGTH, -MAT_HALF_WIDTH),
    at(MAT_HALF_LENGTH, MAT_HALF_WIDTH), at(-MAT_HALF_LENGTH, MAT_HALF_WIDTH),
  ], cx, cy, f)
  if (mat.length > 2) {
    tracePath(ctx, mat)
    ctx.fillStyle = `rgba(230,126,34,${0.25 + pulse * 0.15})`
    ctx.fill()
    ctx.setLineDash([10, 8])
    ctx.lineWidth = 2.5
    ctx.strokeStyle = 'rgba(255,255,255,0.95)'
    ctx.stroke()
    ctx.setLineDash([])
  }

  // Runs the length of the mat and past its top edge, toward Makkah
  const arrow = groundShape(b, [
    at(-0.5, -0.07), at(0.35, -0.07), at(0.35, -0.24), at(0.8, 0),
    at(0.35, 0.24), at(0.35, 0.07), at(-0.5, 0.07),
  ], cx, cy, f)
  if (arrow.length > 2) {
    tracePath(ctx, arrow)
    ctx.shadowColor = 'rgba(0,0,0,0.45)'
    ctx.shadowBlur = 10
    ctx.fillStyle = CARROT
    ctx.fill()
    ctx.shadowBlur = 0
    ctx.lineWidth = 2
    ctx.strokeStyle = '#fff'
    ctx.stroke()
  }
  ctx.restore()
}

function frame(t: number) {
  raf = requestAnimationFrame(frame)
  const canvas = canvasEl.value
  if (!canvas) return
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  const W = canvas.clientWidth
  const H = canvas.clientHeight
  if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
    canvas.width = Math.round(W * dpr)
    canvas.height = Math.round(H * dpr)
  }
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, W, H)

  const dt = lastT ? Math.min(0.05, (t - lastT) / 1000) : 0.016
  lastT = t
  phase = (phase + dt * 0.9) % 1

  const L = props.live
  if (Number.isNaN(L.alphaTrue)) {
    hasAttitude.value = false
    return
  }
  hasAttitude.value = true

  // Light smoothing of the attitude (sensor fusion already removes most noise)
  const k = Math.min(1, dt * 14)
  if (Number.isNaN(sa)) { sa = L.alphaTrue; sb = L.beta; sg = L.gamma }
  sa = normalizeDeg(sa + angleDiff(sa, L.alphaTrue) * k)
  sb += (L.beta - sb) * k
  sg += angleDiff(sg, L.gamma) * k

  const screenAngle = currentScreenAngle()
  const b = basis(sa, sb, sg, screenAngle)
  const f = focalPx(W, H)
  const cx = W / 2
  const cy = H / 2
  const A = props.qibla * DEG
  const dirE = Math.sin(A), dirN = Math.cos(A)

  /* horizon + compass ticks */
  const viewHeading = headingFromEuler(sa, sb, sg, screenAngle) ?? 0
  ctx.lineWidth = 1.5
  ctx.strokeStyle = 'rgba(255,255,255,0.55)'
  ctx.beginPath()
  let started = false
  for (let d = -100; d <= 100; d += 4) {
    const az = (viewHeading + d) * DEG
    const p = project(b, Math.sin(az), Math.cos(az), 0, cx, cy, f)
    if (!p) { started = false; continue }
    if (!started) { ctx.moveTo(p.x, p.y); started = true } else ctx.lineTo(p.x, p.y)
  }
  ctx.stroke()

  ctx.font = '600 13px system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'top'
  const startTick = Math.ceil((viewHeading - 90) / 15) * 15
  for (let az = startTick; az <= viewHeading + 90; az += 15) {
    const a = az * DEG
    const p = project(b, Math.sin(a), Math.cos(a), 0, cx, cy, f)
    if (!p || p.x < -20 || p.x > W + 20) continue
    const n = normalizeDeg(az)
    const label = n === 0 ? 'N' : n === 90 ? 'E' : n === 180 ? 'S' : n === 270 ? 'W' : n % 45 === 0 ? String(n) : ''
    ctx.fillStyle = n === 0 ? CARROT : 'rgba(255,255,255,0.85)'
    ctx.fillRect(p.x - 1, p.y - (label ? 9 : 5), 2, label ? 18 : 10)
    if (label) {
      ctx.font = n % 90 === 0 ? '800 16px system-ui, sans-serif' : '600 12px system-ui, sans-serif'
      ctx.shadowColor = 'rgba(0,0,0,0.5)'
      ctx.shadowBlur = 4
      ctx.fillText(label, p.x, p.y + 12)
      ctx.shadowBlur = 0
    }
  }

  /* ground path toward the Kaaba */
  const perpE = dirN * 0.45, perpN = -dirE * 0.45
  // Looking down, the path leaves from the top of the mat on the ground;
  // looking ahead, from a step in front of you
  const ground = groundTarget(b)
  const oE = ground ? ground.e : 0, oN = ground ? ground.n : 0
  const pathFrom = ground ? MAT_HALF_LENGTH + 0.25 : 1.2
  const left: Pt[] = []
  const right: Pt[] = []
  for (let i = 0; i <= 70; i++) {
    const s = pathFrom * Math.pow(1.11, i) // .. ~2 km
    const e = oE + dirE * s, n = oN + dirN * s
    const pl = project(b, e - perpE, n - perpN, -EYE_HEIGHT, cx, cy, f)
    const pr = project(b, e + perpE, n + perpN, -EYE_HEIGHT, cx, cy, f)
    if (pl && pr) { left.push(pl); right.push(pr) }
  }
  if (left.length > 1) {
    const near = left[0], far = left[left.length - 1]
    const grad = ctx.createLinearGradient(near.x, near.y, far.x, far.y)
    grad.addColorStop(0, 'rgba(230,126,34,0.75)')
    grad.addColorStop(1, 'rgba(230,126,34,0.05)')
    ctx.fillStyle = grad
    ctx.beginPath()
    ctx.moveTo(left[0].x, left[0].y)
    for (const p of left) ctx.lineTo(p.x, p.y)
    for (let i = right.length - 1; i >= 0; i--) ctx.lineTo(right[i].x, right[i].y)
    ctx.closePath()
    ctx.fill()

    // Flowing chevrons on the path, moving toward Makkah
    for (let kc = 0; kc < 14; kc++) {
      const s = pathFrom + 0.5 + (kc + phase) * 2.2
      const tip = project(b, oE + dirE * (s + 0.5), oN + dirN * (s + 0.5), -EYE_HEIGHT, cx, cy, f)
      const l = project(b, oE + dirE * s - perpE * 0.7, oN + dirN * s - perpN * 0.7, -EYE_HEIGHT, cx, cy, f)
      const r = project(b, oE + dirE * s + perpE * 0.7, oN + dirN * s + perpN * 0.7, -EYE_HEIGHT, cx, cy, f)
      if (!tip || !l || !r) continue
      const fade = Math.max(0, 1 - s / 32)
      ctx.strokeStyle = `rgba(255,255,255,${0.85 * fade})`
      ctx.lineWidth = Math.max(1.5, 7 / tip.depth)
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.beginPath()
      ctx.moveTo(l.x, l.y)
      ctx.lineTo(tip.x, tip.y)
      ctx.lineTo(r.x, r.y)
      ctx.stroke()
    }
  }

  /* on the ground where the phone points: how to lay the prayer mat there */
  if (ground) drawGroundGuide(ctx, b, ground, dirE, dirN, cx, cy, f, isAligned.value ? (Math.sin(t / 220) + 1) / 2 : 0)

  /* sun (real-world accuracy check) */
  if (props.sun && props.sun.elevation > -1) {
    const az = props.sun.azimuth * DEG, el = props.sun.elevation * DEG
    const p = project(b, Math.cos(el) * Math.sin(az), Math.cos(el) * Math.cos(az), Math.sin(el), cx, cy, f)
    if (p && p.x > -40 && p.x < W + 40 && p.y > -40 && p.y < H + 40) {
      ctx.save()
      ctx.translate(p.x, p.y)
      ctx.strokeStyle = '#ea9550'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.arc(0, 0, 16, 0, Math.PI * 2)
      ctx.stroke()
      for (let r = 0; r < 8; r++) {
        const a = r * Math.PI / 4 + t / 3000
        ctx.beginPath()
        ctx.moveTo(Math.cos(a) * 21, Math.sin(a) * 21)
        ctx.lineTo(Math.cos(a) * 27, Math.sin(a) * 27)
        ctx.stroke()
      }
      ctx.restore()
    }
  }

  /* Kaaba marker on the horizon */
  const rel = angleDiff(viewHeading, props.qibla)
  const absRel = Math.abs(rel)
  if (isAligned.value) { if (absRel > ALIGN_EXIT) setAligned(false) } else if (absRel <= ALIGN_ENTER) setAligned(true)

  const kp = project(b, dirE, dirN, 0, cx, cy, f)
  const onScreen = !!kp && kp.x > 0 && kp.x < W && kp.y > 0 && kp.y < H
  const pulse = isAligned.value ? (Math.sin(t / 220) + 1) / 2 : 0
  if (kp && onScreen) {
    // Vertical guide from the marker to the path
    ctx.strokeStyle = 'rgba(230,126,34,0.6)'
    ctx.lineWidth = 2
    ctx.setLineDash([4, 6])
    ctx.beginPath()
    ctx.moveTo(kp.x, kp.y + 34)
    ctx.lineTo(kp.x, Math.min(H, kp.y + 120))
    ctx.stroke()
    ctx.setLineDash([])
    drawKaaba(ctx, kp.x, kp.y - 4, isAligned.value ? 1.25 : 1, pulse)
  } else if (upright.value !== false) {
    // Looking down, the arrow on the ground shows the way instead
    drawArrow(ctx, rel > 0 ? W - 34 : 34, cy, rel > 0 ? 1 : -1, t)
  }

  /* centre reticle */
  ctx.save()
  ctx.translate(cx, cy)
  ctx.strokeStyle = isAligned.value ? CARROT : 'rgba(255,255,255,0.9)'
  ctx.lineWidth = isAligned.value ? 3 : 2
  ctx.shadowColor = 'rgba(0,0,0,0.35)'
  ctx.shadowBlur = 6
  const R = isAligned.value ? 26 + pulse * 4 : 22
  ctx.beginPath()
  ctx.arc(0, 0, R, 0, Math.PI * 2)
  ctx.stroke()
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2
    ctx.beginPath()
    ctx.moveTo(Math.cos(a) * (R + 4), Math.sin(a) * (R + 4))
    ctx.lineTo(Math.cos(a) * (R + 12), Math.sin(a) * (R + 12))
    ctx.stroke()
  }
  ctx.restore()

  /* HUD text at ~8 Hz */
  if (t - lastHud > 120) {
    lastHud = t
    upright.value = tiltFromEuler(sb, sg).fromFlat > 45
    const d = Math.round(absRel)
    turnDeg.value = d >= 1 ? d : null
    turnDir.value = rel > 0 ? 'right' : 'left'
  }
}

function setAligned(v: boolean) {
  isAligned.value = v
  if (v) Haptics.impact({ style: ImpactStyle.Medium }).catch(() => {})
}

onMounted(() => {
  CARROT = carrot()
  startCamera()
  raf = requestAnimationFrame(frame)
})

onBeforeUnmount(() => {
  cancelAnimationFrame(raf)
  stopCamera()
})
</script>

<style scoped>
.ar {
  position: fixed;
  inset: 0;
  z-index: 9999;
  background: #000;
  color: #fff;
  overflow: hidden;
  animation: ar-in 0.35s cubic-bezier(0.2, 0.8, 0.3, 1);
}

.ar.no-camera {
  background: radial-gradient(ellipse at 50% 40%, #2a2420 0%, #0d0d0f 70%);
}

@keyframes ar-in {
  from { opacity: 0; transform: scale(1.04); }
  to { opacity: 1; transform: none; }
}

.ar-video,
.ar-canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}

.ar-video { object-fit: cover; }
.ar.no-camera .ar-video { display: none; }

.ar-top {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: calc(var(--ion-safe-area-top, 0px) + 10px) 14px 10px;
  background: linear-gradient(to bottom, rgba(0, 0, 0, 0.55), transparent);
}

.ar-close {
  width: 40px;
  height: 40px;
  border-radius: 50%;
  border: none;
  display: grid;
  place-items: center;
  font-size: 22px;
  color: #fff;
  background: rgba(0, 0, 0, 0.45);
  backdrop-filter: blur(8px);
}

.ar-title { font-weight: 800; font-size: 17px; text-shadow: 0 1px 4px rgba(0, 0, 0, 0.5); }
.ar-spacer { width: 40px; }

.ar-hud {
  position: absolute;
  left: 16px;
  right: 16px;
  bottom: calc(var(--ion-safe-area-bottom, 0px) + 24px);
  padding: 14px 16px;
  border-radius: 18px;
  text-align: center;
  background: rgba(0, 0, 0, 0.5);
  backdrop-filter: blur(12px);
  transition: box-shadow 0.3s ease;
}

.ar.aligned .ar-hud { box-shadow: 0 0 0 2px var(--ion-color-carrot), 0 0 24px rgba(var(--ion-color-carrot-rgb), 0.5); }

.hud-line { font-size: 20px; font-weight: 800; }
.hud-aligned { color: var(--ion-color-carrot); }
.hud-sub { margin-top: 4px; font-size: 13px; opacity: 0.8; }

.hud-swap-enter-active, .hud-swap-leave-active { transition: opacity 0.15s ease, transform 0.15s ease; }
.hud-swap-enter-from { opacity: 0; transform: translateY(6px); }
.hud-swap-leave-to { opacity: 0; transform: translateY(-6px); }

@media (prefers-reduced-motion: reduce) {
  .ar { animation: none; }
}
</style>
