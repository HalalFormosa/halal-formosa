# Tab tutorials (Search, Explore, Trip, Store): plan for approval

Date: 2026-12-05. Status: APPROVED by the owner 2026-12-05 (wording and open items settled). Building on branch `guest-scan`. Builds on the first-scan tour (`src/components/tour/`, `src/utils/tourState.ts`).

## Intent and why
New installs get a tour on Home that leads to the first scan. The other four tabs have nothing: a new user opening Search, Explore, Trip or Store has to find the filters, the navigation mode and the store's testing status alone. A short tutorial the first time each tab is opened, skippable and replayable, fixes that.

## Goals
- Each of the four tabs shows its own short tutorial (2 or 3 steps) the first time it is opened on a new install.
- Skipping or finishing a tab's tutorial ends it for that tab for good. Settings can bring it back; admins can reset it for testing.
- Store's tutorial says plainly that the Store is a testing version.
- Home's tutorial stays exactly as it is.

## Non-goals and anti-goals
- No videos, no new dependency, no server calls (progress lives on the device, like the first-scan tour).
- No tutorial for Qibla, Profile, Add Product or the scanners.
- Anti-goals: a tutorial that stacks on top of another one, covers the thing it explains, repeats every launch, or nags someone who skipped it.

## How it works (proposal)
- **State:** a new `src/utils/tabTourState.ts`. One localStorage record, `hf_tab_tours`, with a status per tab (`pending`, active step, `skipped`, `done`). Same rule as the first-scan tour: tabs start `pending` only on a new install (`getFirstOpenAt() > 0`) or after an admin reset; an existing install gets none.
- **Component:** a small generic `TabTourStep.vue` that reuses `TourSpotlight.vue` and `placeBubble`. The existing `TourStep.vue` is hard-wired to "Step n of 3" and to the three scan steps, so it is left alone; the new one takes the number of steps as a prop.
- **Shown when:** the tab is on screen, its target element is on screen, nothing covers it (a sheet, an ad banner), and this tab's status is active. One tutorial at a time: a tab's tutorial waits while any other tutorial bubble is showing.
- **Guests:** they see them too. A guest is a brand-new user, and none of the four tabs needs an account to browse.
- **Log:** `tab_tour_step_shown`, `tab_tour_next`, `tab_tour_skipped` (each with the tab name), so we can see where people skip.
- **Missing target:** like today, a target that never appears (for example an empty list) skips that step quietly.

## The steps (English draft, wording follows `docs/brand-guidelines.md`: short, friendly, no "certified")

**Search (tab label "Product"), 3 steps**
1. Search bar. "Search products" / "Type a product name or a barcode number to check its Halal status."
2. Filter button. "Narrow it down" / "Filter by store, category or Halal status, and sort the list." (Checked against the filter panel: stores, categories, statuses and sort.)
3. Barcode button (round carrot button). "Scan a barcode" / "Check a packaged product instantly."
   (A 4th step for the "+" button, "Not listed? Add it and earn XP", only if members and guests are both shown the button; check while building.)

**Explore, 3 steps**
1. Search bar. "Find places" / "Search for a place, an area or a kind of food."
2. Map/list button. "Map or list" / "Switch between the map and a list of places."
3. Locate-me button. "Find yourself" / "Tap once to find and follow you. Tap again for navigation mode: the map tilts and turns the way you move, and you can pick your map icon. Tap a third time to stop."

**Trip (tab title "Muslim-Friendly Trips"), 3 steps**
1. Search bar. "Search trips" / "Search by trip, destination or theme."
2. Filter button. "Filter and sort" / "Pick a category or city, and sort by New or Hot."
3. First trip card (waits for the list to load). "Who runs the trip" / "Each trip says who provides it. Official partners carry an Official Partner tag."

**Store, 3 steps**
1. Testing banner (the existing yellow banner; the step is skipped if the banner is switched off). "Store is a testing version" / "Store is in testing. Please don't make real purchases yet." (same words as the banner, `store.testPhaseDisclaimer`).
2. Search bar. "Browse the store" / "Search items from our community stores."
3. Cart and chat buttons. "Cart and chats" / "Your cart is here, and so are your chats with the stores."

## Tasks (each ends in something testable; unit tests written first for the logic)
1. `tabTourState.ts` + tests: new-install start, existing install gets none, step advance, skip, done, reset one tab, reset all, storage unavailable means done.
2. `useTabTourStep` + `TabTourStep.vue` + tests of the "visible" rules (ready, active step, no other tutorial showing).
3. Search wiring (data-tour attributes on the three targets) and check in the browser at 390 px.
4. Explore wiring, same check.
5. Trip wiring, same check.
6. Store wiring, same check, including the banner-off case.
7. Strings in all 16 locales (English first; the others machine-assisted and flagged for native review, as for the first-scan tour).
8. Settings "Replay tutorial" and both admin resets bring back the first-scan tour and all four tab tutorials (decided).
9. Real-device pass on a small and a large phone (bubble placement, ad banners, keyboard open on the search bars).

## Calls I made (change any of them)
- Tab tutorials are independent of the first-scan tour (a user who never scans still gets them), and never show together.
- DECIDED by the owner (2026-12-05): Skip ends only that tab's tutorial (no "skip all"). "Replay tutorial" in Settings replays everything (the Home scan tour and all four tab tutorials), and so does the admin reset.
- Guests see them.
- Home keeps its existing 3-step tour unchanged.

## Open items for the owner
- None. Wording approved as written above.

## Rulings while building
- One tutorial at a time is enforced by each screen's `ready` flag (true only while that tab is on screen), not by a global lock: tab pages and Home are never on screen together, so a lock would add code for no case.
- Explore: the steps run search, locate-me, then map/list (the plan had map/list second). Tapping map/list hides the locate-me button, so it must come last.
- One `TabTour.vue` per screen takes the whole list of steps, instead of one component per step.
- Tab tutorials hide for members whose account is over 14 days old, like the Home tour, unless it is a replay.

## Cost and business model (house rule for every feature plan)
- **Cost:** none. No server calls, no new service, no fee change, so the three-confirmation rule is not triggered.
- **B2C:** new users find the filters, navigation mode and trips sooner, which feeds engagement and the later Pro funnel. The tutorials do not mention Pro, prices or limits (brand rule: do not quote them).
- **B2B:** Trip and Store are where partner and merchant listings live; a short pointer ("Official Partner", "community stores") helps them get seen. Nothing is promised to anyone.
- **Worship features stay free:** Qibla and prayer times are untouched.
- **Islamic money rules:** nothing here involves interest, financing or paid placement.

## Risks
- Spotlight on a target hidden by an ad banner, the keyboard or a loading state: mitigated by the `ready` rule and the "missing target skips" rule, verified on device.
- Four tours on top of one tour can feel like a lot for a new user: kept to 3 steps each and skippable; judge from the `tab_tour_skipped` events after release.
