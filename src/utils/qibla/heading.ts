/**
 * Device heading from DeviceOrientation data, and the filter that steadies it.
 *
 * W3C orientation angles describe R = Rz(alpha) * Rx(beta) * Ry(gamma), mapping
 * device axes to an Earth frame (x = East, y = North, z = Up). When the phone
 * lies flat, the direction it "points" is its top edge; held upright it is the
 * back camera. We add both horizontal projections, so the heading
 * stays continuous from flat to upright with no flip at 45-90 degrees of tilt.
 */

const DEG = Math.PI / 180

export interface Tilt {
    /** Degrees the screen is tilted away from lying flat (0 = flat, 90 = upright). */
    fromFlat: number
    /** Unit-ish bubble offset for a spirit level, x right / y down, in [-1, 1]. */
    bubbleX: number
    bubbleY: number
}

/**
 * Heading (degrees clockwise from the reference north of `alpha`) of the
 * direction the phone points, for the given screen orientation angle.
 * Returns null when the pose is degenerate (the two cues point opposite ways).
 */
export function headingFromEuler(alpha: number, beta: number, gamma: number, screenAngle = 0): number | null {
    const a = alpha * DEG, b = beta * DEG, g = gamma * DEG
    const ca = Math.cos(a), sa = Math.sin(a)
    const cb = Math.cos(b), sb = Math.sin(b)
    const cg = Math.cos(g), sg = Math.sin(g)

    // Device axes in Earth frame (East, North) components
    const xE = ca * cg - sa * sb * sg, xN = sa * cg + ca * sb * sg
    const yE = -sa * cb, yN = ca * cb
    // Back of the device (-z)
    const bE = -ca * sg - sa * sb * cg, bN = -sa * sg + ca * sb * cg

    // "Up" of the screen as the user sees it (accounts for landscape)
    const s = Math.sin(screenAngle * DEG), c = Math.cos(screenAngle * DEG)
    const uE = s * xE + c * yE
    const uN = s * xN + c * yN

    // Weight the back-camera cue by how far the screen's top edge is raised:
    // 0 when flat or only rolled sideways, 1 when upright. With the top raised
    // both cues point the same way, so the sum is continuous.
    const uZ = s * (-cb * sg) + c * sb
    const w = Math.max(0, uZ)
    const pE = uE + w * bE
    const pN = uN + w * bN
    if (Math.hypot(pE, pN) < 1e-3) return null
    return (Math.atan2(pE, pN) / DEG + 360) % 360
}

export function tiltFromEuler(beta: number, gamma: number, screenAngle = 0): Tilt {
    const b = beta * DEG, g = gamma * DEG
    // Up-component of the screen normal (device +z)
    const nz = Math.cos(b) * Math.cos(g)
    const fromFlat = Math.acos(Math.min(1, Math.max(-1, nz))) / DEG
    // Bubble floats to the high side: gamma>0 = right edge down -> bubble left;
    // beta>0 = top edge up -> bubble up (negative y on screen).
    let bx = -Math.sin(g)
    let by = -Math.sin(b) * Math.cos(g)
    if (screenAngle) {
        const s = Math.sin(-screenAngle * DEG), c = Math.cos(-screenAngle * DEG)
        const rx = bx * c - by * s
        by = bx * s + by * c
        bx = rx
    }
    return { fromFlat, bubbleX: bx, bubbleY: by }
}

export function currentScreenAngle(): number {
    if (typeof screen !== 'undefined' && screen.orientation && typeof screen.orientation.angle === 'number') {
        return screen.orientation.angle
    }
    const legacy = typeof window !== 'undefined' ? (window as any).orientation : undefined
    return typeof legacy === 'number' ? legacy : 0
}

/**
 * One Euro filter on the heading's unit vector (Casiez et al., CHI 2012).
 * Strong smoothing while the phone is still (no jitter on the Kaaba marker),
 * little lag while the user turns. Works on (cos, sin) so 359->0 never spikes.
 */
export class HeadingFilter {
    private x = 0
    private y = 0
    private dx = 0
    private dy = 0
    private last = 0
    private ready = false

    constructor(
        private minCutoff = 0.6, // Hz: smoothing when still
        private beta = 1.4, // speed coefficient: responsiveness when turning
        private dCutoff = 1.0,
    ) {}

    reset() {
        this.ready = false
    }

    private static alpha(cutoff: number, dt: number) {
        const tau = 1 / (2 * Math.PI * cutoff)
        return 1 / (1 + tau / dt)
    }

    /** @returns filtered heading in [0, 360) */
    push(headingDeg: number, timeMs: number): number {
        const hx = Math.cos(headingDeg * DEG)
        const hy = Math.sin(headingDeg * DEG)
        if (!this.ready) {
            this.x = hx; this.y = hy; this.dx = 0; this.dy = 0
            this.last = timeMs
            this.ready = true
            return headingDeg
        }
        const dt = Math.min(0.5, Math.max(0.004, (timeMs - this.last) / 1000))
        this.last = timeMs

        const ad = HeadingFilter.alpha(this.dCutoff, dt)
        this.dx += ad * ((hx - this.x) / dt - this.dx)
        this.dy += ad * ((hy - this.y) / dt - this.dy)
        const speed = Math.hypot(this.dx, this.dy) // ~rad/s on the unit circle

        const a = HeadingFilter.alpha(this.minCutoff + this.beta * speed, dt)
        this.x += a * (hx - this.x)
        this.y += a * (hy - this.y)
        return (Math.atan2(this.y, this.x) / DEG + 360) % 360
    }
}

/** Tracks how noisy the raw heading is versus the filtered one (degrees RMS, exponentially weighted). */
export class JitterMeter {
    private v = 0
    push(diffDeg: number) {
        this.v = this.v * 0.94 + diffDeg * diffDeg * 0.06
        return Math.sqrt(this.v)
    }
    reset() { this.v = 0 }
}
