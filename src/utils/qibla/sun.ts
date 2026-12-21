/**
 * Solar position (NOAA / Meeus low-precision algorithm, ~0.01 degree).
 *
 * Used as a sensor-free cross-check: the sun's azimuth is known exactly from
 * time and place, so the dial can show where the real sun should be. If the
 * on-screen sun lines up with the sun in the sky, the compass is trustworthy;
 * if not, there is magnetic interference nearby. It also gives a Qibla
 * reference on devices without a working compass.
 */

const DEG = Math.PI / 180

export interface SunPosition {
    /** Degrees clockwise from true north. */
    azimuth: number
    /** Degrees above the horizon (refraction-corrected). */
    elevation: number
}

export function sunPosition(date: Date, lat: number, lng: number): SunPosition {
    const jd = date.getTime() / 86400000 + 2440587.5
    const T = (jd - 2451545.0) / 36525

    const L0 = (280.46646 + T * (36000.76983 + T * 0.0003032)) % 360
    const M = 357.52911 + T * (35999.05029 - 0.0001537 * T)
    const e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T)
    const Mr = M * DEG
    const C = Math.sin(Mr) * (1.914602 - T * (0.004817 + 0.000014 * T)) +
        Math.sin(2 * Mr) * (0.019993 - 0.000101 * T) +
        Math.sin(3 * Mr) * 0.000289
    const trueLong = L0 + C
    const omega = 125.04 - 1934.136 * T
    const lambda = trueLong - 0.00569 - 0.00478 * Math.sin(omega * DEG)

    const eps0 = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60
    const eps = eps0 + 0.00256 * Math.cos(omega * DEG)

    const decl = Math.asin(Math.sin(eps * DEG) * Math.sin(lambda * DEG))

    const y = Math.tan((eps * DEG) / 2) ** 2
    const L0r = L0 * DEG
    const eqTime = 4 / DEG * (
        y * Math.sin(2 * L0r) - 2 * e * Math.sin(Mr) + 4 * e * y * Math.sin(Mr) * Math.cos(2 * L0r) -
        0.5 * y * y * Math.sin(4 * L0r) - 1.25 * e * e * Math.sin(2 * Mr)
    ) // minutes

    const utcMinutes = date.getUTCHours() * 60 + date.getUTCMinutes() + date.getUTCSeconds() / 60 + date.getUTCMilliseconds() / 60000
    let trueSolarTime = (utcMinutes + eqTime + 4 * lng) % 1440
    if (trueSolarTime < 0) trueSolarTime += 1440
    let hourAngle = trueSolarTime / 4 - 180
    if (hourAngle < -180) hourAngle += 360

    const φ = lat * DEG
    const H = hourAngle * DEG
    const cosZenith = Math.min(1, Math.max(-1,
        Math.sin(φ) * Math.sin(decl) + Math.cos(φ) * Math.cos(decl) * Math.cos(H)))
    const zenith = Math.acos(cosZenith)

    const azimuth = (Math.atan2(
        Math.sin(H),
        Math.cos(H) * Math.sin(φ) - Math.tan(decl) * Math.cos(φ),
    ) / DEG + 180 + 360) % 360

    let elevation = 90 - zenith / DEG
    // Atmospheric refraction (NOAA)
    if (elevation > -0.575 && elevation < 85) {
        const te = Math.tan(elevation * DEG)
        const refr = elevation > 5
            ? 58.1 / te - 0.07 / te ** 3 + 0.000086 / te ** 5
            : 1735 + elevation * (-518.2 + elevation * (103.4 + elevation * (-12.79 + elevation * 0.711)))
        elevation += refr / 3600
    } else if (elevation <= -0.575) {
        elevation += (-20.774 / Math.tan(elevation * DEG)) / 3600
    }

    return { azimuth, elevation }
}
