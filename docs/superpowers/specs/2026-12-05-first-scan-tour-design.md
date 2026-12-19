# First-scan tour: design

Date: 2026-12-05. Status: implemented on branch first-scan-tour (not pushed). Steps 2 and 3 and the Settings replay row still need a real signed-in device test.

## Intent and why
New installs get a short, skippable tour that teaches one thing: how to scan. Owner's reasoning: some people sign up to look around, not to scan, so the tour must never block browsing and must be easy to skip. It points at real buttons ("tap here"); each step is done either by tapping the highlighted element or by pressing Next.

Why it matters: the week's funnel work (guest scan wall: 60% leave, 23% reach the scanner) is about getting a first successful scan fast. A tour that delays the scan would work against that.

## Goals
- A new person finds the Scan button, picks a method, and understands the four verdict colours.
- Every step can be skipped; Skip ends the whole tour for good.
- Replayable from Settings.

## Non-goals
- No tour for Explore, Pray, Store or other features.
- Not shown to existing installs or to people who already scanned.
- No new server calls, no OCR calls, no new dependency.

## Anti-goals (failure even if it works)
- The tour delays the first scan or sits in front of the login wall.
- It covers the controls it is explaining, or traps the user (no way out).
- It nags: a skipped tour never comes back on its own.

## Constraints (from the code today)
- New installs are detectable: `hf_first_open_at` in `src/utils/firstOpen.ts` is 0 for installs that predate it.
- Home (`HomeView.vue`) has two scan buttons: Scan Ingredients (`goScan`, primary) and Scan Barcode (`goToSearchAndScan`). It can also open an announcement sheet and a "10 scans" Pro sheet on top; the tour must wait for those.
- Scan screen (`ScanIngredientsView.vue`) method picker: a large "Take photo" button, then "Other ways" tiles (gallery, auto, live; live is Pro and Android/iOS only).
- `useFirstScanCelebration.ts` already shows a toast (and confetti for Halal / Muslim-friendly) on a new account's first scan. Step 3 must not collide with it.
- Strings must exist in all 16 locales. Brand rules: verdict wording and colours as in `docs/brand-guidelines.md` section 4 (Halal, Muslim-friendly, Syubhah, Haram; don't present them as certified).

## Approaches considered
1. Highlights on the real screens, all up front. Rejected: it puts all steps in front of the first scan.
2. Illustrated cards only. Rejected: doesn't point at real buttons, which the owner asked for.
3. Highlights spread across the first scan. **Chosen by owner.**

## Design (chosen approach)
A single overlay component draws a dimmed screen with a cut-out around any element marked with a `data-tour="..."` attribute, plus a small bubble with text, a Next button and a Skip link. It is built in-house (no library); it measures the element's rectangle and re-measures on resize/rotation.

Steps:
1. **Home, "Scan ingredients" card.** Bubble: tap to scan. Tapping the card or pressing Next both go to the scan screen. Waits for any announcement or Pro sheet to close first.
2. **Scan screen, "Take photo" button.** Bubble: point the camera at the ingredient list. Tapping it starts the camera as normal; Next just closes the bubble. (Other methods are not explained: keep it to the main path.)
3. **First result.** After the first real scan result is on screen, a bubble under the verdict explains the four colours in one line each. It replaces the existing first-scan toast for people on the tour (confetti rule unchanged); people who skipped the tour still get the toast as today.

State and rules:
- Eligible when `getFirstOpenAt() > 0` (new install) and no stored tour state. Stored in localStorage as `hf_tour_state` (`done`, `skipped`, or the current step); no account needed, so it works for guests.
- Skip on any step sets `skipped` and nothing shows again. Finishing sets `done`.
- If the user leaves mid-tour (closes the app, navigates elsewhere), the tour does not nag: it resumes only when they next arrive at the screen the pending step belongs to.
- Settings gets a "Replay tutorial" row that resets the state and returns to Home.
- Respect reduced-motion (no animated pulse). Bubble text is localised; the highlight never blocks the back button or the tab bar.
- Activity log events: `tour_step_shown`, `tour_next`, `tour_tapped_target`, `tour_skipped` (step), `tour_done`, carrying the existing `install_id`, so we can measure effect on first-session scans.

## Business model and cost
- Running cost: none (static overlay, no server or OCR calls).
- B2C: more first scans and a clearer understanding of verdicts leads to more people reaching the "10 scans" Pro sheet and the Pro paywall. No change to what is free or Pro. Worship content untouched.
- B2B: none directly. Partner businesses benefit only indirectly from more engaged users.
- No fee-related change, so no fee confirmations are needed.

## Success
Share of new installs with a successful scan in their first session (join on `activity_detail->>'install_id'`), compared before and after; plus the skip rate per step (a step with a high skip rate needs rewording).

## Left to the builder
Exact bubble wording per language (English first, others translated, native review advised for Arabic, Urdu, Thai); bubble placement above or below the target depending on space; the precise way to wait for Home sheets to close; unit tests for the state rules.

## Calls made without the owner (check these)
- Built in-house, no library: keeps the app bundle small and avoids a dependency.
- Step 2 explains only "Take photo", not the other scan methods.
- Step 3 replaces the first-scan toast only when the tour is active.
- Skipping is permanent; only Settings brings it back.

## Measuring it (added when implemented)
- Events (all carry `{ step }`): `tour_step_shown`, `tour_next`, `tour_tapped_target`, `tour_skipped`. Skip rate per step = `tour_skipped` / `tour_step_shown` for that step. Note `tour_next` is also logged when a missing target moves the tour on.
- Success: share of new installs with a `scan_ingredients_success` in their first session, joined on `activity_detail->>'install_id'`, compared with installs before this release.
