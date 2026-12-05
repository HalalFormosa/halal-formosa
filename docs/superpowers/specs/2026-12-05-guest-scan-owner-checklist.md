# Guest scan: owner checklist

Date: 2026-12-05. Status: code finished on branch `guest-scan`, switched off. Steps a, b, c, d, e, e2 DONE 2026-12-05 (migration applied; GUEST_IP_SALT set; all 8 edge functions deployed and smoke-tested; anonymous sign-ins on; network-address header verified). Steps f to i are still open.

e2 result (2026-12-05): called google-ocr as a test guest with a fake `X-Forwarded-For: 1.2.3.4`. Supabase's proxy sets `cf-connecting-ip` to the real caller address; the fake value did not reach the function at all, and `x-forwarded-for` held the real address plus a proxy address. `clientIp` picked the `cf-connecting-ip` value. The limit cannot be dodged with a fake header. Temporary log line removed (google-ocr v69), test guest deleted. Spec: `2026-12-05-guest-first-scan-design.md`. Audit: `2026-12-05-guest-scan-audit.md`.

## Change record (the database audit triggers skip changes made through SQL, so this is the only record)
- 2026-12-05 about 12:30 UTC: for the real-device test the owner confirmed the three fee confirmations (about $0.011 per scan, cap 2, switch on). `guest_scan_daily_cap` set to `'2'`, then `guest_scan_enabled` set to `'true'`, by SQL through the Supabase connector. To be switched off after the test: `guest_scan_enabled` back to `'false'` and cap back to `'0'`.
- 2026-12-05 after the real-device test: owner said testing is done. `guest_scan_enabled` set back to `'false'` and `guest_scan_daily_cap` to `'0'` by SQL through the Supabase connector. The 3 test guests and today's allowance rows were deleted. Also that day: `guest_scan_status` gained an optional `p_device` argument (device check before the photo).

## Where production stands today
- `enforce_ocr_auth` is `'true'`. Leave it as it is.
- 0 anonymous users exist.
- The `guest_scan_*` settings do not exist yet.

## The order matters
Anonymous sign-ins must be the second to last thing you turn on (step e). If they are enabled before the database change (b) and the edge functions (d) are live, anyone can create an anonymous account and use the paid text-reading call without any limit.

Every SQL file below is on disk in `supabase/` (that folder is git-ignored, so the files exist only on this computer). Run them in the Supabase SQL editor.

### a) Run the test file first
File: `supabase/pending/20261206_guest_scan_tests.sql`.
- It was checked against the audit. Read the comment at the top: before the migration is applied, paste the whole of `20261206_guest_scan.sql` at the marked line inside the file, then run everything.
- It starts a transaction and ends with a rollback, so nothing stays in the database.
- Every check must print `ok`. If anything prints `FAIL ...`, stop and send me the line. Do not go on.
- It needs one member account older than 31 days, one admin and one member with points, which production has.

### b) Apply the migration
File: `supabase/pending/20261206_guest_scan.sql`.
- Apply it at a quiet time (low traffic). It takes ACCESS EXCLUSIVE locks on 63 tables (the restrictive policies), so app requests touching those tables wait until it finishes. Run `set lock_timeout = '5s';` first in the same SQL editor session, so the migration gives up instead of queueing behind a busy table and blocking everyone behind it. If it times out, wait and run it again.
- The test file in step a) holds the same locks for as long as its transaction is open, until its final rollback. Run it at a quiet time too (with the same `set lock_timeout = '5s';` first), and do not leave it half-run.
- It refuses to run if one of the functions it replaces has changed since 2026-12-05.
- It ships OFF: `guest_scan_enabled` = `'false'` and `guest_scan_daily_cap` = `'0'`. Applying it lets no guest scan. `guest_scan_per_day` = `'1'` and `guest_scan_ip_per_day` = `'3'` are also added.
- About `guest_scan_ip_per_day` = 3: many people on a shared mobile network (carrier-grade NAT) or one office or campus Wi-Fi can appear as the same network address, so after 3 guest scans from that address in a day the others are refused (they see the sign-in card). Members are not affected. Watch for `ip` refusals in step i) and raise the number if it bites.
- It also adds blocks that keep any anonymous user out of everything except scanning (restrictive policies, a guard in 23 member functions, leaderboards and the admin user list skip guests, the Discord signup and activation notices skip guests).
- Check afterwards: Admin, Settings page, "Guest scan" section shows the four switches.

### c) Set the `GUEST_IP_SALT` secret
Supabase, Edge Functions, Secrets: add `GUEST_IP_SALT` with any long random string (40 or more characters). Without it `google-ocr` refuses every guest, by design. Do not reuse another secret.

### d) Deploy the edge functions
Deploy these eight: `google-ocr`, `google-translate`, `award-points-v2`, `purchase-cosmetic`, `sync-subscription`, `klook-create-order`, `mirror-avatars`, `notify-event`. `google-ocr` and `google-translate` do the metering; the other six now refuse anonymous users.

### e) Only after b, c and d: turn on anonymous sign-ins
Supabase, Authentication, Sign In / Providers: enable "Allow anonymous sign-ins".
- Do NOT turn on Supabase Auth CAPTCHA (Auth, Attack Protection) while anonymous sign-ins are on, unless the app is changed first. With CAPTCHA on, Supabase requires a captcha token on every sign-in, and the app calls `signInAnonymously` without one, so every anonymous sign-in fails. It fails safe (the visitor just lands on the sign-in page), but guest scanning would silently stop working for everyone. CAPTCHA is not a drop-in for this feature.
- With the switch still off (b), a guest who signs in anonymously cannot scan: the server refuses.

### e2) Check the network-address limit uses the real address (before switching on)
The limit of 3 guest scans per network address per day reads the caller's address from the request headers (`cf-connecting-ip`, then `x-real-ip`, then the last `X-Forwarded-For` entry). Which of these Supabase's proxy sets, and whether it appends the real address at the end of `X-Forwarded-For`, could not be verified from the code. Before step g):
1. After deploying `google-ocr` (d) and turning on anonymous sign-ins (e), temporarily add one line inside the guest block of `google-ocr` (just before `consume_guest_scan` is called) that logs these three headers and the result of `clientIp(req.headers)`, deploy it, and call `google-ocr` once as a test guest while sending a fake header, for example `X-Forwarded-For: 1.2.3.4`. With the switch still off the scan itself is refused; that is fine, the log line runs first and nothing is charged.
2. In the function logs, confirm the address the limit uses is your real public address, not `1.2.3.4`. If it is `1.2.3.4`, stop and tell me (the limit could then be dodged by sending a fake header).
3. Remove the log line and deploy again.

### f) Release the app version
Release the app version that contains the `guest-scan` branch (with its parent branches). It needs a real-device check of the guest path before store release (see "Not verified" below). With the switch off, signed-out users still see the normal sign-in page when they tap Scan.

### g) Money checks, then switch on
Do these in order. This is the only step that can cost money, so it needs three explicit confirmations from you (rule: fee changes).
1. Check today's Google Cloud Vision (text detection) and Google Cloud Translation prices on Google's pricing pages. The design assumes about $0.011 per scan, which is unverified.
2. Open Supabase, Usage, and check the monthly active users (MAU) against the plan limit. Anonymous users count as MAU, so a wave of guests can push the project into extra charges. Also check the current Google bill.
3. Give me the three confirmations: (1) the per-scan cost figure, (2) the daily cap number (the most metered guest scans across all guests in one UTC day), (3) the go-ahead to switch on. Note that cap N times the per-scan cost understates the worst case a little: each guest can also make up to 3 translation calls a day (only after a counted scan), and those are not counted in the cap. So the worst-case daily spend is N times the per-scan cost plus up to 3 translation calls for each guest who scanned that day.
4. Only then, in the admin Settings page, "Guest scan" section: set `guest_scan_daily_cap` to the agreed number, then switch `guest_scan_enabled` on. The cap first, so there is never a moment with the switch on and no ceiling (a cap of 0 refuses everyone).

### h) Schedule the weekly cleanup
`cleanup_stale_anonymous_users` deletes anonymous users older than 30 days with no scan in the last 30 days, and old allowance rows. The project already uses `pg_cron` (for example `daily-offer-code-reminders`), so run this once in the SQL editor:

```sql
do $$
begin
  if exists (select 1 from cron.job where jobname = 'weekly-cleanup-anonymous-users') then
    perform cron.unschedule('weekly-cleanup-anonymous-users');
  end if;
end $$;

select cron.schedule(
  'weekly-cleanup-anonymous-users',
  '0 3 * * 0',   -- Sundays 03:00 UTC (11:00 Taipei)
  $job$ select public.cleanup_stale_anonymous_users(30) $job$
);
```

Run it as the default `postgres` role (the function is granted to the service role and the cron job runs as postgres). Check the first run with `select * from cron.job_run_details order by start_time desc limit 5;`. You can also run `select public.cleanup_stale_anonymous_users(30);` by hand. It returns the number of users it deleted.

### i) Watch it for a week
- In the app's activity log, look for `guest_scan_blocked` events (they carry a reason such as `used`, `cap`, `attempts`, `device`, `ip`). Many `ip` refusals usually mean guests sharing a mobile network address. A lot of `cap` means real demand is being turned away or someone is trying to drain it.
- Check the Google Cloud bill daily for the first week, and the Supabase MAU.
- If the cost climbs faster than the cap says it should, switch off first (see below) and tell me.

## Switching it off, and undoing it
1. Fastest: admin Settings page, "Guest scan", switch `guest_scan_enabled` off (or set `guest_scan_daily_cap` to 0). Guests are refused at once; the app shows the normal sign-in page.
2. If you want anonymous accounts gone: turn off anonymous sign-ins in Supabase Auth, then run `select public.cleanup_stale_anonymous_users(0);`. The function clamps its argument to at least 1 day, so `0` acts as `1`: guests created in the last day are NOT removed. Run it again a day later to catch them.
3. Full undo, only if needed and only after step 1: run `supabase/rollbacks/20261206_guest_scan_rollback.sql`. It puts back every function the migration replaced (as they were on 2026-12-05) and removes the guest tables, policies and settings. It overwrites those functions, so do not run it if any of them were changed after the migration. Do step 2 before it if guests exist (it does not delete them).

## Not verified here (needs you or a device)
- A real guest scan has never run: anonymous sign-ins are off in production and the `guest_scan_status` function does not exist there yet. Everything on the guest path (scanner opens for a guest, one scan, the second scan refused, the notice on the scan screen, the first-scan tour steps for a guest) is covered by unit tests only, not by a real run.
- The database parts were never executed. Step a) is the first time they run.
- Strings in Arabic, Urdu and Thai need a native speaker to read them (also worth a glance: Bengali, Hindi, Tagalog, Turkish). Arabic uses a plural rule that does not handle the dual (the number 2).

## Things I found that are not part of this work
These exist today, independent of guest scanning. I did not change them.
- `google-translate` can be called by anyone, including with only the public anon key. This is the biggest open spend door: the guest translate limit can be bypassed by dropping the login. Older app versions may still call it that way, so closing it needs a decision.
- `ecpay` and `newebpay` (payments and logistics), `fetch-instagram` and `fetch-youtube` have no check on who calls them.
- `sync_user_achievements(uuid)` can be called by the public anon key for any user id.
- `record_visit`, `refund_cosmetic` and `log_unknown_scan` are granted to the anon role.
- The Discord signup notice will not fire when a guest later upgrades to a real account (the guest was created as anonymous, so the signup trigger skips it).
- When a guest signs in to an existing account, the anonymous user is left behind (no linking in v1); the weekly cleanup removes it after 30 days.
- The first-run profile screen, RevenueCat and push notifications stay off for guests.
- Native review is needed for the new Arabic, Urdu and Thai strings (and a look at Bengali, Hindi, Tagalog, Turkish); the Arabic plural for exactly 2 is not handled.
