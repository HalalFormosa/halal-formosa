/**
 * Qibla geodesy on the WGS84 ellipsoid.
 *
 * The Qibla is the initial azimuth of the shortest path (geodesic) from the
 * user to the Kaaba. Most apps use the spherical great-circle formula, which
 * is off by up to ~0.2 degrees because the Earth is an ellipsoid. We solve the
 * inverse geodesic problem with Vincenty's method (sub-millimetre accuracy)
 * and fall back to the spherical formula only in the rare case it does not
 * converge (points almost exactly antipodal to Makkah, in the Pacific).
 */

/** Centre of the Kaaba, Masjid al-Haram, Makkah (WGS84): 21°25′20.9″N 39°49′34.3″E. */
export const KAABA = { lat: 21.422487, lng: 39.826206 } as const

const A = 6378137.0 // metres
const F = 1 / 298.257223563
const B = A * (1 - F)
const DEG = Math.PI / 180

export interface GeodesicResult {
    /** Initial azimuth from the start point, degrees clockwise from true north, [0, 360). */
    azimuth: number
    /** Geodesic distance, metres. */
    distance: number
    /** Which method produced the result. */
    method: 'vincenty' | 'spherical'
}

export function normalizeDeg(d: number): number {
    return ((d % 360) + 360) % 360
}

/** Signed shortest rotation from a to b, in (-180, 180]. */
export function angleDiff(a: number, b: number): number {
    const d = ((((b - a) % 360) + 540) % 360) - 180
    return d === -180 ? 180 : d
}

export function sphericalInverse(lat1: number, lng1: number, lat2: number, lng2: number): GeodesicResult {
    const φ1 = lat1 * DEG
    const φ2 = lat2 * DEG
    const Δλ = (lng2 - lng1) * DEG
    const y = Math.sin(Δλ) * Math.cos(φ2)
    const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ)
    const azimuth = normalizeDeg(Math.atan2(y, x) / DEG)
    const h = Math.sin((φ2 - φ1) / 2) ** 2 + Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) ** 2
    const distance = 2 * 6371008.8 * Math.asin(Math.min(1, Math.sqrt(h)))
    return { azimuth, distance, method: 'spherical' }
}

export function vincentyInverse(lat1: number, lng1: number, lat2: number, lng2: number): GeodesicResult {
    const L = (lng2 - lng1) * DEG
    const U1 = Math.atan((1 - F) * Math.tan(lat1 * DEG))
    const U2 = Math.atan((1 - F) * Math.tan(lat2 * DEG))
    const sinU1 = Math.sin(U1), cosU1 = Math.cos(U1)
    const sinU2 = Math.sin(U2), cosU2 = Math.cos(U2)

    let λ = L
    let iter = 0
    let sinσ: number, cosσ: number, σ: number, cos2α: number, cos2σm: number, sinλ: number, cosλ: number

    for (;;) {
        sinλ = Math.sin(λ)
        cosλ = Math.cos(λ)
        const t1 = cosU2 * sinλ
        const t2 = cosU1 * sinU2 - sinU1 * cosU2 * cosλ
        sinσ = Math.sqrt(t1 * t1 + t2 * t2)
        if (sinσ === 0) return { azimuth: 0, distance: 0, method: 'vincenty' } // same point
        cosσ = sinU1 * sinU2 + cosU1 * cosU2 * cosλ
        σ = Math.atan2(sinσ, cosσ)
        const sinα = (cosU1 * cosU2 * sinλ) / sinσ
        cos2α = 1 - sinα * sinα
        cos2σm = cos2α !== 0 ? cosσ - (2 * sinU1 * sinU2) / cos2α : 0
        const C = (F / 16) * cos2α * (4 + F * (4 - 3 * cos2α))
        const λPrev = λ
        λ = L + (1 - C) * F * sinα * (σ + C * sinσ * (cos2σm + C * cosσ * (-1 + 2 * cos2σm * cos2σm)))
        if (Math.abs(λ - λPrev) < 1e-12) break
        if (++iter > 200 || Math.abs(λ) > Math.PI) {
            return sphericalInverse(lat1, lng1, lat2, lng2)
        }
    }

    const u2 = (cos2α * (A * A - B * B)) / (B * B)
    const Ak = 1 + (u2 / 16384) * (4096 + u2 * (-768 + u2 * (320 - 175 * u2)))
    const Bk = (u2 / 1024) * (256 + u2 * (-128 + u2 * (74 - 47 * u2)))
    const Δσ = Bk * sinσ * (cos2σm + (Bk / 4) * (cosσ * (-1 + 2 * cos2σm * cos2σm) -
        (Bk / 6) * cos2σm * (-3 + 4 * sinσ * sinσ) * (-3 + 4 * cos2σm * cos2σm)))
    const distance = B * Ak * (σ - Δσ)
    const α1 = Math.atan2(cosU2 * sinλ, cosU1 * sinU2 - sinU1 * cosU2 * cosλ)

    return { azimuth: normalizeDeg(α1 / DEG), distance, method: 'vincenty' }
}

/** Qibla bearing (true north) and distance to the Kaaba from a WGS84 position. */
export function qiblaFrom(lat: number, lng: number): GeodesicResult {
    return vincentyInverse(lat, lng, KAABA.lat, KAABA.lng)
}

/** 16-point compass label, e.g. 293.4 -> "WNW". */
export function compassPoint(deg: number): string {
    const points = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW']
    return points[Math.round(normalizeDeg(deg) / 22.5) % 16]
}
