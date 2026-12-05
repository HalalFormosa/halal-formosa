import { describe, it, expect } from 'vitest'
import { magneticField } from '@/utils/qibla/wmm'
import { qiblaFrom, vincentyInverse, sphericalInverse, angleDiff, compassPoint } from '@/utils/qibla/geodesy'
import { sunPosition } from '@/utils/qibla/sun'
import { headingFromEuler, tiltFromEuler, HeadingFilter } from '@/utils/qibla/heading'

describe('WMM2025 against NOAA test values', () => {
    // Date, height km, lat, lon, X, Y, Z, D  (NOAA WMM2025testvalues.pdf)
    const rows: Array<[number, number, number, number, number, number, number, number]> = [
        [2025.0, 0, 80, 0, 6521.6, 145.9, 54791.5, 1.28],
        [2025.0, 0, 0, 120, 39677.8, -109.6, -10580.2, -0.16],
        [2025.0, 0, -80, 240, 6117.5, 15751.9, -52022.5, 68.78],
        [2025.0, 100, 80, 0, 6216, 92.4, 52598.8, 0.85],
        [2025.0, 100, 0, 120, 37688.6, -96.2, -10152.1, -0.15],
        [2025.0, 100, -80, 240, 5907.6, 14780.3, -49540.7, 68.21],
        [2027.5, 0, 80, 0, 6500.8, 294.5, 54869.4, 2.59],
        [2027.5, 0, 0, 120, 39701.6, -167.4, -10381.8, -0.24],
        [2027.5, 0, -80, 240, 6200.7, 15730.3, -51783.7, 68.49],
        [2027.5, 100, 80, 0, 6196.7, 233.8, 52670.5, 2.16],
        [2027.5, 100, 0, 120, 37711.5, -148.7, -9969.8, -0.23],
        [2027.5, 100, -80, 240, 5984, 14760.1, -49317.7, 67.93],
    ]
    it.each(rows)('t=%s h=%s lat=%s lon=%s', (t, h, lat, lon, X, Y, Z, D) => {
        const f = magneticField(lat, lon, h, t)
        expect(f.x).toBeCloseTo(X, 0)
        expect(f.y).toBeCloseTo(Y, 0)
        expect(f.z).toBeCloseTo(Z, 0)
        expect(Math.abs(f.declination - D)).toBeLessThan(0.006)
    })

    it('gives Taiwan a westerly declination of about 4-5 degrees', () => {
        const taipei = magneticField(25.033, 121.5654, 0, 2026.9).declination
        expect(taipei).toBeLessThan(-3.5)
        expect(taipei).toBeGreaterThan(-5.5)
    })
})

describe('Qibla geodesy', () => {
    it("reproduces Vincenty's published Flinders Peak -> Buninyong example", () => {
        // Geoscience Australia: azimuth 306°52'05.37", distance 54 972.271 m
        const dms = (d: number, m: number, s: number) => Math.sign(d) * (Math.abs(d) + m / 60 + s / 3600)
        const r = vincentyInverse(
            dms(-37, 57, 3.7203), dms(144, 25, 29.5244),
            dms(-37, 39, 10.1561), dms(143, 55, 35.3839),
        )
        expect(r.method).toBe('vincenty')
        expect(Math.abs(r.azimuth - dms(306, 52, 5.37))).toBeLessThan(0.5 / 3600)
        expect(Math.abs(r.distance - 54972.271)).toBeLessThan(0.002)
    })

    it('gives Taipei a Qibla of about 286.6 degrees', () => {
        expect(qiblaFrom(25.0330, 121.5654).azimuth).toBeCloseTo(286.6, 0)
    })

    it('falls back to the sphere near the antipode without throwing', () => {
        const r = qiblaFrom(-21.422487, 39.826206 - 180)
        expect(Number.isFinite(r.azimuth)).toBe(true)
    })

    it('agrees with the spherical formula to within a quarter degree', () => {
        for (const [lat, lng] of [[25.03, 121.56], [40.71, -74.0], [-33.87, 151.21], [64.1, -21.9]]) {
            const e = vincentyInverse(lat, lng, 21.422487, 39.826206)
            const s = sphericalInverse(lat, lng, 21.422487, 39.826206)
            expect(e.method).toBe('vincenty')
            expect(Math.abs(angleDiff(e.azimuth, s.azimuth))).toBeLessThan(0.25)
        }
    })

    it('reports distance from Taipei to Makkah', () => {
        const km = qiblaFrom(25.0330, 121.5654).distance / 1000
        expect(km).toBeGreaterThan(8200)
        expect(km).toBeLessThan(8400)
    })

    it('labels compass points', () => {
        expect(compassPoint(293)).toBe('WNW')
        expect(compassPoint(359)).toBe('N')
        expect(angleDiff(350, 10)).toBe(20)
        expect(angleDiff(10, 350)).toBe(-20)
    })
})

describe('Sun position', () => {
    it('puts the sun almost due south at local solar noon in Taipei', () => {
        // 2026-06-21 ~04:00 UTC is roughly solar noon at 121.5E
        const p = sunPosition(new Date(Date.UTC(2026, 5, 21, 3, 56)), 25.033, 121.5654)
        expect(p.elevation).toBeGreaterThan(85)
        const p2 = sunPosition(new Date(Date.UTC(2026, 11, 21, 4, 0)), 25.033, 121.5654)
        expect(Math.abs(angleDiff(p2.azimuth, 180))).toBeLessThan(3)
        expect(p2.elevation).toBeGreaterThan(40)
        expect(p2.elevation).toBeLessThan(43)
    })

    it('stands over the Kaaba on the Rasd al-Qibla day', () => {
        // 28 May 2026 09:18 UTC: sun is near zenith in Makkah
        const p = sunPosition(new Date(Date.UTC(2026, 4, 28, 9, 18)), 21.422487, 39.826206)
        expect(p.elevation).toBeGreaterThan(89)
    })
})

describe('Device heading', () => {
    it('uses the top edge when flat', () => {
        expect(headingFromEuler(0, 0, 0)).toBeCloseTo(0, 6)
        expect(headingFromEuler(90, 0, 0)).toBeCloseTo(270, 6)
        expect(headingFromEuler(270, 0, 0)).toBeCloseTo(90, 6)
    })

    it('stays continuous from flat to upright', () => {
        for (const beta of [0, 20, 45, 70, 89, 90, 100]) {
            const h = headingFromEuler(300, beta, 0)!
            expect(Math.abs(angleDiff(h, 60))).toBeLessThan(1e-6)
        }
    })

    it('ignores side roll when flat-ish', () => {
        const h = headingFromEuler(300, 10, 25)!
        expect(Math.abs(angleDiff(h, 60))).toBeLessThan(15)
    })

    it('applies landscape screen rotation', () => {
        expect(headingFromEuler(0, 0, 0, 90)).toBeCloseTo(90, 6)
    })

    it('reports tilt', () => {
        expect(tiltFromEuler(0, 0).fromFlat).toBeCloseTo(0)
        expect(tiltFromEuler(90, 0).fromFlat).toBeCloseTo(90)
        expect(tiltFromEuler(20, 0).bubbleY).toBeLessThan(0)
    })

    it('filters jitter without lagging across north', () => {
        const f = new HeadingFilter()
        let out = f.push(358, 0)
        for (let i = 1; i < 60; i++) out = f.push(i % 2 ? 2 : 358, i * 16)
        expect(Math.abs(angleDiff(out, 0))).toBeLessThan(1.5)
    })
})
