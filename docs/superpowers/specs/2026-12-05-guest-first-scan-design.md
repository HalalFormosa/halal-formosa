# One free scan per day for guests: design

Date: 2026-12-05. Status: implemented on branch `guest-scan`, switched off, waiting on the owner checklist (`2026-12-05-guest-scan-owner-checklist.md`). It also needs the three fee confirmations below before anything is switched on (rule: `fee-changes-triple-confirmation`).

## Intent and why
A person who is not signed in can scan one ingredient label per day without creating an account (owner's decision: the same daily reset as the signed-in limit of 5). After that scan they see "Sign in to scan more" and the usual sign-in options.

Why: in the last 90 days 60% of guests who tapped Scan Ingredients left at the sign-in page, and only 23% reached the scanner in that session. The owner also wants people to get a first useful result before being asked for anything.

## Goals
- A guest gets one real scan result per day with no account.
- The scan limit is enforced on the server (UTC day, like the signed-in limit), so it holds if someone clears app data or calls the function directly.
- Total possible spend on guest scans has a hard, owner-set ceiling per day, and can be switched off instantly.
- After the result the guest is invited to create an account, with the existing sign-in screen.

## Non-goals (v1)
- No more than one free scan per day, no guest scanning of barcodes, no guest access to anything else (points, contributions, profile, store, Pro).
- Carrying the guest's scan over into the new account (linking) is not in v1. The sign-up prompt must not promise to "save" anything.
- Not a change to the signed-in free limit (5 scans/day) or to Pro.

## Anti-goals (a failure even if it works)
- Becoming a free OCR service: anyone scripting anonymous sign-ins to burn Google quota.
- Guests showing up as real users: in leaderboards, point totals, admin user counts, push lists, RevenueCat customers, or mailing lists.
- A guest gaining any database permission that "signed in" currently grants (see the security audit).

## What the code does today (found while writing this)
- `/scan` sends guests to `/login?redirect=/scan` (router guard; `useAuthGate.ts`).
- `google-ocr` accepts a signed-in user's token or the server key, and rejects everything else only when `app_config.enforce_ocr_auth` is `'true'`. It is `'false'` today because older builds still call it with the anon key (see `supabase/pending/APPLIED_20261012_enforce_ocr_auth.sql`). Each call runs Google Vision and, when asked, Google Translate.
- The free limit of 5 successful scans per day is a database trigger (`check_daily_scan_limit`) on `ingredient_scan_logs`. The log row is written **after** the OCR call, so today the limit never stops OCR spend. Any guest limit has to be checked before the OCR call, inside `google-ocr`.
- Anonymous Supabase users have a real user id and the `authenticated` role, plus the JWT claim `is_anonymous = true`. So they pass the existing OCR token check, and they also pass any database rule that only says "signed in".
- I did not find where profile rows are created (no `handle_new_user` in `supabase/`), so how an email-less user is handled is unknown and must be checked first.

## Approaches considered
1. **Anonymous Supabase user, server-side one-scan allowance in `google-ocr`. Recommended.** Reuses the existing token check and the sign-in flow. The allowance is a small table checked and decremented before Google is called.
2. **A separate public OCR endpoint for guests, no account.** Rejected: it creates a new unauthenticated door to a paid service, with only IP address and device id to rely on.
3. **Client-only limit (a flag in local storage).** Rejected: clearing the app's data gives unlimited free scans, and each one costs money.

## Design (approach 1)
**Switches (in `app_config`, editable from the existing admin config page, which needs the new keys added to its allowlist):**
- `guest_scan_enabled` (`'true'/'false'`, default `'false'`): the instant off switch.
- `guest_scan_daily_cap` (number, owner chooses): maximum guest scans per UTC day across everyone. When reached, guests see the normal sign-in page with a "free scans are used up for today, sign up to continue" message.

**Guest flow:**
1. Guest taps Scan Ingredients and `guest_scan_enabled` is `'true'`: the app calls `signInAnonymously()` and goes to the scanner (otherwise today's sign-in redirect).
2. The scanner and OCR run as for any signed-in free user.
3. `google-ocr`, before calling Google: if the caller's JWT has `is_anonymous = true`, it atomically records one use in a new table `guest_scan_allowance` (key: user id; also device id on native via Capacitor `Device.getId()`, and a hash of the caller's IP address) and refuses with a distinct error code when that user, that device, that IP (limit set by the owner, default 3 per day) or the global daily cap has no allowance left. Refusal happens before any Google call.
4. The result screen shows as normal. Right below it a card: "Sign in to scan more" with the existing sign-in options.
5. A second scan attempt the same UTC day by the same guest (or device or network address) goes to the sign-in page with the message "Sign in to scan more". The allowance resets the next UTC day.

**Keeping guests out of everything else:** restrictive database policies using `(auth.jwt() ->> 'is_anonymous')::boolean` on every table and RPC that currently trusts "signed in" for writes or personal data (points, contributions, comments, profile, store, push, reports). The audit of those is the first implementation task and decides the list. Admin and analytics views exclude anonymous users.

**App side:** one helper `isGuestUser(user)` used by everything that runs on sign-in: profile setup, RevenueCat login, push registration and activity-log attribution must treat a guest as a guest. The tour (steps 2 and 3) works for guests unchanged.

**Cleanup:** a scheduled job deletes anonymous users older than 30 days that were never upgraded, so the table does not grow forever.

## Limits notice (owner's request)
A small, muted line under the scan method picker, so nobody is surprised by a limit:
"Not signed in: 1 scan a day. Signed in: 5 scans a day. Pro: unlimited."
- Shown to guests and signed-in free users; hidden for Pro users (they have no limit to explain).
- It says "a day" on purpose: the owner's first wording was "1 time", but the agreed limit resets daily, and the same daily reset already applies to the 5 scans, so the line must match what really happens.
- The numbers are checked against what the code does today: 5 a day for free signed-in users (database trigger `check_daily_scan_limit`) and unlimited for Pro (the trigger skips active subscribers; the limit sheet already says "unlimited scans"). The 1 is new and must be read from the same setting that enforces it, so the text can never disagree with the limit.
- It does not mention bonus scans (earned by contributing) so the line stays short; the existing contribution tip covers that.
- Small text (about 12 px), same muted colour as the other hints, strings in all 16 locales. The same words appear on the "Sign in to scan more" screen.

## Constraints
- Anonymous sign-ins must be switched on in the Supabase dashboard (production change, owner does it or approves it).
- Supabase's own anonymous sign-in rate limit per IP stays on; consider the CAPTCHA option if abuse appears.
- No new dependency. Strings in all 16 locales. Brand rules apply (no "certified" wording).

## Cost (all figures from memory; verify in the Google Cloud and Supabase consoles before confirming)
- Per guest scan: Google Vision text detection about $1.50 per 1,000 images after the monthly free allowance, plus Google Translate about $20 per million characters. A label of about 500 characters is roughly $0.01 for translation, so **about $0.011 per guest scan** (translation is the larger part). Free monthly allowances (1,000 Vision units, 500,000 translated characters) lower the real figure.
- Worst case is set by `guest_scan_daily_cap`: 100/day is about $1.10/day (about $33/month); 200/day about $66/month; 50/day about $17/month. Typical spend is lower because most days will not hit the cap.
- Supabase: anonymous users count as monthly active users. Pro includes a large allowance and the spend cap is on, so a Supabase overage is not possible without turning the cap off. Please confirm the current MAU on the Usage page.
- Nothing else adds cost: no AI summary for guests (that stays Pro).

## Business model
- B2C: guests who see a real result and then sign up become free users who can hit the existing "10 scans" Pro sheet and paywall. The funnel gets one more rung; the free and Pro lines do not change. Worship features stay free.
- B2B: none directly. Partner businesses benefit indirectly from more engaged users.
- Cost side: see Cost. Ceiling controlled by the daily cap and the off switch.

## Fee confirmations required before it is switched on
1. Per-scan cost accepted (about $0.011, to be verified).
2. The daily cap number chosen.
3. Final go-ahead to set `guest_scan_enabled` to `'true'` in production.
The code can be built and tested with the switch off before these are given.

## Success measures
Share of new installs with a successful scan in their first session; guest-to-account conversion after the scan; cost per guest scan and per new account; number of refused or blocked guest attempts (a sudden rise means abuse: switch it off).

## Left to the builder
Exact table and policy definitions; how the IP hash is salted and rotated; the audit results; the wording of the two messages; tests for the allowance function (one scan allowed, second refused, cap reached, switch off, a non-anonymous user unaffected).

## Calls made without the owner (check these)
- Limit of one scan per day per guest, per device and per network address (the IP limit is looser, default 3/day, because many people share a network), plus a global daily cap. One per day was the owner's choice. Trade-off to know: a returning guest can scan every day without ever signing up, so cost grows with returning guests and the pressure to sign up is lower than with a lifetime limit; the daily cap keeps the worst case fixed, and the limit can be changed to once-ever later without a rebuild.
- No linking of the guest scan to the new account in v1.
- Default switch state is off; building and merging does not turn it on.
- Enabling `enforce_ocr_auth` stays a separate decision (it waits on old app builds) and is not part of this work.
