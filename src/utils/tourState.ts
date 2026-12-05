// src/utils/tourState.ts
//
// Progress of the first-scan tour, kept in localStorage so it works for guests and survives
// closing the app. A new install starts the tour once; skipping or finishing ends it for good
// until Settings → "Replay tutorial" calls resetTour(). If storage is unavailable the tour is
// treated as done: better no tour than one that shows on every launch.

export type TourStep = 'home-scan' | 'scan-photo' | 'verdict-colors'

export type TourState =
    | { status: 'active'; step: TourStep; replay?: boolean }
    | { status: 'skipped' }
    | { status: 'done' }

export const TOUR_STORAGE_KEY = 'hf_tour_state'

const ORDER: TourStep[] = ['home-scan', 'scan-photo', 'verdict-colors']
const NEW_ACCOUNT_DAYS = 14

const START: TourState = { status: 'active', step: 'home-scan' }
const DONE: TourState = { status: 'done' }

function load(): TourState | null {
    const raw = localStorage.getItem(TOUR_STORAGE_KEY)
    if (raw === null) return null
    try {
        const parsed = JSON.parse(raw) as TourState
        if (parsed?.status === 'active' && ORDER.includes(parsed.step)) return parsed
        if (parsed?.status === 'skipped' || parsed?.status === 'done') return parsed
    } catch { /* fall through */ }
    return DONE
}

function save(state: TourState): TourState {
    try {
        localStorage.setItem(TOUR_STORAGE_KEY, JSON.stringify(state))
    } catch { /* storage unavailable */ }
    return state
}

/** The stored state. The very first call decides: a new install (`firstOpenAt > 0`) starts the tour. */
export function readTourState(firstOpenAt: number): TourState {
    try {
        const stored = load()
        if (stored) return stored
        return save(firstOpenAt > 0 ? START : DONE)
    } catch {
        return DONE
    }
}

export function currentTourStep(firstOpenAt: number): TourStep | null {
    const state = readTourState(firstOpenAt)
    return state.status === 'active' ? state.step : null
}

/** Moves past `from`, but only when `from` really is the current step. */
export function advanceTour(from: TourStep): TourState {
    let state: TourState | null
    try {
        state = load()
    } catch {
        return DONE
    }
    if (!state) return DONE
    if (state.status !== 'active' || state.step !== from) return state
    const next = ORDER[ORDER.indexOf(from) + 1]
    return save(next ? { status: 'active', step: next, ...(state.replay ? { replay: true } : {}) } : DONE)
}

export function skipTour(): void {
    save({ status: 'skipped' })
}

/** Replay from Settings. Marked as a replay so the new-account check does not hide it. */
export function resetTour(): void {
    save({ status: 'active', step: 'home-scan', replay: true })
}

/** True while the tour running is one the person asked for from Settings. */
export function isReplayTour(): boolean {
    try {
        const state = load()
        return state?.status === 'active' && state.replay === true
    } catch {
        return false
    }
}

/** True for a guest (no date) and for accounts up to 14 days old; false when the date is unreadable. */
export function isRecentAccount(createdAt: string | null | undefined, now: number = Date.now()): boolean {
    if (createdAt === null || createdAt === undefined) return true
    const created = new Date(createdAt).getTime()
    if (!Number.isFinite(created)) return false
    return now - created <= NEW_ACCOUNT_DAYS * 86_400_000
}
