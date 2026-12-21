/**
 * World Magnetic Model 2025 (WMM2025), degree/order 12.
 *
 * Phone compasses measure MAGNETIC north (iOS webkitCompassHeading reads
 * CLHeading.magneticHeading; Android's absolute orientation uses the
 * geomagnetic rotation vector). The Qibla bearing is a TRUE-north bearing, so
 * the magnetic declination at the user's position must be added to the sensor
 * heading. In Taiwan that is about -4 to -5 degrees, enough to point a whole
 * prayer row off target.
 *
 * Coefficients: NOAA NCEI / BGS WMM2025 (WMM.COF, epoch 2025.0, released
 * 11/13/2024, valid 2025.0 - 2030.0). Verified against NOAA's published
 * WMM2025 test values in tests/unit/utils/qibla.test.ts.
 */

export const WMM_EPOCH = 2025.0
export const WMM_VALID_UNTIL = 2030.0

// [n, m, g (nT), h (nT), gdot (nT/yr), hdot (nT/yr)]
const COF: ReadonlyArray<readonly [number, number, number, number, number, number]> = [
    [1, 0, -29351.8, 0.0, 12.0, 0.0],
    [1, 1, -1410.8, 4545.4, 9.7, -21.5],
    [2, 0, -2556.6, 0.0, -11.6, 0.0],
    [2, 1, 2951.1, -3133.6, -5.2, -27.7],
    [2, 2, 1649.3, -815.1, -8.0, -12.1],
    [3, 0, 1361.0, 0.0, -1.3, 0.0],
    [3, 1, -2404.1, -56.6, -4.2, 4.0],
    [3, 2, 1243.8, 237.5, 0.4, -0.3],
    [3, 3, 453.6, -549.5, -15.6, -4.1],
    [4, 0, 895.0, 0.0, -1.6, 0.0],
    [4, 1, 799.5, 278.6, -2.4, -1.1],
    [4, 2, 55.7, -133.9, -6.0, 4.1],
    [4, 3, -281.1, 212.0, 5.6, 1.6],
    [4, 4, 12.1, -375.6, -7.0, -4.4],
    [5, 0, -233.2, 0.0, 0.6, 0.0],
    [5, 1, 368.9, 45.4, 1.4, -0.5],
    [5, 2, 187.2, 220.2, 0.0, 2.2],
    [5, 3, -138.7, -122.9, 0.6, 0.4],
    [5, 4, -142.0, 43.0, 2.2, 1.7],
    [5, 5, 20.9, 106.1, 0.9, 1.9],
    [6, 0, 64.4, 0.0, -0.2, 0.0],
    [6, 1, 63.8, -18.4, -0.4, 0.3],
    [6, 2, 76.9, 16.8, 0.9, -1.6],
    [6, 3, -115.7, 48.8, 1.2, -0.4],
    [6, 4, -40.9, -59.8, -0.9, 0.9],
    [6, 5, 14.9, 10.9, 0.3, 0.7],
    [6, 6, -60.7, 72.7, 0.9, 0.9],
    [7, 0, 79.5, 0.0, -0.0, 0.0],
    [7, 1, -77.0, -48.9, -0.1, 0.6],
    [7, 2, -8.8, -14.4, -0.1, 0.5],
    [7, 3, 59.3, -1.0, 0.5, -0.8],
    [7, 4, 15.8, 23.4, -0.1, 0.0],
    [7, 5, 2.5, -7.4, -0.8, -1.0],
    [7, 6, -11.1, -25.1, -0.8, 0.6],
    [7, 7, 14.2, -2.3, 0.8, -0.2],
    [8, 0, 23.2, 0.0, -0.1, 0.0],
    [8, 1, 10.8, 7.1, 0.2, -0.2],
    [8, 2, -17.5, -12.6, 0.0, 0.5],
    [8, 3, 2.0, 11.4, 0.5, -0.4],
    [8, 4, -21.7, -9.7, -0.1, 0.4],
    [8, 5, 16.9, 12.7, 0.3, -0.5],
    [8, 6, 15.0, 0.7, 0.2, -0.6],
    [8, 7, -16.8, -5.2, -0.0, 0.3],
    [8, 8, 0.9, 3.9, 0.2, 0.2],
    [9, 0, 4.6, 0.0, -0.0, 0.0],
    [9, 1, 7.8, -24.8, -0.1, -0.3],
    [9, 2, 3.0, 12.2, 0.1, 0.3],
    [9, 3, -0.2, 8.3, 0.3, -0.3],
    [9, 4, -2.5, -3.3, -0.3, 0.3],
    [9, 5, -13.1, -5.2, 0.0, 0.2],
    [9, 6, 2.4, 7.2, 0.3, -0.1],
    [9, 7, 8.6, -0.6, -0.1, -0.2],
    [9, 8, -8.7, 0.8, 0.1, 0.4],
    [9, 9, -12.9, 10.0, -0.1, 0.1],
    [10, 0, -1.3, 0.0, 0.1, 0.0],
    [10, 1, -6.4, 3.3, 0.0, 0.0],
    [10, 2, 0.2, 0.0, 0.1, -0.0],
    [10, 3, 2.0, 2.4, 0.1, -0.2],
    [10, 4, -1.0, 5.3, -0.0, 0.1],
    [10, 5, -0.6, -9.1, -0.3, -0.1],
    [10, 6, -0.9, 0.4, 0.0, 0.1],
    [10, 7, 1.5, -4.2, -0.1, 0.0],
    [10, 8, 0.9, -3.8, -0.1, -0.1],
    [10, 9, -2.7, 0.9, -0.0, 0.2],
    [10, 10, -3.9, -9.1, -0.0, -0.0],
    [11, 0, 2.9, 0.0, 0.0, 0.0],
    [11, 1, -1.5, 0.0, -0.0, -0.0],
    [11, 2, -2.5, 2.9, 0.0, 0.1],
    [11, 3, 2.4, -0.6, 0.0, -0.0],
    [11, 4, -0.6, 0.2, 0.0, 0.1],
    [11, 5, -0.1, 0.5, -0.1, -0.0],
    [11, 6, -0.6, -0.3, 0.0, -0.0],
    [11, 7, -0.1, -1.2, -0.0, 0.1],
    [11, 8, 1.1, -1.7, -0.1, -0.0],
    [11, 9, -1.0, -2.9, -0.1, 0.0],
    [11, 10, -0.2, -1.8, -0.1, 0.0],
    [11, 11, 2.6, -2.3, -0.1, 0.0],
    [12, 0, -2.0, 0.0, 0.0, 0.0],
    [12, 1, -0.2, -1.3, 0.0, -0.0],
    [12, 2, 0.3, 0.7, -0.0, 0.0],
    [12, 3, 1.2, 1.0, -0.0, -0.1],
    [12, 4, -1.3, -1.4, -0.0, 0.1],
    [12, 5, 0.6, -0.0, -0.0, -0.0],
    [12, 6, 0.6, 0.6, 0.1, -0.0],
    [12, 7, 0.5, -0.1, -0.0, -0.0],
    [12, 8, -0.1, 0.8, 0.0, 0.0],
    [12, 9, -0.4, 0.1, 0.0, -0.0],
    [12, 10, -0.2, -1.0, -0.1, -0.0],
    [12, 11, -1.3, 0.1, -0.0, 0.0],
    [12, 12, -0.7, 0.2, -0.1, -0.1],
]

const N_MAX = 12
const A_WGS84 = 6378.137 // km
const F_WGS84 = 1 / 298.257223563
const E2_WGS84 = F_WGS84 * (2 - F_WGS84)
const RE = 6371.2 // geomagnetic reference radius, km
const DEG = Math.PI / 180

// Lay coefficients out as [n][m] once.
const G0: number[][] = []
const H0: number[][] = []
const GD: number[][] = []
const HD: number[][] = []
for (let n = 0; n <= N_MAX; n++) {
    G0.push(new Array(N_MAX + 1).fill(0))
    H0.push(new Array(N_MAX + 1).fill(0))
    GD.push(new Array(N_MAX + 1).fill(0))
    HD.push(new Array(N_MAX + 1).fill(0))
}
for (const [n, m, g, h, gd, hd] of COF) {
    G0[n][m] = g
    H0[n][m] = h
    GD[n][m] = gd
    HD[n][m] = hd
}

export function decimalYear(date: Date): number {
    const y = date.getUTCFullYear()
    const start = Date.UTC(y, 0, 1)
    const end = Date.UTC(y + 1, 0, 1)
    return y + (date.getTime() - start) / (end - start)
}

export interface MagneticField {
    /** North component, nT */
    x: number
    /** East component, nT */
    y: number
    /** Down component, nT */
    z: number
    /** Horizontal intensity, nT */
    h: number
    /** Total intensity, nT */
    f: number
    /** Declination (east positive), degrees */
    declination: number
    /** Inclination (dip, down positive), degrees */
    inclination: number
}

/**
 * Evaluate the main field at a geodetic position.
 * @param lat geodetic latitude, degrees
 * @param lng longitude, degrees
 * @param heightKm height above the WGS84 ellipsoid, km
 * @param year decimal year (clamped to the model's validity window)
 */
export function magneticField(lat: number, lng: number, heightKm = 0, year = decimalYear(new Date())): MagneticField {
    const t = Math.min(Math.max(year, WMM_EPOCH), WMM_VALID_UNTIL) - WMM_EPOCH

    // Geodetic -> geocentric spherical
    const phi = lat * DEG
    const sinPhi = Math.sin(phi)
    const cosPhi = Math.cos(phi)
    const rc = A_WGS84 / Math.sqrt(1 - E2_WGS84 * sinPhi * sinPhi)
    const p = (rc + heightKm) * cosPhi
    const zc = (rc * (1 - E2_WGS84) + heightKm) * sinPhi
    const r = Math.sqrt(p * p + zc * zc)
    const phiC = Math.asin(zc / r)

    const x = Math.sin(phiC) // cos(colatitude)
    let s = Math.cos(phiC) // sin(colatitude)
    if (s < 1e-10) s = 1e-10 // keep the pole finite

    // Schmidt semi-normalised associated Legendre functions and their
    // derivative with respect to colatitude.
    const P: number[][] = []
    const dP: number[][] = []
    for (let n = 0; n <= N_MAX; n++) {
        P.push(new Array(N_MAX + 1).fill(0))
        dP.push(new Array(N_MAX + 1).fill(0))
    }
    P[0][0] = 1
    for (let n = 1; n <= N_MAX; n++) {
        for (let m = 0; m <= n; m++) {
            if (n === m) {
                P[n][n] = n === 1 ? s : Math.sqrt((2 * n - 1) / (2 * n)) * s * P[n - 1][n - 1]
            } else {
                const prev2 = n >= 2 && m <= n - 2 ? P[n - 2][m] : 0
                P[n][m] = ((2 * n - 1) * x * P[n - 1][m] - Math.sqrt((n - 1) * (n - 1) - m * m) * prev2) /
                    Math.sqrt(n * n - m * m)
            }
        }
    }
    for (let n = 1; n <= N_MAX; n++) {
        for (let m = 0; m <= n; m++) {
            const below = m <= n - 1 ? P[n - 1][m] : 0
            dP[n][m] = (n * x * P[n][m] - Math.sqrt(n * n - m * m) * below) / s
        }
    }

    const lambda = lng * DEG
    let bx = 0
    let by = 0
    let bz = 0
    const ratio = RE / r
    let rn = ratio * ratio // (RE/r)^(n+2) with n starting at 1 -> multiply below
    for (let n = 1; n <= N_MAX; n++) {
        rn *= ratio
        for (let m = 0; m <= n; m++) {
            const g = G0[n][m] + t * GD[n][m]
            const h = H0[n][m] + t * HD[n][m]
            const cm = Math.cos(m * lambda)
            const sm = Math.sin(m * lambda)
            const gc = g * cm + h * sm
            // dP is d/d(colatitude); d/d(latitude) = -d/d(colatitude)
            bx += rn * gc * dP[n][m]
            by += rn * m * (g * sm - h * cm) * P[n][m]
            bz -= (n + 1) * rn * gc * P[n][m]
        }
    }
    by /= s

    // Rotate from geocentric to geodetic frame
    const psi = phiC - phi
    const X = bx * Math.cos(psi) - bz * Math.sin(psi)
    const Z = bx * Math.sin(psi) + bz * Math.cos(psi)
    const Y = by
    const H = Math.hypot(X, Y)

    return {
        x: X,
        y: Y,
        z: Z,
        h: H,
        f: Math.hypot(H, Z),
        declination: Math.atan2(Y, X) / DEG,
        inclination: Math.atan2(Z, H) / DEG,
    }
}

/** Magnetic declination in degrees (east positive). Add it to a magnetic heading to get a true heading. */
export function magneticDeclination(lat: number, lng: number, heightKm = 0, date = new Date()): number {
    return magneticField(lat, lng, heightKm, decimalYear(date)).declination
}
