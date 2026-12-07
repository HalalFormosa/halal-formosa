// src/utils/tabTourState.ts
//
// Progress of the first-open tutorials on the Search, Explore, Trip and Store tabs, kept in
// localStorage (works for guests, survives closing the app). One record, one entry per tab.
// Same rule as the first-scan tour (tourState.ts): the very first read decides. A new install
// (`firstOpenAt > 0`) gets every tab's tutorial; an install from before this existed gets none.
// Skipping or finishing ends a tab's tutorial for good until resetTabTours() (Settings
// "Replay tutorial", or the admin reset). If storage is unavailable the tutorials are treated as
// done: better none than one on every launch.

import { isRecentAccount } from '@/utils/tourState'

export type TabId = 'search' | 'explore' | 'trip' | 'store'

export type TabTourState =
    | { status: 'active'; step: number; replay?: boolean }
    | { status: 'skipped' }
    | { status: 'done' }

export const TAB_TOUR_KEY = 'hf_tab_tours'

export const TAB_TOUR_STEP_COUNT: Record<TabId, number> = {
    search: 3,
    explore: 3,
    trip: 3,
    store: 3,
}

const TABS = Object.keys(TAB_TOUR_STEP_COUNT) as TabId[]
const DONE: TabTourState = { status: 'done' }

type Record_ = Partial<Record<TabId, TabTourState>>

function valid(tab: TabId, value: unknown): TabTourState {
    const s = value as TabTourState | undefined
    if (s?.status === 'skipped' || s?.status === 'done') return s
    if (
        s?.status === 'active' &&
        Number.isInteger(s.step) &&
        s.step >= 0 &&
        s.step < TAB_TOUR_STEP_COUNT[tab]
    ) {
        return s
    }
    return DONE
}

/** The stored record, or null when nothing has been stored yet. Unreadable data counts as all done. */
function load(): Record_ | null {
    const raw = localStorage.getItem(TAB_TOUR_KEY)
    if (raw === null) return null
    try {
        const parsed = JSON.parse(raw)
        if (parsed && typeof parsed === 'object') return parsed as Record_
    } catch { /* fall through */ }
    return {}
}

function save(record: Record_): void {
    try {
        localStorage.setItem(TAB_TOUR_KEY, JSON.stringify(record))
    } catch { /* storage unavailable */ }
}

/** The stored state of one tab. The very first call (for any tab) decides for all tabs. */
export function readTabTour(tab: TabId, firstOpenAt: number): TabTourState {
    try {
        let record = load()
        if (!record) {
            record = {}
            for (const t of TABS) {
                record[t] = firstOpenAt > 0 ? { status: 'active', step: 0 } : DONE
            }
            save(record)
        }
        return valid(tab, record[tab])
    } catch {
        return DONE
    }
}

export function currentTabStep(tab: TabId, firstOpenAt: number): number | null {
    const state = readTabTour(tab, firstOpenAt)
    return state.status === 'active' ? state.step : null
}

/** Moves past `from`, but only when `from` really is the tab's current step. */
export function advanceTabTour(tab: TabId, from: number): TabTourState {
    try {
        const record = load()
        if (!record) return DONE
        const state = valid(tab, record[tab])
        if (state.status !== 'active' || state.step !== from) return state
        const next: TabTourState =
            from + 1 < TAB_TOUR_STEP_COUNT[tab]
                ? { status: 'active', step: from + 1, ...(state.replay ? { replay: true } : {}) }
                : DONE
        save({ ...record, [tab]: next })
        return next
    } catch {
        return DONE
    }
}

export function skipTabTour(tab: TabId): void {
    try {
        save({ ...(load() ?? {}), [tab]: { status: 'skipped' } })
    } catch { /* nothing to skip */ }
}

/** Replay (Settings, admin reset): every tab back to step 0, marked as a replay. */
export function resetTabTours(): void {
    const record: Record_ = {}
    for (const t of TABS) record[t] = { status: 'active', step: 0, replay: true }
    save(record)
}

/** True while the tab's tutorial is one the person (or an admin) asked for again. */
export function isTabReplay(tab: TabId): boolean {
    try {
        const state = valid(tab, load()?.[tab])
        return state.status === 'active' && state.replay === true
    } catch {
        return false
    }
}

/**
 * Which step of this tab's tutorial to show right now, or null. Needs the screen to be ready
 * (its targets on screen, nothing covering them) and, like the Home tour, hides from an account
 * older than 14 days unless it is a replay. A guest (no user) always qualifies.
 */
export function tabStepToShow(
    tab: TabId,
    opts: { ready: boolean; firstOpenAt: number; hasUser: boolean; userCreatedAt?: string | null; now?: number },
): number | null {
    if (!opts.ready) return null
    const step = currentTabStep(tab, opts.firstOpenAt)
    if (step === null) return null
    if (opts.hasUser && !isRecentAccount(opts.userCreatedAt, opts.now) && !isTabReplay(tab)) return null
    return step
}
