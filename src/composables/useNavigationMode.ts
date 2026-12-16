import { ref, watch, type Ref } from 'vue'
import { userLocation, userCourse, type LatLng } from '@/composables/useLocation'
import { useQiblaCompass, primeMotionPermission } from '@/composables/useQiblaCompass'
import { angleDiff, normalizeDeg } from '@/utils/qibla/geodesy'
import { createTravelHeading, cameraShouldTurn } from '@/utils/navHeading'
import { buildNavAvatar, loadNavAvatar, saveNavAvatar, type NavAvatarId } from '@/utils/navAvatars'
import type { Nav3d } from '@/utils/nav3d'

/**
 * Explore's navigation mode: while locate-me is locked on, the map follows the
 * user like a car navigation screen. Tilted, turned so the way you are going is
 * up, and with your map icon low on the screen so you see what is ahead.
 *
 * Heading: the direction the user is moving (from GPS, see utils/navHeading),
 * at any speed from a slow walk up. The phone's compass is used only before the
 * first steps and after standing still for a while. Tilt and turning need the vector
 * map; on the raster map the camera stays flat and north-up and only the icon
 * turns. No extra map loads and no paid APIs: it only moves the camera of the
 * map that is already open.
 */

const NAV_TILT = 60
const COURSE_MAX_AGE_MS = 3000
const COMPASS_MAX_AGE_MS = 2000
/** Smoothing time constants, seconds. */
const POS_TAU = 0.45
const HEADING_TAU = 0.45
const CAMERA_TAU = 0.6
const ZOOM_TAU = 0.8
/** One steady zoom, wide enough that the vector map draws no 3D buildings (they start around 17). */
const NAV_ZOOM = 16
const NAV_MAX_ZOOM = 16.4
/** Between GPS fixes the icon carries on at the last speed, for at most this long. */
const PREDICT_MAX_S = 1.2
/** The map's idle event never fires while the camera keeps gliding; refresh places this often instead. */
const MOVING_TICK_MS = 2500
const SNAP_METERS = 300

const RAD = Math.PI / 180
const M_PER_DEG_LAT = 111320

const ease = (dt: number, tau: number) => 1 - Math.exp(-dt / tau)

function metersBetween(a: LatLng, b: LatLng): number {
  const dLat = (b.lat - a.lat) * M_PER_DEG_LAT
  const dLng = (b.lng - a.lng) * M_PER_DEG_LAT * Math.cos(a.lat * RAD)
  return Math.hypot(dLat, dLng)
}

function offsetPoint(p: LatLng, bearingDeg: number, meters: number): LatLng {
  const b = bearingDeg * RAD
  return {
    lat: p.lat + (meters * Math.cos(b)) / M_PER_DEG_LAT,
    lng: p.lng + (meters * Math.sin(b)) / (M_PER_DEG_LAT * Math.cos(p.lat * RAD)),
  }
}

export interface NavigationModeOptions {
  /** Locate-me locked on, Explore on screen, map view. */
  active: Ref<boolean>
  getMap: () => google.maps.Map | null
  getMarker: () => google.maps.marker.AdvancedMarkerElement | null
  /** Where the icon should sit, px from the top of the map element (null: centre). */
  avatarY?: () => number | null
  /** Called every few seconds while the camera keeps moving. */
  onMovingTick?: () => void
  /** Called on exit with where the icon was drawn, so normal follow-up continues from there. */
  onStopped?: (lastPos: LatLng | null) => void
}

/** Icons with a 3D model. The arrow and the dot stay flat markers: those draw above the map's labels, which would otherwise cover them. */
const HAS_3D = new Set<NavAvatarId>(['car', 'scooter', 'bike', 'walk'])

export function useNavigationMode(opts: NavigationModeOptions) {
  const avatarId = ref<NavAvatarId>(loadNavAvatar())
  /** True while navigation mode moves the camera and the user marker itself (vector map). */
  const drivesCamera = ref(false)
  const compass = useQiblaCompass()

  let raf = 0
  let lastT = 0
  let pos: LatLng | null = null
  let heading = NaN // smoothed heading of the user, degrees from true north
  let camHeading = 0
  let camTurning = true // line up with the heading once when navigation starts
  let camTilt = 0
  let zoomByUser = false
  let zoomCapped: google.maps.Map | null = null
  let lastZoomSet = NaN
  let lastMoveAt = 0
  let lastTickAt = 0
  let avatarYCache: number | null = null
  let avatarYAt = 0
  let avatar: ReturnType<typeof buildNavAvatar> | null = null
  let swappedMarker: google.maps.marker.AdvancedMarkerElement | null = null
  let savedContent: Node | null = null
  let resetRaf = 0
  // 3D model of the icon (vector map only): loaded on demand, the flat icon shows until it is ready
  let nav3d: Nav3d | null = null
  let nav3dState: 'idle' | 'loading' | 'on' | 'failed' = 'idle'
  let lastHeading = 0

  const isVector = (map: google.maps.Map) =>
    (map as any).getRenderingType?.() === google.maps.RenderingType.VECTOR

  // Some phones report no speed while walking: then it is worked out from how far the last two
  // fixes are apart (tiny hops inside the GPS error circle are ignored, so standing still stays still)
  let prevFix: { lat: number; lng: number; at: number } | null = null
  let estSpeed = 0
  let estAt = 0
  function estimateSpeed(c: typeof userCourse.value) {
    if (c.lat == null || c.lng == null) return
    const fix = { lat: c.lat, lng: c.lng, at: c.at }
    if (c.speed == null && prevFix) {
      const dt = (fix.at - prevFix.at) / 1000
      if (dt >= 0.4 && dt <= 10) {
        const d = metersBetween(prevFix, fix)
        const noise = Math.max(2, (c.accuracy ?? 0) * 0.5)
        estSpeed = d > noise ? d / dt : 0
        estAt = fix.at
      }
    }
    if (!prevFix || fix.at - prevFix.at >= 400) prevFix = fix
  }

  function freshSpeed(): number {
    const c = userCourse.value
    if (c.speed != null) return Date.now() - c.at < COURSE_MAX_AGE_MS ? c.speed : 0
    return Date.now() - estAt < COURSE_MAX_AGE_MS ? estSpeed : 0
  }

  // Direction of travel from GPS fixes (kept up even before navigation starts,
  // so the first seconds already know which way the user is walking)
  const travel = createTravelHeading()
  watch(userCourse, (c) => { travel.push(c); estimateSpeed(c) })

  function targetHeading(): number {
    const t = travel.get(Date.now())
    if (t != null) return t
    const h = compass.live.heading
    if (Number.isFinite(h) && performance.now() - compass.live.at < COMPASS_MAX_AGE_MS) return h
    return NaN
  }

  function showAvatar(marker: google.maps.marker.AdvancedMarkerElement | null) {
    if (!marker) return
    if (!avatar) avatar = buildNavAvatar(avatarId.value)
    if (marker.content === avatar.el) return
    if (swappedMarker !== marker) {
      swappedMarker = marker
      savedContent = marker.content ?? null
    }
    marker.content = avatar.el
    marker.zIndex = 1000
  }

  function restoreMarker() {
    if (swappedMarker && avatar && swappedMarker.content === avatar.el && savedContent) {
      swappedMarker.content = savedContent
    }
    swappedMarker = null
    savedContent = null
  }

  function setAvatar(id: NavAvatarId) {
    avatarId.value = id
    saveNavAvatar(id)
    avatar = null
    if (swappedMarker) {
      const m = swappedMarker
      showAvatar(m) // swaps in the new icon, keeps the original dot saved
    }
  }

  function startNav3d(map: google.maps.Map) {
    nav3dState = 'loading'
    import('@/utils/nav3d')
      .then((m) => {
        if (nav3dState !== 'loading') return // navigation ended while it loaded
        nav3d = m.createNav3d(map)
        nav3dState = 'on'
      })
      .catch(() => { nav3dState = 'failed' }) // no 3D: the flat icon stays
  }

  function stopNav3d() {
    nav3d?.dispose()
    nav3d = null
    nav3dState = 'idle'
  }

  function frame(t: number) {
    raf = requestAnimationFrame(frame)
    const map = opts.getMap()
    const loc = userLocation.value
    if (!map || !loc) return
    const dt = lastT ? Math.min(0.1, (t - lastT) / 1000) : 1 / 60
    lastT = t
    const vector = isVector(map)
    drivesCamera.value = vector

    const th = targetHeading()
    if (Number.isFinite(th)) {
      heading = Number.isFinite(heading)
        ? normalizeDeg(heading + angleDiff(heading, th) * ease(dt, HEADING_TAU))
        : th
    }

    const marker = opts.getMarker()
    showAvatar(marker)

    if (vector) {
      // Glide the icon (and the camera with it) between GPS fixes. While moving, aim where
      // the user is by now, so it rolls steadily instead of rushing to each fix and stopping
      const speed = freshSpeed()
      const age = Math.min(PREDICT_MAX_S, Math.max(0, (Date.now() - userCourse.value.at) / 1000))
      const target = speed >= 1 && Number.isFinite(heading) ? offsetPoint(loc, heading, speed * age) : loc
      if (!pos || metersBetween(pos, target) > SNAP_METERS) pos = { lat: target.lat, lng: target.lng }
      else {
        const a = ease(dt, POS_TAU)
        pos = { lat: pos.lat + (target.lat - pos.lat) * a, lng: pos.lng + (target.lng - pos.lng) * a }
      }
      if (marker) marker.position = pos

      // Turn the map only for real changes of direction (deadband + settle);
      // smaller wobbles only turn the icon
      camTurning = cameraShouldTurn(camHeading, heading, camTurning)
      const dHeading = camTurning ? angleDiff(camHeading, heading) * ease(dt, CAMERA_TAU) : 0
      const dTilt = (NAV_TILT - camTilt) * ease(dt, CAMERA_TAU)
      camHeading = normalizeDeg(camHeading + dHeading)
      camTilt += dTilt

      const zoomNow = map.getZoom() ?? 17
      if (!zoomByUser && Number.isFinite(lastZoomSet) && Math.abs(zoomNow - lastZoomSet) > 0.05) zoomByUser = true
      let zoom: number | undefined
      if (!zoomByUser) {
        const z = zoomNow + (NAV_ZOOM - zoomNow) * ease(dt, ZOOM_TAU)
        if (Math.abs(z - zoomNow) > 0.002) zoom = lastZoomSet = z
        else lastZoomSet = zoomNow
      }

      // Once zoomed out far enough, hold it there so buildings cannot come back with a pinch
      if (!zoomCapped && zoomNow <= NAV_MAX_ZOOM) {
        zoomCapped = map
        map.setOptions({ maxZoom: NAV_MAX_ZOOM })
      }

      // Put the icon low on the screen, so most of the map shows what is ahead
      if (t - avatarYAt > 500) {
        avatarYAt = t
        avatarYCache = opts.avatarY?.() ?? null
      }
      const mapH = map.getDiv().clientHeight
      const belowCentrePx = avatarYCache == null ? 0 : Math.max(0, avatarYCache - mapH / 2)
      const mPerPx = (156543.03392 * Math.cos(pos.lat * RAD)) / 2 ** (zoom ?? zoomNow)
      // Ground distance per screen pixel grows with tilt (about 1 / cos at the centre)
      const ahead = (belowCentrePx * mPerPx) / Math.cos(camTilt * RAD)
      const center = offsetPoint(pos, camHeading, ahead)

      // 3D model of the icon, where the flat icon would be drawn
      const want3d = HAS_3D.has(avatarId.value)
      if (want3d && nav3dState === 'idle') startNav3d(map)
      if (nav3d) {
        if (want3d) {
          nav3d.setModel(avatarId.value as 'arrow' | 'car' | 'scooter' | 'bike' | 'walk')
          nav3d.show()
          if (Number.isFinite(heading)) lastHeading = heading
          nav3d.setPose({ lat: pos.lat, lng: pos.lng, headingDeg: lastHeading, speed: freshSpeed(), metersPerPx: mPerPx })
        } else nav3d.hide()
      }

      const c = map.getCenter()
      const moved = !c || metersBetween({ lat: c.lat(), lng: c.lng() }, center) > 0.05
      if (moved || Math.abs(dHeading) > 0.01 || Math.abs(dTilt) > 0.01 || zoom != null) {
        map.moveCamera({ center, heading: camHeading, tilt: camTilt, ...(zoom != null ? { zoom } : {}) })
        if (moved) lastMoveAt = t
      }
      if (lastMoveAt && t - lastMoveAt < 300 && t - lastTickAt > MOVING_TICK_MS) {
        lastTickAt = t
        opts.onMovingTick?.()
      }
    }

    if (avatar) {
      // the flat icon steps aside once the 3D model is really on the map
      avatar.el.style.visibility = vector && nav3d?.visible && nav3d.ready && HAS_3D.has(avatarId.value) ? 'hidden' : ''
      // The icon points where the user is heading, relative to the way the map is turned
      const rel = Number.isFinite(heading) ? angleDiff(vector ? camHeading : 0, heading) : 0
      avatar.body.style.transform = `rotate(${rel.toFixed(1)}deg)`
      // Ground icons lie down a little on a tilted map, like a sticker on the
      // road; badges stay upright like pins so their glyph reads clearly
      const flat = vector && !avatar.badge ? Math.cos(camTilt * 0.7 * RAD) : 1
      // The flat icon follows the zoom the same way the 3D models do (see utils/nav3d zoomScale)
      const size = Math.min(1.2, Math.max(0.6, 2 ** (((map.getZoom() ?? NAV_ZOOM) - NAV_ZOOM) / 2)))
      avatar.inner.style.transform = `translateY(50%) scale(${size.toFixed(3)}) scaleY(${flat.toFixed(3)})`
      avatar.el.classList.toggle('no-heading', !Number.isFinite(heading))
    }
  }

  function resetCamera(map: google.maps.Map) {
    cancelAnimationFrame(resetRaf)
    if (!isVector(map)) return
    const fromTilt = map.getTilt() ?? 0
    const fromHeading = map.getHeading() ?? 0
    if (fromTilt < 0.5 && Math.abs(angleDiff(fromHeading, 0)) < 0.5) return
    const turn = angleDiff(fromHeading, 0)
    const start = performance.now()
    const step = (now: number) => {
      const k = Math.min(1, (now - start) / 450)
      const e = 1 - (1 - k) ** 3
      map.moveCamera({ tilt: fromTilt * (1 - e), heading: normalizeDeg(fromHeading + turn * e) })
      if (k < 1) resetRaf = requestAnimationFrame(step)
    }
    resetRaf = requestAnimationFrame(step)
  }

  function start() {
    cancelAnimationFrame(resetRaf)
    const map = opts.getMap()
    if (map) {
      camHeading = map.getHeading() ?? 0
      camTilt = map.getTilt() ?? 0
    }
    const loc = userLocation.value
    if (loc) compass.setLocation({ lat: loc.lat, lng: loc.lng, source: 'gps' })
    void compass.start(false) // no prompt here: iOS access was asked for in the locate-me tap
    heading = NaN
    camTurning = true
    pos = null
    lastT = 0
    zoomByUser = false
    lastZoomSet = NaN
    lastMoveAt = 0
    lastTickAt = 0
    avatarYAt = 0
    cancelAnimationFrame(raf)
    raf = requestAnimationFrame(frame)
  }

  function stop() {
    cancelAnimationFrame(raf)
    raf = 0
    stopNav3d()
    compass.stop()
    restoreMarker()
    zoomCapped?.setOptions({ maxZoom: null })
    zoomCapped = null
    const map = opts.getMap()
    if (map) resetCamera(map)
    const wasDriving = drivesCamera.value
    drivesCamera.value = false
    if (wasDriving) opts.onStopped?.(pos)
  }

  watch(opts.active, (on) => (on ? start() : stop()))

  return {
    avatarId,
    setAvatar,
    drivesCamera,
    /** Call synchronously inside the locate-me tap: iOS asks for compass access only from a tap. */
    primeCompass: primeMotionPermission,
  }
}
