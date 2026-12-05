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

import { TOUR_STORAGE_KEY } from '@/utils/tourState'
import { TAB_TOUR_KEY } from '@/utils/tabTourState'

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

/**
 * Admin testing: make this device count as a brand-new install that was just opened, and forget the
 * first-scan tour's and the four tab tutorials' progress, so they start again from step 1. Never throws.
 */
export function markAsNewInstall(now: number = Date.now()): void {
    try {
        localStorage.setItem(FIRST_OPEN_KEY, String(now))
        localStorage.removeItem(TOUR_STORAGE_KEY)
        localStorage.removeItem(TAB_TOUR_KEY)
    } catch { /* storage unavailable: nothing to reset */ }
    firstOpenAt = null
}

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
