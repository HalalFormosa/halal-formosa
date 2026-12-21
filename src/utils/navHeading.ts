/**
 * Heading rules for Explore's navigation mode (pure, unit-tested).
 *
 * The map and the icon point the way the user is MOVING, not the way the phone
 * points. The direction of travel comes from GPS:
 *  - the course the phone reports, once two fixes in a row say so at walking
 *    speed or faster;
 *  - otherwise the bearing from where the user was a few seconds ago to where
 *    they are now (a long baseline, so the noise of a single fix hardly matters).
 * One fix on its own never changes the direction: a phone at walking speed
 * often reports one fix with a wrong speed and course, which used to turn the
 * map ~40 degrees and back. After the user stops, the last direction is kept:
 * for a while on foot (waiting at a crossing), and much longer after riding or
 * driving, because a compass on a motorbike or in a car is pulled off by the
 * engine and the metal around it (that is what swung the map at red lights).
 * Only then, or before the first steps, does the phone's compass take over.
 *
 * The map turns only for real changes of direction (a deadband), so small
 * wobbles turn just the icon.
 */
import { angleDiff } from '@/utils/qibla/geodesy'

/** Fixes less accurate than this are ignored for direction. */
export const MAX_ACCURACY_M = 25
/** The phone's own course is used from a slow walk up (~3.6 km/h). */
export const COURSE_MIN_SPEED = 1.0
/** Track: compare with where the user was at most this long ago... */
export const TRACK_WINDOW_MS = 12000
/** ...and only once they have moved at least this far (or the fix's accuracy, if worse). */
export const TRACK_MIN_M = 8
/** Fixes in a row whose directions agree before navigation counts as moving. */
export const FIXES_TO_START = 2
export const AGREE_DEG = 45
/** If the phone's course and the track disagree by more than this, trust the track. */
export const COURSE_VS_TRACK_MAX_DEG = 60
/** Keep the last direction this long after the user stops on foot... */
export const HOLD_MS = 10000
/** ...or this long after riding or driving (faster than ~9 km/h: a brisk walk or jog stays under it). */
export const VEHICLE_SPEED = 2.5
export const HOLD_VEHICLE_MS = 5 * 60_000

export interface Fix {
  lat: number | null
  lng: number | null
  heading: number | null
  speed: number | null
  accuracy: number | null
  /** ms timestamp */
  at: number
}

type Point = { lat: number; lng: number; at: number }

const RAD = Math.PI / 180
const M_PER_DEG_LAT = 111320

export function metersBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const dLat = (b.lat - a.lat) * M_PER_DEG_LAT
  const dLng = (b.lng - a.lng) * M_PER_DEG_LAT * Math.cos(a.lat * RAD)
  return Math.hypot(dLat, dLng)
}

/** Initial bearing from a to b, degrees from true north (fine at these short distances). */
export function bearingBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const dLat = (b.lat - a.lat) * M_PER_DEG_LAT
  const dLng = (b.lng - a.lng) * M_PER_DEG_LAT * Math.cos(a.lat * RAD)
  return ((Math.atan2(dLng, dLat) / RAD) + 360) % 360
}

/** Follows GPS fixes and gives the direction the user is travelling, or null. */
export function createTravelHeading() {
  let track: Point[] = []
  let courseRun = 0
  let agreeRun = 0
  let lastDir: number | null = null
  let moving = false
  let travel: number | null = null
  let lastMovingAt = 0
  let vehicle = false

  const holdMs = () => (vehicle ? HOLD_VEHICLE_MS : HOLD_MS)

  /** The user is still moving (speed known) though this fix gives no direction: keep the last one. */
  function keepAlive(at: number, speed: number | null | undefined) {
    if (!moving || speed == null || speed < COURSE_MIN_SPEED) return
    lastMovingAt = at
    if (speed >= VEHICLE_SPEED) vehicle = true
  }

  /** Bearing and speed over the shortest recent stretch that is clearly longer than the GPS noise. */
  function trackOf(now: Point, accuracy: number | null): { bearing: number; speed: number } | null {
    const need = Math.max(TRACK_MIN_M, Math.min(accuracy ?? 0, MAX_ACCURACY_M))
    for (let i = track.length - 2; i >= 0; i--) {
      const d = metersBetween(track[i], now)
      if (d >= need) {
        return { bearing: bearingBetween(track[i], now), speed: d / Math.max(1, (now.at - track[i].at) / 1000) }
      }
    }
    return null
  }

  return {
    push(fix: Fix): void {
      if (fix.lat == null || fix.lng == null) return
      if (fix.accuracy != null && fix.accuracy > MAX_ACCURACY_M) {
        courseRun = 0
        // Too rough to give a direction, but a speed still says the user has not stopped:
        // keep the direction instead of letting the hold run out (the compass would take over)
        keepAlive(fix.at, fix.speed)
        return
      }
      const p: Point = { lat: fix.lat, lng: fix.lng, at: fix.at }
      track.push(p)
      track = track.filter((q) => fix.at - q.at <= TRACK_WINDOW_MS)

      const tr = trackOf(p, fix.accuracy)
      const tb = tr?.bearing ?? null
      const courseOk = fix.heading != null && fix.speed != null && fix.speed >= COURSE_MIN_SPEED
      courseRun = courseOk ? courseRun + 1 : 0

      // This fix's direction: the phone's course when it has held for 2 fixes
      // and does not contradict the track, else the track
      let dir: number | null = null
      if (courseRun >= FIXES_TO_START &&
          (tb == null || Math.abs(angleDiff(tb, fix.heading!)) <= COURSE_VS_TRACK_MAX_DEG)) {
        dir = fix.heading!
      } else if (tb != null) {
        dir = tb
      }

      if (dir == null) {
        agreeRun = 0
        keepAlive(fix.at, fix.speed ?? tr?.speed ?? null)
      } else {
        agreeRun = lastDir != null && Math.abs(angleDiff(lastDir, dir)) <= AGREE_DEG ? agreeRun + 1 : 1
        if (moving || agreeRun >= FIXES_TO_START) {
          moving = true
          travel = dir
          lastMovingAt = fix.at
          const speed = fix.speed ?? tr?.speed ?? 0
          if (speed >= VEHICLE_SPEED) vehicle = true
        }
      }
      lastDir = dir
      if (moving && fix.at - lastMovingAt > holdMs()) moving = vehicle = false
    },
    /** Direction of travel now, or null (not moving yet, or stopped for a while). */
    get(now: number): number | null {
      if (travel == null || now - lastMovingAt > holdMs()) {
        moving = vehicle = false
        return null
      }
      return travel
    },
    reset(): void {
      track = []
      courseRun = agreeRun = 0
      lastDir = travel = null
      moving = vehicle = false
      lastMovingAt = 0
    },
  }
}

export const CAMERA_DEADBAND_DEG = 12
export const CAMERA_SETTLE_DEG = 2

/**
 * Whether the map should be turning toward the heading: starts when the
 * heading is more than the deadband off, stops once it is within the settle
 * angle. `turning` is the previous answer.
 */
export function cameraShouldTurn(camHeading: number, heading: number, turning: boolean): boolean {
  if (!Number.isFinite(heading)) return false
  const off = Math.abs(angleDiff(camHeading, heading))
  return turning ? off >= CAMERA_SETTLE_DEG : off > CAMERA_DEADBAND_DEG
}
