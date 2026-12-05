import { describe, it, expect } from 'vitest'
import {
  createTravelHeading,
  cameraShouldTurn,
  bearingBetween,
  HOLD_MS,
  HOLD_VEHICLE_MS,
  type Fix,
} from '@/utils/navHeading'

const M_PER_DEG_LAT = 111320
const START = { lat: 25.0136, lng: 121.5415 } // Taipei

/** A point `m` metres from START towards `bearing` degrees. */
function offset(bearing: number, m: number) {
  const b = (bearing * Math.PI) / 180
  return {
    lat: START.lat + (m * Math.cos(b)) / M_PER_DEG_LAT,
    lng: START.lng + (m * Math.sin(b)) / (M_PER_DEG_LAT * Math.cos((START.lat * Math.PI) / 180)),
  }
}

/** One fix a second walking at `speed` m/s towards `bearing`, from `fromM` metres along. */
function walk(bearing: number, seconds: number, speed = 1.4, t0 = 0, fromM = 0, report: number | null = bearing): Fix[] {
  return Array.from({ length: seconds }, (_, i) => ({
    ...offset(bearing, fromM + speed * (i + 1)),
    heading: report,
    speed: report == null ? null : speed,
    accuracy: 5,
    at: t0 + (i + 1) * 1000,
  }))
}

describe('bearingBetween', () => {
  it('measures compass bearings', () => {
    expect(bearingBetween(START, offset(0, 50))).toBeCloseTo(0, 0)
    expect(bearingBetween(START, offset(90, 50))).toBeCloseTo(90, 0)
    expect(bearingBetween(START, offset(225, 50))).toBeCloseTo(225, 0)
  })
})

describe('createTravelHeading', () => {
  it('has no direction before the user moves', () => {
    const t = createTravelHeading()
    t.push({ ...START, heading: null, speed: 0, accuracy: 5, at: 0 })
    expect(t.get(0)).toBeNull()
  })

  it('points the way the user walks, even with no course from the phone', () => {
    const t = createTravelHeading()
    t.push({ ...START, heading: null, speed: null, accuracy: 5, at: 0 })
    const fixes = walk(60, 12, 1.4, 0, 0, null)
    fixes.forEach((f) => t.push(f))
    expect(t.get(fixes.at(-1)!.at)).toBeCloseTo(60, 0)
  })

  it('uses the phone course at a slow walk once it holds for two fixes', () => {
    const t = createTravelHeading()
    const fixes = walk(120, 3, 1.1)
    fixes.forEach((f) => t.push(f))
    expect(t.get(fixes.at(-1)!.at)).toBe(120)
  })

  it('ignores one fix with a wrong course', () => {
    const t = createTravelHeading()
    t.push({ ...START, heading: null, speed: 0, accuracy: 5, at: 0 })
    const fixes = walk(0, 10)
    fixes.forEach((f) => t.push(f))
    // A bogus fix: still walking north, but the phone claims 140 degrees
    const last = fixes.at(-1)!
    const bad = { ...offset(0, 15.4), heading: 140, speed: 1.6, accuracy: 6, at: last.at + 1000 }
    t.push(bad)
    expect(Math.abs(t.get(bad.at)!)).toBeLessThan(10)
  })

  it('follows a turn at a corner', () => {
    const t = createTravelHeading()
    const north = walk(0, 10)
    north.forEach((f) => t.push(f))
    // Turn right (east) from the corner
    const corner = offset(0, 14)
    const east = Array.from({ length: 10 }, (_, i) => {
      const b = (90 * Math.PI) / 180
      const m = 1.4 * (i + 1)
      return {
        lat: corner.lat + (m * Math.cos(b)) / M_PER_DEG_LAT,
        lng: corner.lng + (m * Math.sin(b)) / (M_PER_DEG_LAT * Math.cos((corner.lat * Math.PI) / 180)),
        heading: 90, speed: 1.4, accuracy: 5, at: 10000 + (i + 1) * 1000,
      }
    })
    east.forEach((f) => t.push(f))
    expect(t.get(east.at(-1)!.at)).toBeCloseTo(90, 0)
  })

  it('keeps the direction for a while after stopping, then lets go', () => {
    const t = createTravelHeading()
    const fixes = walk(200, 10)
    fixes.forEach((f) => t.push(f))
    const end = fixes.at(-1)!
    const stopped = { ...offset(200, 14), heading: null, speed: 0, accuracy: 5 }
    for (let s = 1; s <= 30; s++) t.push({ ...stopped, at: end.at + s * 1000 })
    expect(t.get(end.at + 5000)).not.toBeNull()
    expect(t.get(end.at + 30000)).toBeNull()
  })

  it('after riding, keeps the direction through a long red light (no compass on a motorbike)', () => {
    const t = createTravelHeading()
    const ride = walk(300, 10, 11) // ~40 km/h
    ride.forEach((f) => t.push(f))
    const end = ride.at(-1)!
    const stopped = { ...offset(300, 110), heading: null, speed: 0, accuracy: 5 }
    for (let s = 1; s <= 90; s++) t.push({ ...stopped, at: end.at + s * 1000 })
    expect(t.get(end.at + 90_000)).toBeCloseTo(300, 0)
    expect(t.get(end.at + 20_000 + HOLD_VEHICLE_MS)).toBeNull()
  })

  it('crawling in traffic keeps the riding direction', () => {
    const t = createTravelHeading()
    const ride = walk(45, 10, 9)
    ride.forEach((f) => t.push(f))
    // 0.3 m/s with noisy courses from the phone
    const crawl = Array.from({ length: 20 }, (_, i) => ({
      ...offset(45, 90 + 0.3 * (i + 1)), heading: (i * 53) % 360, speed: 0.3, accuracy: 6, at: 10000 + (i + 1) * 1000,
    }))
    crawl.forEach((f) => t.push(f))
    expect(t.get(30000)).toBeCloseTo(45, 0)
  })

  it('a moped at 11 km/h keeps its direction through a stretch of poor GPS (no compass takeover)', () => {
    const t = createTravelHeading()
    const ride = walk(40, 15, 3)
    ride.forEach((f) => t.push(f))
    // 20 s of fixes worse than the accuracy limit, but still reporting the speed: the rider has not stopped
    const poor = walk(40, 20, 3, 15_000, 3 * 15).map((f) => ({ ...f, accuracy: 40, heading: null }))
    poor.forEach((f) => t.push(f))
    expect(t.get(poor.at(-1)!.at)).toBeCloseTo(40, 0)
  })

  it('a moped at 9 km/h keeps its direction through a long red light', () => {
    const t = createTravelHeading()
    const ride = walk(200, 15, 2.6)
    ride.forEach((f) => t.push(f))
    const last = ride.at(-1)!
    const stopped = { ...offset(200, 2.6 * 15), heading: null, speed: 0, accuracy: 5 }
    for (let i = 1; i <= 60; i++) t.push({ ...stopped, at: last.at + i * 1000 })
    expect(t.get(last.at + 60_000)).toBeCloseTo(200, 0)
  })

  it('does not start moving from GPS jitter while standing still', () => {
    const t = createTravelHeading()
    // Wanders a few metres around one spot, with noisy courses
    const jitter = [[0, 0], [3, 40], [2, 200], [4, 300], [1, 100], [3, 220], [2, 10], [4, 160]]
    jitter.forEach(([m, b], i) => t.push({ ...offset(b, m), heading: (b * 7) % 360, speed: 0.4, accuracy: 6, at: i * 1000 }))
    expect(t.get(8000)).toBeNull()
  })

  it('ignores fixes that are too inaccurate', () => {
    const t = createTravelHeading()
    const fixes = walk(45, 12).map((f) => ({ ...f, accuracy: 60 }))
    fixes.forEach((f) => t.push(f))
    expect(t.get(fixes.at(-1)!.at)).toBeNull()
  })

  it('reset forgets the direction', () => {
    const t = createTravelHeading()
    const fixes = walk(10, 10)
    fixes.forEach((f) => t.push(f))
    t.reset()
    expect(t.get(fixes.at(-1)!.at)).toBeNull()
    expect(HOLD_MS).toBeGreaterThan(0)
  })
})

describe('cameraShouldTurn', () => {
  it('ignores small wobbles', () => {
    expect(cameraShouldTurn(0, 8, false)).toBe(false)
    expect(cameraShouldTurn(350, 2, false)).toBe(false)
  })
  it('turns for a real change and keeps turning until lined up', () => {
    expect(cameraShouldTurn(0, 30, false)).toBe(true)
    expect(cameraShouldTurn(0, 5, true)).toBe(true)
    expect(cameraShouldTurn(0, 1, true)).toBe(false)
  })
  it('does not turn without a heading', () => {
    expect(cameraShouldTurn(0, NaN, true)).toBe(false)
  })
})
