// src/utils/firstOpen.ts
//
// When was the app first opened on this device? Used to keep old Home announcements
// (e.g. "Update 2.1.0 is here!") away from people who just installed the app: they never
// had the old version, and the sheet covers the Scan button on their very first screen.
//
// main.ts imports this file first, so the check below runs before anything else in the
// app writes to localStorage:
//  - empty storage            → a brand-new install: remember "now"
//  - storage already has data → an install from before this was added: remember 0, so
//                               it keeps seeing announcements exactly as before.

const FIRST_OPEN_KEY = 'hf_first_open_at'

function readOrRecord(): number {
    try {
        const stored = localStorage.getItem(FIRST_OPEN_KEY)
        if (stored !== null) {
            const n = Number(stored)
            return Number.isFinite(n) ? n : 0
        }
        const value = localStorage.length === 0 ? Date.now() : 0
        localStorage.setItem(FIRST_OPEN_KEY, String(value))
        return value
    } catch {
        return 0 // storage unavailable: behave as before
    }
}

let firstOpenAt: number | null = null

/** Milliseconds since epoch of this install's first open, or 0 for installs that predate the record. */
export function getFirstOpenAt(): number {
    if (firstOpenAt === null) firstOpenAt = readOrRecord()
    return firstOpenAt
}

/** True when an announcement was posted before this install existed, so it is old news here. */
export function isOlderThanInstall(createdAt: string | null | undefined): boolean {
    if (!createdAt) return false
    const posted = new Date(createdAt).getTime()
    return Number.isFinite(posted) && posted < getFirstOpenAt()
}

/** Test helper. */
export function _resetFirstOpenForTests() {
    firstOpenAt = null
}

getFirstOpenAt()
