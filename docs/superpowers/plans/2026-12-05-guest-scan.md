# One free scan per day for guests: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a person who is not signed in scan one ingredient label per day through an anonymous Supabase account, enforced on the server before any Google call, with a hard daily cap and an off switch, then ask them to sign in for more.

**Architecture:** A small database module (allowance table plus four functions and four `app_config` keys) decides who may spend; `google-ocr` and `google-translate` call it before Google is touched whenever the caller's JWT is anonymous; the app signs a guest in anonymously only when the owner's switch is on and the scanner is opened; restrictive policies keep anonymous users out of everything else. Everything ships switched off.

**Tech Stack:** Supabase (Postgres, Edge Functions on Deno), Ionic Vue + Capacitor, TypeScript, vitest.

**Spec:** `docs/superpowers/specs/2026-12-05-guest-first-scan-design.md`

## Global Constraints

- Ships **off**: `guest_scan_enabled = 'false'` and `guest_scan_daily_cap = '0'`. Merging and applying the SQL must not let any guest scan. Turning it on needs the owner's three fee confirmations (per-scan cost about $0.011 to verify, the cap number, the go-ahead); do not set the keys in production yourself.
- Limits (UTC day, like `check_daily_scan_limit`): per guest `guest_scan_per_day` (default `'1'`), per network address `guest_scan_ip_per_day` (default `'3'`), per device 1, global `guest_scan_daily_cap`.
- Never lock out or change signed-in users: free signed-in limit stays 5/day, Pro stays unlimited. A non-anonymous caller must never touch the guest tables.
- `enforce_ocr_auth` stays as it is (`'false'`); do not change it.
- Guest-facing wording: "Sign in to scan more". Limits notice: "Not signed in: 1 scan a day. Signed in: 5 scans a day. Pro: unlimited." (the 1 comes from `guest_scan_per_day`; the 5 from `DAILY_SCAN_LIMIT`). Hidden for Pro users. Brand rules: no "certified".
- Strings in all 16 locales under `src/locales/` (CRLF files; insert text, never re-serialise the JSON).
- SQL goes in `supabase/pending/` (owner applies; follow the existing `APPLIED_*` naming) with a rollback in `supabase/rollbacks/`. Production data is not reachable from this machine.
- Commits: `git commit -s`, end with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Tests: `npx vitest run --exclude ".claude/**"`; types: `npx vue-tsc --noEmit`.
- Branch: new branch `guest-scan` cut from `first-scan-tour`.

## Review Focus

- A guest clears the app's data (new anonymous user every time): the device, network and global limits still refuse.
- A signed-in free user and a Pro user are unaffected: no guest table is read or written for them.
- Switch off (default): `/scan` sends a guest to the sign-in page exactly as today.
- Guest's second scan the same day, and a guest who hits the global cap: they land on the sign-in page with "Sign in to scan more", never a spinner or a crash.
- OCR returns no text (bad photo): the scan is given back, but the attempt still counts (at most 3 attempts a day), so a failed photo does not cost the guest their one scan and cannot be farmed.
- Anonymous sign-in fails or the phone is offline: fall back to the normal sign-in page, no redirect loop.
- A guest calling `google-translate`, `analyze-product` or any other paid function directly is refused.
- A guest who then signs in with Google or email ends up as a normal user (not anonymous) and is not sent to the first-run profile screen as a guest, nor identified in RevenueCat or push as a guest.
- A guest never appears in leaderboards, point totals or admin user counts.

---

### Task 1: Audit what an anonymous user can reach

**Files:**
- Create: `supabase/pending/guest_scan_audit_queries.sql` (read-only queries, owner runs them)
- Create: `docs/superpowers/specs/2026-12-05-guest-scan-audit.md`

**Interfaces:**
- Produces: the audit file's **Allowed for guests** list (exactly: reading public data, `ingredient_scan_logs` insert, the scan RPCs the scanner already uses) and **Must block for guests** list (every table with a write policy or personal-data read for `authenticated`, every `security definer` RPC granted to `authenticated`, every edge function that spends money or writes). Tasks 2, 3 and 6 consume the Must block list.

- [ ] **Step 1: Write the queries**: policies on all `public` tables with their `roles` and `cmd`; functions granted `execute` to `authenticated`; the list of folders in `supabase/functions/` with whether each checks the caller.
- [ ] **Step 2: From the repo** (`supabase/migrations`, `supabase/pending`, `supabase/functions`) draft the two lists in the audit file, marking each line "repo-derived, confirm against production".
- [ ] **Step 3: Stop and hand the SQL file to the owner** to run in the SQL editor and paste the output into the audit file; reconcile it against the draft lists. Do not continue to Task 2 until the Must block list is confirmed.
- [ ] **Step 4: Commit** `docs(guest-scan): audit of what an anonymous user can reach`.

### Task 2: Database module (pending SQL, off by default)

**Files:**
- Create: `supabase/pending/20261206_guest_scan.sql`
- Create: `supabase/rollbacks/20261206_guest_scan_rollback.sql`
- Create: `supabase/pending/20261206_guest_scan_tests.sql` (owner runs inside a transaction that ends in `rollback`)

**Interfaces:**
- Produces (all `security definer`, `set search_path = public`):
  - table `guest_scan_allowance(day date, subject_type text check (subject_type in ('user','device','ip','global')), subject_key text, used int not null default 0, attempts int not null default 0, primary key (day, subject_type, subject_key))`, RLS on, no policies.
  - `consume_guest_scan(p_user uuid, p_device text, p_ip_hash text) returns jsonb` giving `{"allowed": bool, "reason": "ok"|"disabled"|"used"|"attempts"|"device"|"ip"|"cap"}`; takes `pg_advisory_xact_lock`, counts a refundable use and a non-refundable attempt for user, device, ip and global; granted to `service_role` only.
  - `release_guest_scan(p_user uuid, p_device text, p_ip_hash text) returns void` decrements `used` (never `attempts`, never below 0); `service_role` only.
  - `guest_scan_status() returns jsonb` giving `{"enabled": bool, "available_today": bool, "per_day": int}` for the caller (`auth.uid()`; `available_today` also false when the global cap is reached); granted to `anon` and `authenticated`.
  - `cleanup_stale_anonymous_users(p_days int default 30) returns int` deleting anonymous `auth.users` older than `p_days` days with no scan-log row in that period; `service_role` only.
  - `app_config` rows inserted if missing: `guest_scan_enabled 'false'`, `guest_scan_daily_cap '0'`, `guest_scan_per_day '1'`, `guest_scan_ip_per_day '3'`; `admin_set_app_config` extended with checks (`true`/`false`; non-negative integers; per-day 1 to 5).
  - Restrictive policies/`revoke`s for the Must block list from Task 1, using `coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false`.

- [ ] **Step 1: Write the SQL test file first**: with a fake anonymous uid: first consume with the switch off returns `disabled`; switch on and cap 0 returns `cap`; cap 5 then first consume `ok`; second consume same user returns `used`; release then consume returns `ok`; a fourth attempt in a day returns `attempts`; same device with a new uid returns `device`; fourth uid on one `p_ip_hash` returns `ip`; cap reached returns `cap`; `guest_scan_status()` reflects each; a signed-in uid never creates rows.
- [ ] **Step 2: Write the migration and rollback** to the interfaces above, then review both against the test file by reading.
- [ ] **Step 3: Hand the files to the owner** to run the test file (expected: every assertion prints `ok`, ends in rollback) before applying the migration.
- [ ] **Step 4: Commit** `feat(guest-scan): database module, off by default`.

### Task 3: Shared edge-function helpers and the two paid functions

**Files:**
- Create: `supabase/functions/_shared/guestScan.ts`
- Test: `tests/unit/guestScan.spec.ts` (first line `// @vitest-environment node`)
- Modify: `supabase/functions/google-ocr/index.ts` (auth block near lines 33-43 and the handler after the auth check)
- Modify: `supabase/functions/google-translate/index.ts`
- Modify: every other function the Task 1 Must block list names

**Interfaces:**
- Produces in `guestScan.ts`: `type GuestReason = 'ok'|'disabled'|'used'|'attempts'|'device'|'ip'|'cap'`; `clientIp(headers: Headers): string` (first entry of `x-forwarded-for`, else `''`); `hashIp(ip: string, salt: string): Promise<string>` (hex SHA-256 of `salt + ':' + ip`, `''` for an empty ip); `cleanDeviceId(raw: string | null): string` (trimmed, at most 100 characters of `[A-Za-z0-9._-]`, otherwise `''`); `guestRefusalBody(reason: GuestReason): { error: 'guest_scan_limit'; reason: GuestReason }`.

- [ ] **Step 1: Write the failing tests:** `clientIp takes the first address`; `clientIp is empty without the header`; `hashIp is stable and salted` (different salts differ; same input equal; empty ip gives ''); `cleanDeviceId rejects spaces and symbols`; `cleanDeviceId caps length at 100`; `guestRefusalBody carries the reason`.
- [ ] **Step 2: Run** `npx vitest run tests/unit/guestScan.spec.ts`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement** `guestScan.ts` per the signatures; run the tests. Expected: PASS.
- [ ] **Step 4: Gate `google-ocr`:** make `isAuthorizedCaller` also return the user (`admin.auth.getUser(token)`); when `user.is_anonymous` is true, build device and hashed ip, call `consume_guest_scan` through the admin client before any Google call, and answer HTTP 429 with `guestRefusalBody(reason)` when `allowed` is false; when the Google result has no text, call `release_guest_scan`. Non-anonymous and internal callers take the existing path unchanged. Read the salt from env `GUEST_IP_SALT` (missing salt: refuse guests, fail closed).
- [ ] **Step 5: Gate `google-translate` and the Task 1 list:** anonymous callers are allowed only when a `guest_scan_allowance` row for them exists for today with `attempts >= 1`, at most 3 translate calls per guest per day (reuse the `attempts` idea with a counter in the function's own check); every other paid function refuses anonymous callers with HTTP 403.
- [ ] **Step 6: Commit** `feat(guest-scan): gate the paid edge functions for anonymous callers`.

### Task 4: Client service and access decision

**Files:**
- Create: `src/services/GuestScanService.ts`
- Test: `tests/unit/services/GuestScanService.spec.ts`

**Interfaces:**
- Produces: `interface GuestScanStatus { enabled: boolean; availableToday: boolean; perDay: number }`; `getGuestScanStatus(): Promise<GuestScanStatus>` (RPC `guest_scan_status`; any error returns `{ enabled: false, availableToday: false, perDay: 1 }`); `isGuestUser(user: { is_anonymous?: boolean } | null | undefined): boolean`; `ensureGuestSession(): Promise<boolean>` (keeps an existing session, otherwise `supabase.auth.signInAnonymously()`; false on any failure); `type ScanAccess = 'allow' | 'guest' | 'login'`; `decideScanAccess(input: { hasSession: boolean; isGuestSession: boolean; guestEnabled: boolean; guestAvailable: boolean }): ScanAccess` (signed-in non-guest allows; guest session or none: `allow`/`guest` only while enabled and available, else `login`).

- [ ] **Step 1: Write the failing tests:** `decideScanAccess allows a signed-in user whatever the switch`; `switch off sends a visitor to login`; `switch on and available makes a new visitor a guest`; `an existing guest session is allowed while available`; `a guest with no allowance left goes to login`; `getGuestScanStatus falls back to disabled on an error`; `isGuestUser reads is_anonymous`; `ensureGuestSession returns false when anonymous sign-in fails and does not throw`.
- [ ] **Step 2: Run** the spec. Expected: FAIL.
- [ ] **Step 3: Implement** the service; run again. Expected: PASS.
- [ ] **Step 4: Commit** `feat(guest-scan): client service and access decision`.

### Task 5: Router: guests reach the scanner when allowed

**Files:**
- Modify: `src/router/index.ts` (route `/scan` near line 251, and the `beforeEach` guard from line 607)

**Interfaces:**
- Consumes: Task 4 `getGuestScanStatus`, `decideScanAccess`, `ensureGuestSession`, `isGuestUser`.
- Produces: route meta `guestScan: true` on `/scan` only (not `/scan/auto`, `/scan/live`, barcode or anything else).

- [ ] **Step 1: Add a test** (extract the guard's `/scan` branch into an exported pure function in the service if needed) covering: switch off keeps `/login?redirect=/scan`; switch on with no session signs in anonymously then continues; anonymous sign-in failure goes to `/login?redirect=/scan` (no loop); a guest with no allowance goes to `/login?redirect=/scan&reason=guest_limit`.
- [ ] **Step 2: Run it.** Expected: FAIL.
- [ ] **Step 3: Implement** the guard change so only routes with `meta.guestScan` consult the guest status; every other route behaves exactly as today.
- [ ] **Step 4: Run tests and type check.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(guest-scan): let allowed guests open the scanner`.

### Task 6: Treat guests as guests everywhere that runs on sign-in

**Files:** (inspect each; change only where a guest would be mistaken for a member)
- Modify: `src/main.ts` (`onAuthStateChange`, line 472), `src/composables/userProfile.ts`, `src/composables/useNotifications.ts` (line 291), `src/composables/useSubscriptionStatus.ts`, `src/App.vue` (line 530), `src/components/AppHeader.vue` (line 137), the first-run profile-setup redirect, `src/services/ActivityLogService.ts`.
- Test: `tests/unit/guestAwareness.spec.ts`

**Interfaces:**
- Consumes: Task 4 `isGuestUser`.

- [ ] **Step 1: Write failing tests** for each changed place's guard as a small pure function or a mocked-flow test: `a guest is not sent to profile setup`; `a guest is not identified in RevenueCat`; `a guest does not register for push`; `a guest's activity is logged as guest`; `a normal user is unchanged` for each.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement** the guards (an anonymous user skips profile load/setup, RevenueCat login, push registration and points; the header shows the sign-in button as for a visitor).
- [ ] **Step 4: Run the full suite and type check.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(guest-scan): guests are not treated as members`.

### Task 7: Scan screen: device id, the refusal, release and the result card

**Files:**
- Modify: `src/composables/useOcrPipeline.ts` (line ~311), `src/components/scan/AutoScanCamera.vue` (line ~456) (send header `x-device-id` from Capacitor `Device.getId()` on native), `src/views/scan/ScanIngredientsView.vue` (handle HTTP 429 `guest_scan_limit`), `src/views/auth/` login view (message for `reason=guest_limit`)
- Create: `src/components/scan/GuestSignInCard.vue`
- Test: `tests/unit/components/GuestSignInCard.spec.ts`

**Interfaces:**
- Produces: `GuestSignInCard` (no props; shows the title "Sign in to scan more" and a button that goes to `/login?redirect=/scan`; emits nothing). Guard against calling `logIngredientScan` side effects that assume a member.

- [ ] **Step 1: Write failing tests:** the card shows the translated title and button; pressing the button navigates to the login route with the redirect.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement** the card, the 429 handling (go to the login page with `reason=guest_limit`, never leave a spinner), and the device header (web sends none).
- [ ] **Step 4: Show the card** under the result only when `isGuestUser(currentUser)`; log events `guest_scan_started`, `guest_scan_blocked` (with `reason`), `guest_scan_signin_tapped`.
- [ ] **Step 5: Run the full suite and type check.** Expected: PASS.
- [ ] **Step 6: Commit** `feat(guest-scan): scan screen handles guests`.

### Task 8: Limits notice, strings and the admin switches

**Files:**
- Create: `src/components/scan/ScanLimitsNotice.vue`
- Modify: `src/views/scan/ScanIngredientsView.vue` (under the method picker), the login view (same notice), the admin config page that calls `admin_set_app_config` (add the four keys with their checks), `src/locales/*.json` (16 files)
- Test: `tests/unit/components/ScanLimitsNotice.spec.ts`, `tests/unit/guestScanLocales.spec.ts`

**Interfaces:**
- Produces: `ScanLimitsNotice` props `{ guestPerDay: number; freePerDay: number }`, hidden when the current user is Pro; text "Not signed in: {guest} scan a day. Signed in: {free} scans a day. Pro: unlimited." with correct plural forms per locale; new i18n keys `guestScan.notice`, `guestScan.signInTitle`, `guestScan.signInButton`, `guestScan.limitReached`.

- [ ] **Step 1: Write failing tests:** notice shows both numbers; hidden for Pro; locale test (same pattern as `tests/unit/tourLocales.spec.ts`) requires every `guestScan.*` key in all 16 files.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement** the component (about 12 px muted text), insert the strings by text insertion, wire the notice to `getGuestScanStatus().perDay` and `DAILY_SCAN_LIMIT`, and add the four keys to the admin config page.
- [ ] **Step 4: Run the full suite and type check.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(guest-scan): limits notice, strings and admin switches`.

### Task 9: Check, owner checklist and finish

**Files:**
- Create: `docs/superpowers/specs/2026-12-05-guest-scan-owner-checklist.md`
- Modify: `CHANGELOG.md`, `docs/superpowers/specs/2026-12-05-guest-first-scan-design.md` (status)

- [ ] **Step 1: Run the full suite and type check.** Expected: all PASS.
- [ ] **Step 2: Walk it in the browser** with the switch faked on through a local override: guest taps Scan and reaches the scanner; the notice shows; with it off the sign-in page appears as today; the tour steps 2 and 3 show for the guest.
- [ ] **Step 3: Write the owner checklist** in order: (a) Supabase Auth: enable anonymous sign-ins; (b) run the audit queries, then the Task 2 test file, then the migration; (c) set the `GUEST_IP_SALT` secret and deploy `google-ocr`, `google-translate` and the other gated functions; (d) verify the Google prices; (e) give the three fee confirmations and set `guest_scan_daily_cap` and `guest_scan_enabled`; (f) schedule `cleanup_stale_anonymous_users` weekly; (g) watch `guest_scan_blocked` and the Google bill for a week and switch off if it climbs.
- [ ] **Step 4: Update** the changelog and the design's status line; **Commit** `docs(guest-scan): owner checklist and changelog`.

---

## Self-review notes
- Spec coverage: one scan per day and message (Tasks 2, 3, 5, 7), server-side limits and cap and switch (2, 3, 8), guests kept out of everything else (1, 2, 3, 6), notice and strings (8), cleanup job (2, 9), fee confirmations and off-by-default (Global Constraints, 9), measures (7 events).
- Added beyond the spec, for the owner to check: a non-refundable attempt counter (3 per day) so a failed photo does not burn the guest's scan; `google-translate` is gated the same way because it is a second paid call; fail-closed when `GUEST_IP_SALT` is missing; the database parts need the owner at two points (Task 1 step 3, Task 2 step 3) because production is not reachable from here.
