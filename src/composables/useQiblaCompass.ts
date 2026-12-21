import { computed, getCurrentInstance, onUnmounted, ref, shallowRef } from 'vue'
import { onIonViewWillLeave } from '@ionic/vue'
import { qiblaFrom, angleDiff, normalizeDeg } from '@/utils/qibla/geodesy'
import { magneticDeclination } from '@/utils/qibla/wmm'
import { sunPosition, type SunPosition } from '@/utils/qibla/sun'
import {
    headingFromEuler, tiltFromEuler, currentScreenAngle, HeadingFilter, JitterMeter, type Tilt,
} from '@/utils/qibla/heading'

/**
 * Qibla compass engine.
 *
 * Accuracy chain:
 *  1. Qibla bearing: geodesic on the WGS84 ellipsoid (Vincenty), not a sphere.
 *  2. Sensor heading is magnetic, so WMM2025 declination turns it into true north.
 *  3. Only absolute (north-referenced) sources are used. Android's relative
 *     `deviceorientation` alpha is arbitrary, so it is never treated as a compass.
 *  4. Tilt-safe heading (flat or upright) plus screen-rotation correction.
 *  5. One Euro filter: steady at rest, responsive when turning.
 *  6. Accuracy reporting (iOS heading accuracy, jitter on every platform) and
 *     a sun cross-check that needs no magnetometer at all.
 */

export type QiblaStatus =
    | 'locating'          // waiting for a position
    | 'needs-permission'  // iOS: motion access must be requested from a tap
    | 'starting'          // listening, no heading yet
    | 'live'              // compass running
    | 'no-sensor'         // no absolute heading on this device
    | 'denied'            // motion permission refused

export type HeadingSource = 'ios-compass' | 'absolute' | null

/** Enter "facing Qibla" within this many degrees, leave beyond EXIT (hysteresis, no flicker). */
export const ALIGN_ENTER_DEG = 3
export const ALIGN_EXIT_DEG = 5

const START_TIMEOUT_MS = 4000
const UI_TICK_MS = 100

export interface QiblaLocation {
    lat: number
    lng: number
    /** metres, if known */
    accuracy?: number | null
    /** metres above the ellipsoid, if known */
    altitude?: number | null
    source: 'gps' | 'cached'
}

/** Live values read by the animation loop every frame (not reactive on purpose). */
export interface LiveHeading {
    /** True-north heading, filtered, degrees. NaN until the first reading. */
    heading: number
    /** Timestamp of the last sensor reading (performance.now()). */
    at: number
    tilt: Tilt
    /** Raw W3C Euler angles of the last reading (alpha may be relative on iOS). */
    beta: number
    gamma: number
    alpha: number
    /**
     * Alpha referenced to TRUE north (NaN until known). With beta/gamma this is
     * the full 3D attitude the AR view projects with.
     */
    alphaTrue: number
}

export function needsMotionPermission(): boolean {
    return typeof (window as any).DeviceOrientationEvent?.requestPermission === 'function'
}

let primedPermission: Promise<boolean> | null = null

/**
 * iOS only lets a page ask for motion access from inside a tap. Call this
 * synchronously in the click handler that OPENS the Qibla page, so the compass
 * is already allowed and starts by itself when the page appears.
 */
export function primeMotionPermission(): void {
    if (!needsMotionPermission() || primedPermission) return
    try {
        primedPermission = (window as any).DeviceOrientationEvent.requestPermission()
            .then((r: string) => r === 'granted')
            .catch(() => false)
            .then((ok: boolean) => {
                if (!ok) primedPermission = null // allow another try from a later tap
                return ok
            })
    } catch {
        primedPermission = null
    }
}

export function useQiblaCompass() {
    const status = ref<QiblaStatus>('locating')
    const location = shallowRef<QiblaLocation | null>(null)
    const qiblaBearing = ref<number | null>(null)
    const distanceKm = ref<number | null>(null)
    const declination = ref(0)
    const source = ref<HeadingSource>(null)

    /** UI-rate (10 Hz) copies of the live values, for text. */
    const heading = ref<number | null>(null)
    const tilt = ref<Tilt>({ fromFlat: 0, bubbleX: 0, bubbleY: 0 })
    /** iOS-reported heading accuracy in degrees (null when not reported). */
    const reportedAccuracy = ref<number | null>(null)
    /** Heading noise, degrees RMS. */
    const jitter = ref(0)
    const calibrationEvent = ref(false)
    const sun = ref<SunPosition | null>(null)
    const aligned = ref(false)

    const live: LiveHeading = {
        heading: NaN, at: 0, tilt: { fromFlat: 0, bubbleX: 0, bubbleY: 0 },
        alpha: 0, beta: 0, gamma: 0, alphaTrue: NaN,
    }
    /** iOS: learned offset from WebKit's relative alpha to true-north alpha. */
    let iosAlphaOffset = NaN

    const delta = computed(() => {
        if (heading.value == null || qiblaBearing.value == null) return null
        return angleDiff(heading.value, qiblaBearing.value)
    })

    /** Estimated heading uncertainty, degrees. */
    const uncertainty = computed(() => {
        const j = Math.min(30, jitter.value * 2)
        const r = reportedAccuracy.value
        return r != null && r >= 0 ? Math.max(r, j) : Math.max(3, j)
    })

    const accuracyLevel = computed<'high' | 'medium' | 'low'>(() => {
        if (calibrationEvent.value) return 'low'
        const u = uncertainty.value
        if (u <= 10) return 'high'
        if (u <= 22) return 'medium'
        return 'low'
    })

    const needsCalibration = computed(() => status.value === 'live' && accuracyLevel.value === 'low')

    const filter = new HeadingFilter()
    const jitterMeter = new JitterMeter()
    let absoluteSeen = false
    let listening = false
    let startTimer: ReturnType<typeof setTimeout> | null = null
    let uiTimer: ReturnType<typeof setInterval> | null = null
    let sunTimer: ReturnType<typeof setInterval> | null = null
    let lastFiltered = NaN
    let jitterRaw = 0
    let accuracyRaw: number | null = null

    /* ---------------- location ---------------- */

    function setLocation(loc: QiblaLocation) {
        const prev = location.value
        // Ignore a cached fix once a GPS fix is in
        if (prev?.source === 'gps' && loc.source === 'cached') return
        location.value = loc
        const g = qiblaFrom(loc.lat, loc.lng)
        qiblaBearing.value = g.azimuth
        distanceKm.value = g.distance / 1000
        declination.value = magneticDeclination(loc.lat, loc.lng, (loc.altitude ?? 0) / 1000)
        updateSun()
        if (status.value === 'locating') {
            status.value = needsMotionPermission() && !listening ? 'needs-permission' : 'starting'
        }
    }

    function updateSun() {
        const loc = location.value
        if (!loc) return
        sun.value = sunPosition(new Date(), loc.lat, loc.lng)
    }

    /* ---------------- sensors ---------------- */

    function accept(magneticHeading: number, ev: DeviceOrientationEvent, accuracy: number | null) {
        const now = performance.now()
        const trueHeading = normalizeDeg(magneticHeading + declination.value)
        const filtered = filter.push(trueHeading, now)
        jitterRaw = jitterMeter.push(angleDiff(filtered, trueHeading))
        accuracyRaw = accuracy
        lastFiltered = filtered
        live.heading = filtered
        live.at = now
        if (ev.beta != null && ev.gamma != null) {
            live.tilt = tiltFromEuler(ev.beta, ev.gamma, currentScreenAngle())
            live.beta = ev.beta
            live.gamma = ev.gamma
            live.alpha = ev.alpha ?? 0
        }

        if (status.value !== 'live') {
            status.value = 'live'
            if (startTimer) { clearTimeout(startTimer); startTimer = null }
        }
    }

    function onAbsolute(e: DeviceOrientationEvent) {
        if (e.alpha == null || e.beta == null || e.gamma == null) return
        absoluteSeen = true
        source.value = 'absolute'
        // Android's absolute alpha is referenced to magnetic north
        live.alphaTrue = normalizeDeg(e.alpha - declination.value)
        const h = headingFromEuler(e.alpha, e.beta, e.gamma, currentScreenAngle())
        if (h == null) return
        accept(h, e, null)
    }

    function onOrientation(e: DeviceOrientationEvent) {
        const anyE = e as any
        const wch = anyE.webkitCompassHeading
        if (typeof wch === 'number' && !Number.isNaN(wch)) {
            const acc = typeof anyE.webkitCompassAccuracy === 'number' ? anyE.webkitCompassAccuracy : null
            // WebKit reports heading 0 / accuracy -1 while CoreLocation has no heading yet
            if (acc != null && acc < 0 && wch === 0) return
            source.value = 'ios-compass'
            learnIosOffset(e, wch)
            accept(normalizeDeg(wch + currentScreenAngle()), e, acc != null && acc >= 0 ? acc : null)
            return
        }
        // Older Chromium fires absolute data on the plain event
        if (!absoluteSeen && e.absolute === true) onAbsolute(e)
        // Otherwise: relative alpha, not referenced to north. Never use it as a compass.
    }

    /**
     * WebKit's alpha on iOS is relative to an arbitrary start, but gyro-stable.
     * While the phone is not upright, webkitCompassHeading is the true top-edge
     * heading minus declination, which pins alpha to true north. The offset is
     * kept when the phone is raised for AR, where the compass heading is weakest.
     */
    function learnIosOffset(e: DeviceOrientationEvent, wch: number) {
        if (e.alpha == null || e.beta == null || e.gamma == null) return
        const target = normalizeDeg(360 - (wch + declination.value)) - e.alpha
        if (Number.isNaN(iosAlphaOffset)) {
            iosAlphaOffset = normalizeDeg(target)
        } else if (tiltFromEuler(e.beta, e.gamma).fromFlat < 55) {
            iosAlphaOffset = normalizeDeg(iosAlphaOffset + 0.05 * angleDiff(iosAlphaOffset, target))
        }
        live.alphaTrue = normalizeDeg(e.alpha + iosAlphaOffset)
    }

    function onCalibration() {
        calibrationEvent.value = true
        setTimeout(() => { calibrationEvent.value = false }, 8000)
    }

    async function requestPermission(): Promise<boolean> {
        const DOE = (window as any).DeviceOrientationEvent
        if (typeof DOE?.requestPermission !== 'function') return true
        try {
            return (await DOE.requestPermission()) === 'granted'
        } catch (err) {
            console.warn('[Qibla] motion permission error', err)
            return false
        }
    }

    /**
     * Start the compass. On iOS the permission prompt needs a tap: a silent
     * attempt (fromGesture = false) succeeds only if access was granted before,
     * and otherwise falls back to showing the Enable button.
     */
    async function start(fromGesture = true): Promise<boolean> {
        if (listening) return true
        if (needsMotionPermission()) {
            const ok = primedPermission ? await primedPermission : await requestPermission()
            if (!ok) {
                status.value = fromGesture ? 'denied' : (location.value ? 'needs-permission' : 'locating')
                return false
            }
        }
        if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) {
            status.value = 'no-sensor'
            return false
        }

        listening = true
        absoluteSeen = false
        iosAlphaOffset = NaN
        live.alphaTrue = NaN
        filter.reset()
        jitterMeter.reset()
        if (location.value) status.value = 'starting'

        window.addEventListener('deviceorientationabsolute', onAbsolute as EventListener, true)
        window.addEventListener('deviceorientation', onOrientation, true)
        window.addEventListener('compassneedscalibration', onCalibration, true)

        startTimer = setTimeout(() => {
            if (status.value !== 'live') status.value = 'no-sensor'
        }, START_TIMEOUT_MS)

        uiTimer = setInterval(tickUi, UI_TICK_MS)
        sunTimer = setInterval(updateSun, 30000)
        return true
    }

    function tickUi() {
        if (Number.isNaN(lastFiltered)) return
        heading.value = lastFiltered
        tilt.value = live.tilt
        jitter.value = jitterRaw
        reportedAccuracy.value = accuracyRaw
        // Stale sensor (e.g. app backgrounded): drop out of "live" silently
        if (performance.now() - live.at > 3000) return
        const d = qiblaBearing.value == null ? null : Math.abs(angleDiff(lastFiltered, qiblaBearing.value))
        if (d == null) aligned.value = false
        else if (aligned.value) aligned.value = d <= ALIGN_EXIT_DEG
        else aligned.value = d <= ALIGN_ENTER_DEG
    }

    function stop() {
        if (startTimer) { clearTimeout(startTimer); startTimer = null }
        if (uiTimer) { clearInterval(uiTimer); uiTimer = null }
        if (sunTimer) { clearInterval(sunTimer); sunTimer = null }
        if (listening && typeof window !== 'undefined') {
            window.removeEventListener('deviceorientationabsolute', onAbsolute as EventListener, true)
            window.removeEventListener('deviceorientation', onOrientation, true)
            window.removeEventListener('compassneedscalibration', onCalibration, true)
        }
        listening = false
        aligned.value = false
        if (status.value === 'live' || status.value === 'starting') {
            status.value = location.value ? (needsMotionPermission() ? 'needs-permission' : 'starting') : 'locating'
        }
    }

    /** Refresh: drop all sensor state and start again (from a tap, so iOS may prompt). */
    async function restart(): Promise<boolean> {
        stop()
        live.heading = NaN
        lastFiltered = NaN
        heading.value = null
        jitterRaw = 0
        accuracyRaw = null
        calibrationEvent.value = false
        if (status.value === 'denied' || status.value === 'no-sensor') {
            status.value = location.value ? 'starting' : 'locating'
        }
        return start(true)
    }

    if (getCurrentInstance()) {
        onIonViewWillLeave(stop)
        onUnmounted(stop)
    }

    return {
        // state
        status,
        location,
        qiblaBearing,
        distanceKm,
        declination,
        source,
        heading,
        delta,
        tilt,
        reportedAccuracy,
        jitter,
        uncertainty,
        accuracyLevel,
        needsCalibration,
        sun,
        aligned,
        live,
        // actions
        setLocation,
        start,
        restart,
        stop,
        requestPermission,
    }
}
