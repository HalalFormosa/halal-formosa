# First-scan tour Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show new installs a skippable, three-step tour that points at the real Scan button, the Take photo button, and then explains the four verdict colours after the first result.

**Architecture:** A pure state module (`tourState`) stores progress in localStorage; a pure geometry helper places the bubble; one `TourSpotlight` component draws the dimmed screen, cut-out and bubble around an element found by a `data-tour` attribute; a small `useTourStep` composable ties a screen to a step. Home, the scan screen and the verdict band each mount one spotlight. No library, no server calls.

**Tech Stack:** Ionic Vue + Capacitor, TypeScript, vue-i18n (16 locales), vitest.

**Spec:** `docs/superpowers/specs/2026-12-05-first-scan-tour-design.md`

## Global Constraints

- Only new installs: `getFirstOpenAt() > 0` (`src/utils/firstOpen.ts`). Old installs never see the tour.
- Skip on any step ends the tour permanently; only Settings "Replay tutorial" restarts it.
- No new dependency, no network call, no OCR call.
- Guests can see steps 1; steps 2 and 3 for a signed-in user only when the account is at most 14 days old (same constant as `useFirstScanCelebration.ts`).
- Verdict wording exactly as `docs/brand-guidelines.md` section 4: Halal, Muslim-friendly, Syubhah, Haram; never say "certified".
- All strings in all 16 locales under `src/locales/` (files use CRLF; insert text, don't re-serialise the JSON).
- Respect `prefers-reduced-motion` (no pulse animation).
- Commits: `git commit -s`, end the message with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- Run tests with `npx vitest run --exclude ".claude/**"`; type check with `npx vue-tsc --noEmit`.

## Review Focus

- A guest taps Scan on Home and hits the login wall: the tour must resume on the scan screen after sign-in, not restart or vanish.
- The target element is not on screen (for example "remember my scan method" skips the method picker): the step must skip forward, never hang or dim an empty screen.
- Storage unavailable (private mode): no tour at all, never an endless tour.
- Android hardware back and iOS swipe back while a bubble is showing: treated as Skip, no stuck overlay.
- Right-to-left languages (Arabic, Urdu): bubble stays inside the screen and text aligns correctly.
- Another sheet is open on Home (announcement, "10 scans" Pro sheet): the tour waits, never stacks on top.
- Phone rotated or keyboard opened during a step: the cut-out follows the element.

---

### Task 1: Tour state

**Files:**
- Create: `src/utils/tourState.ts`
- Test: `src/utils/tourState.test.ts`

**Interfaces:**
- Produces:
  - `type TourStep = 'home-scan' | 'scan-photo' | 'verdict-colors'`
  - `type TourState = { status: 'active'; step: TourStep } | { status: 'skipped' } | { status: 'done' }`
  - `const TOUR_STORAGE_KEY = 'hf_tour_state'`
  - `function readTourState(firstOpenAt: number): TourState` (first call with key absent: `firstOpenAt > 0` stores and returns active `home-scan`, otherwise stores and returns `done`; storage errors return `done`)
  - `function currentTourStep(firstOpenAt: number): TourStep | null`
  - `function advanceTour(from: TourStep): TourState` (only moves if `from` is the current step; `home-scan` to `scan-photo` to `verdict-colors` to `done`)
  - `function skipTour(): void`, `function resetTour(): void` (replay: stores active `home-scan`)
  - `function isRecentAccount(createdAt: string | null | undefined, now?: number): boolean` (true for no account/guest input `null`, false when older than 14 days or unparsable)

- [ ] **Step 1: Write the failing tests** in `src/utils/tourState.test.ts`, clearing `localStorage` in `beforeEach`: `starts for a new install` (`readTourState(1)` is `{status:'active',step:'home-scan'}`); `never starts for an old install` (`readTourState(0)` is `{status:'done'}`); `advance moves one step and ends` (home-scan, scan-photo, verdict-colors, done); `advance ignores a step that is not current`; `skip is permanent` (after `skipTour()`, `readTourState(1)` is `{status:'skipped'}`); `reset restarts` (after skip then `resetTour()`, `currentTourStep(1)` is `'home-scan'`); `storage that throws gives done` (spy `Storage.prototype.getItem` to throw: `readTourState(1)` is `{status:'done'}`); `isRecentAccount` true for 13 days, false for 15 days, false for `'garbage'`, true for `null`.
- [ ] **Step 2: Run** `npx vitest run src/utils/tourState.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement** the interface above in `src/utils/tourState.ts`. Store JSON under `TOUR_STORAGE_KEY`; wrap every storage access in try/catch.
- [ ] **Step 4: Run the same command.** Expected: all PASS.
- [ ] **Step 5: Commit** `feat(tour): state for the first-scan tour`.

### Task 2: Bubble placement

**Files:**
- Create: `src/utils/tourPlacement.ts`
- Test: `src/utils/tourPlacement.test.ts`

**Interfaces:**
- Produces: `interface Box { top: number; left: number; width: number; height: number }`, and `function placeBubble(target: Box, viewport: { width: number; height: number }, bubble: { width: number; height: number }, gap?: number): { top: number; left: number; side: 'above' | 'below' }` (default `gap` 12; 8 px minimum margin to every screen edge).

- [ ] **Step 1: Write the failing tests:** `goes below when there is room`; `goes above when the target is near the bottom`; `centres on the target`; `clamps to the left edge` (left is 8 for a target at left 0); `clamps to the right edge` (left + bubble.width equals viewport.width - 8); `picks the side with more room when neither fits` (above and below both too small: chooses the larger gap).
- [ ] **Step 2: Run** `npx vitest run src/utils/tourPlacement.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `placeBubble` in `src/utils/tourPlacement.ts` per the rules in the signature line.
- [ ] **Step 4: Run again.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(tour): bubble placement helper`.

### Task 3: Spotlight component and step composable

**Files:**
- Create: `src/components/tour/TourSpotlight.vue`
- Create: `src/composables/useTourStep.ts`
- Test: `tests/unit/composables/useTourStep.test.ts`

**Interfaces:**
- Consumes: Task 1 (`readTourState`, `advanceTour`, `skipTour`, `currentTourStep`, `isRecentAccount`, `TourStep`), Task 2 (`placeBubble`), `getFirstOpenAt` from `src/utils/firstOpen.ts`, `currentUser` from `src/composables/userProfile`, `ActivityLogService.log(event, detail)`.
- Produces:
  - `function useTourStep(step: TourStep, opts: { ready: Ref<boolean>; signedInOnly?: boolean }): { visible: ComputedRef<boolean>; next: () => void; skip: () => void; targetTapped: () => void }`. `visible` is true only when the stored state is active at `step`, `opts.ready` is true, and (for signed-in users) `isRecentAccount(currentUser.value?.created_at)` holds. `next` calls `advanceTour(step)` and logs `tour_next`; `skip` calls `skipTour()` and logs `tour_skipped`; `targetTapped` logs `tour_tapped_target` then advances. First time `visible` becomes true it logs `tour_step_shown`. Every log carries `{ step }`.
  - `TourSpotlight.vue` props: `{ selector: string; title: string; body: string | string[]; stepLabel: string; nextLabel: string; skipLabel: string }`; emits `next`, `skip`, `target-tap`. It finds the element with `document.querySelector(selector)`; if none is found within 600 ms it emits `next` once (silent skip forward). It draws four backdrop panels around the target (they block taps), leaves the target tappable (a tap emits `target-tap` and is not swallowed), shows the bubble from `placeBubble`, re-measures on window `resize`, `visualViewport` resize and with a `ResizeObserver` on the target, treats the Android back button (`document` `ionBackButton` event, priority above 100) as `skip`, uses `dir` from the document for RTL, and runs the pulse animation only when `prefers-reduced-motion` is not set.

- [ ] **Step 1: Write the failing tests** for `useTourStep`: `is hidden until ready`; `is hidden when the stored step is a different one`; `next advances and hides`; `skip hides for good and logs tour_skipped`; `hidden for a signed-in account older than 14 days`; `visible for a guest`. Mock `ActivityLogService.log` and `currentUser`.
- [ ] **Step 2: Run** `npx vitest run tests/unit/composables/useTourStep.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `useTourStep` in `src/composables/useTourStep.ts` and the component in `src/components/tour/TourSpotlight.vue` per the interface.
- [ ] **Step 4: Run tests and `npx vue-tsc --noEmit`.** Expected: PASS, no type errors.
- [ ] **Step 5: Commit** `feat(tour): spotlight component and step composable`.

### Task 4: Strings in all 16 locales

**Files:**
- Modify: `src/locales/*.json` (16 files)

**Interfaces:**
- Produces keys (English values shown; translate the other 15, native review advised for ar, ur, th): under a new top-level `tour` object: `stepLabel` "Step {n} of 3", `next` "Next", `skip` "Skip tour", `gotIt` "Got it", `home.title` "Scan your first label", `home.body` "Tap here to check the ingredients in seconds.", `photo.title` "Take a photo", `photo.body` "Point the camera at the ingredient list on the pack, then tap the shutter.", `verdict.title` "What the colours mean", `verdict.halal` "Halal: verified halal.", `verdict.muslimFriendly` "Muslim-friendly: no haram ingredients found. Not formally certified.", `verdict.syubhah` "Syubhah: doubtful. Check before you buy.", `verdict.haram` "Haram: contains haram ingredients."; and `settings.replayTour` "Replay tutorial".

- [ ] **Step 1: Run** the existing `tests/unit/i18n.spec.ts` first to see how it checks locales (note whether it checks key parity).
- [ ] **Step 2: Insert the keys** into every locale by text insertion (no JSON re-serialising), then confirm each file still parses.
- [ ] **Step 3: Run** `npx vitest run tests/unit/i18n.spec.ts`. Expected: PASS.
- [ ] **Step 4: Commit** `feat(tour): strings in all locales`.

### Task 5: Step 1 on Home and the Settings replay row

**Files:**
- Modify: `src/views/home/HomeView.vue` (the Scan Ingredients card, `@click="goScan"`, near line 218; the announcement sheet and `milestoneOpen` refs)
- Modify: `src/views/profile/SettingsView.vue` (add a "Replay tutorial" `ion-item` after the Scanning list)

**Interfaces:**
- Consumes: Task 3 `useTourStep`, `TourSpotlight`; Task 4 keys; Task 1 `resetTour`.
- Produces: attribute `data-tour="home-scan"` on the Scan Ingredients card.

- [ ] **Step 1: Add a component test** in `tests/unit/views/` (follow the neighbouring view tests' mocking style) asserting: spotlight shows on Home for a new install when no sheet is open; does not show while the announcement sheet or the milestone sheet is open; tapping the target logs `tour_tapped_target` and still calls `goScan`.
- [ ] **Step 2: Run it.** Expected: FAIL.
- [ ] **Step 3: Wire it:** `ready` = Home loaded and no sheet open. Add a Settings row that calls `resetTour()` and navigates to Home.
- [ ] **Step 4: Run the test and type check.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(tour): first step on Home, replay from Settings`.

### Task 6: Step 2 on the scan screen

**Files:**
- Modify: `src/views/scan/ScanIngredientsView.vue` (the "Take photo" `ion-button`, near line 285)

**Interfaces:**
- Consumes: Task 3; produces attribute `data-tour="scan-photo"` on the Take photo button.

- [ ] **Step 1: Add a test** asserting: the spotlight shows when the method picker is visible and the step is `scan-photo`; does not render (and advances silently) when the picker is not shown because the scan method is remembered; Next closes it without starting the camera.
- [ ] **Step 2: Run it.** Expected: FAIL.
- [ ] **Step 3: Wire it** with `ready` = picker visible. A tap on the real button logs `tour_tapped_target`, advances and then runs the normal camera flow unchanged.
- [ ] **Step 4: Run the test and type check.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(tour): second step on the scan screen`.

### Task 7: Step 3 after the first result

**Files:**
- Modify: `src/components/scan/VerdictBand.vue` (add `data-tour="verdict-band"` on the root)
- Modify: `src/views/scan/ScanIngredientsView.vue` (mount the third spotlight under the result)
- Modify: `src/composables/useFirstScanCelebration.ts`
- Test: `tests/unit/composables/useFirstScanCelebration.test.ts`

**Interfaces:**
- Consumes: Task 1 `currentTourStep`, Task 3.
- Produces: `celebrateFirstScan` skips only the toast (confetti rule unchanged) when `currentTourStep(getFirstOpenAt()) === 'verdict-colors'`.

- [ ] **Step 1: Write the failing tests:** `shows the toast when the tour is not on the colours step` (existing behaviour); `skips the toast but still fires confetti for Halal when the colours step is active`.
- [ ] **Step 2: Run** the new test file. Expected: FAIL.
- [ ] **Step 3: Implement** the toast skip, and mount the spotlight with the four lines from `tour.verdict.*`. `ready` = a result is on screen and the verdict transition (`playVerdictTransition`) has finished. Next on this step ends the tour (`done`).
- [ ] **Step 4: Run all tests and type check.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(tour): colours step after the first scan`.

### Task 8: End-to-end check and measurement note

**Files:**
- Modify: `docs/superpowers/specs/2026-12-05-first-scan-tour-design.md` (status line: implemented)

- [ ] **Step 1: Run** the full suite and type check. Expected: all PASS.
- [ ] **Step 2: Run the app** in the browser preview with `localStorage` cleared, and walk the three steps once with Next and once with taps, then Skip on each step in turn. Confirm: no nagging after skip, Settings replay restarts, Arabic layout is correct (switch language to `ar`), and the cut-out follows the target after resizing the window.
- [ ] **Step 3: Record** in the spec the query for the success metric: share of new installs with `scan_ingredients_success` in their first session (join on `activity_detail->>'install_id'`) and skip rate per step from the `tour_*` events.
- [ ] **Step 4: Commit** `docs(tour): mark implemented`.

---

## Self-review notes
- Spec coverage: three steps (Tasks 5, 6, 7), new installs only (Task 1), permanent skip and replay (Tasks 1, 5), events (Task 3), toast replacement (Task 7), cost nil (no network code anywhere), strings (Task 4), measurement (Task 8).
- Two calls beyond the spec, flagged for the owner: signed-in accounts older than 14 days never see steps 2 and 3 (covers a returning user on a new phone); a missing target silently skips forward.
