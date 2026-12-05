# Guest scan: what an anonymous user can reach (audit)

Date: 2026-12-05. Status: DRAFT from the repo only. The production database was not queried.
Spec: `2026-12-05-guest-first-scan-design.md`. Owner queries: `supabase/pending/guest_scan_audit_queries.sql`.

## How to read this
An anonymous Supabase user has a real user id, the `authenticated` role and the JWT claim `is_anonymous = true`. Any rule that only says "signed in" (`to authenticated`, `auth.uid() = user_id`, a function with no `is_anonymous` check, an edge function that only calls `auth.getUser`) therefore lets a guest in.

Every line below is **repo-derived, confirm against production**. The repo holds 96 migrations and 5 pending files, but the base schema (user_profiles, point_logs, activity_log, products, locations, saved_*, store_*, and others) was created before the migrations folder, so its policies are not in the repo. Those tables are listed from what the app writes (`src/`) and are marked "policy not in repo".

Edge functions: the repo cannot show whether "Verify JWT" is on per function. With it on, the gateway accepts a guest's JWT. The owner reads the switch per function (see Q9 in the SQL file).

Not guest-relevant by themselves: policies and RPCs gated on `is_admin()`, `is_location_manager()`, `is_community_*` or `user_roles`. A guest has no role row, so they stay closed, but confirm no guest can be given a role by a trigger (Q4).

---

## Allowed for guests
(exactly the scan path; everything else is in the Must block list)

1. Reading public data: tables with `select using (true)` or `to anon, authenticated`, e.g. `products`, `locations`, `location_photos`, `location_menu_items`, `location_promotions`, `location_plans`, `location_reviews` (read), `achievement_definitions`, `referral_config`, `referral_campaigns`, `referral_campaign_tiers`, `news` (published), `ingredient_coverage_terms`, `ingredient_highlight_evidence`, `location_offers` (active), `communities` (verified), `events` (approved), `event_sponsors` (active). Public search RPCs: `search_products`, `search_locations`, `nearby_partner_locations`, `find_similar_products`, `get_event_counts`, `list_events`, `get_community`, `get_home_event_sponsor`, `product_verdict_info`, `location_owner_name`. (repo-derived, confirm against production)
2. `ingredient_scan_logs`: INSERT own row (policy "Users insert own scan logs", `to authenticated`, `user_id = auth.uid()`) and SELECT own rows (the free-limit check in `ScanLimitService` reads them). The row triggers `check_daily_scan_limit` (5 per day for free users). (repo-derived, confirm against production)
3. The scan RPCs and functions the scanner already uses: edge function `google-ocr` (the one new door, gets the guest allowance check in Task 3), `google-translate` (see Must block, it has no caller check today), RPC `log_unknown_scan` (barcode path, not used for guest label scans). (repo-derived, confirm against production)

Scanner side effects a guest will also trigger, which the plan must decide on (not blocked here, flagged):
- `activity_log` INSERT through `ActivityLogService` (policy not in repo; `guard_activity_log_insert` trigger exists). Guest rows would pollute analytics: decide allow-and-exclude or block.
- `user_scan_bonus` SELECT own (read by `ScanLimitService`; own-row read is harmless).
- `record_app_version` RPC (granted to `authenticated`, writes `user_app_versions`): runs at app start for any signed-in user.

---

## Must block for guests

### A. Tables with a write or personal-data read policy for `authenticated`/own-row
Each needs a restrictive policy `(auth.jwt() ->> 'is_anonymous')::boolean is not true`, or the equivalent, on the listed commands. (repo-derived, confirm against production)

In the repo (policy text seen):

| Table | Command | Policy / note |
|---|---|---|
| `location_reviews` | INSERT, UPDATE, DELETE | `auth.uid() = user_id` |
| `location_claims` | INSERT, SELECT own | `user_id = auth.uid()`; claim proofs are private documents |
| `contributor_applications` | INSERT, SELECT own | `auth.uid() = user_id` |
| `location_visits` | SELECT own (+ client UPDATE) | `auth.uid() = user_id` |
| `location_checkins` | SELECT own | `auth.uid() = user_id` |
| `user_achievements` | SELECT own | |
| `line_identities` | SELECT own | personal (LINE id) |
| `referral_codes`, `referral_redemptions`, `referral_rewards` | SELECT own | |
| `pro_subscriptions` | SELECT own | |
| `business_subscriptions` | SELECT own | |
| `user_scan_bonus` | SELECT own; client INSERT/UPDATE/UPSERT | guarded by trigger `trg_guard_user_scan_bonus`; the reward flow (`useScanQuotaReward`) writes it, so block guest writes |
| `product_stores` | INSERT own link; client DELETE/UPSERT | "Users can insert their own links" |
| `product_reports` | INSERT (own); SELECT own | |
| `location_reports` | INSERT (own); SELECT own | |
| `donations` | SELECT own | |
| `survey_questions` | SELECT (authenticated) | |
| `survey_answers` | SELECT own | survey writes go through RPCs (section B) |
| `community_follows`, `event_rsvps`, `event_attendance` | SELECT own | writes via RPCs (section B) |
| `partner_managers`, `location_owners` | SELECT own rows | |
| `storage.objects` | INSERT/SELECT/DELETE (claim proofs, `to authenticated`) | private proof documents |
| `storage.objects` | INSERT/UPDATE/DELETE (`event-covers`, location images, product images overwrite, news images) | several are role-gated (admin, owner, manager): confirm each, product-image overwrite is "uploader, contributor or admin" |

Policy not in repo (found only because the app writes them; read the real policies from Q1): `user_profiles` (UPDATE; has `guard_user_profile_sensitive_columns`), `point_logs` (insert policy was dropped 2026-10-06; read own), `activity_log` (INSERT), `user_roles`, `products` (INSERT/UPDATE/DELETE), `locations` (INSERT/UPDATE), `report_comments` (INSERT), `saved_items`, `saved_item_folders`, `saved_locations`, `saved_location_folders` (INSERT/UPDATE/DELETE), `notifications` and `user_notification_views` (UPDATE/UPSERT), `product_duplicate_dismissals` (UPSERT), `user_badge_cosmetics` (UPDATE), `merchant_applications`, `merchant_stores`, `store_orders`, `store_order_items`, `store_products`, `store_product_reviews`, `store_chat_conversations`, `store_chat_messages` (all writes), `halalify_phrases` (UPDATE), `user_app_versions`, `user_roles`, `app_config` (should be admin only), `news` (INSERT/UPDATE are admin-only by `is_admin()`, fine).

### B. `SECURITY DEFINER` RPCs granted to `authenticated`
A guest can call all of these today. Block by adding an `is_anonymous` check at the top of the function body (or a wrapper, as stage 2 did). The user-facing ones (first group) are the real risk. (repo-derived, confirm against production)

**User-facing, write or personal data (block):**
- Points, profile, account: `get_my_private_profile`, `delete_user_account`, `set_showcase_achievement`, `sync_user_achievements`, `get_user_achievement_counts`, `record_app_version`, `get_user_activity_logs`, `get_user_last_device`, `get_user_last_session`, `get_user_recent_searches`, `get_user_recent_products`, `get_user_recent_places` (self-only wrappers; `p_user_id` must equal the caller), `retract_point_log` (admin only), `refund_cosmetic`, `get_point_logs_with_users`.
- Referral: `generate_referral_code_for_user`, `redeem_referral_code`, `get_my_referral_summary`, `get_active_referral_campaign`.
- Offers and codes: `get_my_offer_code`, `get_my_offer_status`, `list_my_offers`, `list_my_redemptions`, `redeem_offer_code`, `check_offer_code`, `record_offer_follow`, `accept_my_pending_owner_invites`.
- Places: `check_in_location`, `get_checkin_next_at`, `record_visit`, `find_reviewable_locations_near`, `save_location_draft`, `publish_location_draft`.
- Communities and events: `apply_community`, `follow_community`, `unfollow_community`, `submit_event`, `save_event`, `cancel_event`, `rsvp_event`, `record_event_walkin`, `check_in_event`, `check_in_event_gps`, `check_in_by_pass`, `report_event`, `respond_event_sponsor`, `get_event_pass`, `get_my_event_history`, `get_my_community_events`, `get_my_community_limits`, `get_event_door_code`, `get_event_room`, `add_community_manager`, `remove_community_manager`, `update_my_community`.
- Survey: `survey_get_card`, `survey_get_flow`, `survey_submit_answer`, `survey_dismiss` (survey grants not seen in the repo for the last three; confirm).
- Store: `update_store_product_rating` (store rating, open follow-up in the RPC audit), `increment_store_product_view`, `increment_trip_view`, `merge_products`.

**Owner and partner tools (role-gated inside, still block as defence in depth):** `update_location_as_owner`, `set_location_quick_actions`, `update_my_offer`, `update_my_offer_schedule`, `update_my_partner`, `void_offer_redemption`, `list_offer_redemptions`, `get_offer_report`, `get_business_analytics`, `get_my_branch_quota`, `get_my_merchant_sender`, `is_partner_owner`, `can_manage_partner`, `get_community_insights`, `get_event_insights`, `get_event_attendees`, `get_event_attendance`, `is_community_owner`, `is_community_member_manager`, `is_community_female_contact`.

**Admin RPCs (gated by `is_admin()` inside; a guest is not admin, so these stay closed, but confirm each body calls `_admin_guard`/`is_admin`):** `admin_*` (about 35 functions: offers, referral campaigns, audit log, user contacts, app version stats, community and event review, sponsors, quotas, tiers), `approve_claim`, `reject_claim`, `approve_contributor_application`, `reject_contributor_application`, `review_location_edit_request`, `get_admin_user_list`, `get_admin_user_summary`, `analytics_dashboard_overhaul`.

**Already closed to `authenticated` (server only, verify in production with Q3):** `increment_points`, `purchase_cosmetic_rpc`, `backfill_last_sign_in`, `get_unknown_barcode_digest`, `apply_pro_subscription`, `apply_owner_business_tier`, `set_pro_subscription_refunded`, `process_referral_conversion`, `claim_pending_milestone_grants`, `auto_finalize_referral_campaigns`, `get_business_weekly_digests`, `get_pending_visit_prompts`, `mark_visit_prompted`, `consume_ai_explanation_quota`, `refund_ai_explanation_quota`, `sync_user_pro_status`, `pro_reconcile_candidates`, `purge_event_names`, `get_user_place_preferences`.

**Likely callable by guests and anon, needs a decision (not in the repo):** `get_for_you_products`, `get_user_product_preferences`, `find_nearby_similar_locations`, `log_unknown_scan` (writes unknown barcodes), `get_location_facility_summary`, `search_products`/`search_locations` (public reads, fine). Q3 lists these with their grants.

### C. Edge functions that spend money or write
Caller check as seen in the code. "Guest passes" means it only calls `auth.getUser` (or Verify JWT), which accepts an anonymous user. (repo-derived, confirm against production)

| Function | Spends / writes | Checks the caller? | Action |
|---|---|---|---|
| `google-ocr` | Google Vision + Translate | Only when `app_config.enforce_ocr_auth = 'true'` (currently `'false'`); then a user token (guest passes) | Task 3: allowance check before any Google call |
| `google-translate` | Google Translate | **No.** No auth, CORS `*`, 5000 chars per call. Anyone with the public anon key can spend | Must be closed or limited; scanner calls it as fallback and in the live verdict |
| `generate-ai-explanation` | OpenAI | Yes: user token, Pro role, daily quota. A guest is not Pro | Already blocks guests |
| `analyze-product` | Google Translate, calls `google-ocr` | Yes: server key only | None |
| `award-points-v2` | writes `point_logs`, increments points | Yes: user token only (guest passes) | Block guests |
| `purchase-cosmetic` | spends points | Yes: user token only (guest passes) | Block guests |
| `sync-subscription` | RevenueCat read, writes Pro status | Yes: user token only (guest passes) | Block guests |
| `klook-create-order` | creates a booking, calls Klook | Yes: user token only (guest passes) | Block guests |
| `mirror-avatars` | storage + profile write | Yes: user token only (guest passes) | Block guests |
| `notify-event` | OneSignal push | Yes: admin, server, or a signed-in submitter with rate limits | Block guests from the submitter path |
| `ecpay-payment`, `newebpay-payment` | writes `store_orders.merchant_trade_no`, builds a payment | **No** (takes any `orderId`) | Needs a caller check, independent of guests |
| `ecpay-logistics`, `newebpay-logistics` | writes `store_orders`, calls logistics API | **No** (actions `create_order`, `print_label`) | Needs a caller check, independent of guests |
| `newebpay-logistics-notify` | callback, 32 lines | **No** | Confirm it does nothing |
| `fetch-instagram`, `fetch-youtube` | writes post tables, uses API quota | **No** | Add cron secret like `fetch-tiktok` |
| `fetch-tiktok` | RapidAPI quota, writes | Yes: `x-cron-secret` | None |
| `line-login` | creates users and sessions | LINE code exchange (not a JWT) | None for guests |
| `verify-captcha` | Google reCAPTCHA call | Public by design | None |
| `ecpay-callback`, `ecpay-logistics-status`, `newebpay-notify` | writes orders | Gateway signature or hash | None |
| `line-webhook`, `revenuecat-webhook` | writes | Provider signature or secret | None |
| `ops-daily-report`, `reconcile-pro-status`, `scan-digest`, `send-*`, `weekly-business-digest` | email, push, writes | Cron secret | None |
| `sitemap` | reads | Public by design | None |
| `migrate-claim-proofs` | none | Retired (always 410) | Delete the folder when convenient |

Several of these (`google-translate`, `ecpay-*`, `newebpay-*` payment/logistics, `fetch-instagram`/`fetch-youtube`) have no caller check today whether or not guests exist. They are existing exposure, not caused by this feature; they are listed because a guest account makes abuse cheaper (the public anon key was already enough to call them).

---

## Open questions for the owner
1. Is "Verify JWT" on for `google-ocr`, `google-translate`, `award-points-v2`, `purchase-cosmetic`, `sync-subscription`, `klook-create-order`, `mirror-avatars`, `notify-event`?
2. What trigger on `auth.users` creates the profile row, and does it cope with a user with no email (Q4)?
3. Real policies on the base tables listed in A "policy not in repo" (Q1, Q2).
4. Which functions in Q3 have `checks_caller = false` and `security_definer = true`?
5. Are anonymous sign-ins already enabled in production (Q7)?

---

## Production output (read-only queries run 2026-12-05 through the Supabase connector, project halal-formosa)

Q7: 2,235 users, 0 anonymous, 1 without email. Anonymous sign-ins have never been used.
Q8: `enforce_ocr_auth` = `'true'` in production (the repo comments said `'false'`; the plan's "stays `'false'`" is wrong, the rule is simply: do not change it). `guest_scan_*` keys do not exist yet.
Q4 (triggers on `auth.users`): `handle_new_user` inserts `user_roles(role 'user')` and `user_profiles(donor_type 'Free')`; `sync_user_profiles` upserts a profile with `email = new.email` (null for a guest, safe); plus Discord notify triggers `notify_discord_on_activation`, `notify_discord_on_signup_webhook` and `sync_last_sign_in`. So an anonymous user would get a `user_roles` row and a `user_profiles` row exactly like a member, and would fire the Discord signup webhook (needs a guest guard, see below).
Q2: every public table grants INSERT/UPDATE/DELETE to `authenticated` (Supabase default); RLS is on everywhere except `spatial_ref_sys` (PostGIS, harmless). So RLS policies alone decide access.
Q1 (write policies for `authenticated`/`public`): **no policy mentions `is_anonymous`.** Write policies keyed only on `auth.uid() = user_id` that a guest would pass: `activity_log` insert (`true`), `contributor_applications`, `klook_bookings`, `location_claims`, `location_reports`, `location_reviews`, `location_visits`, `locations` insert (`true`), `merchant_applications`, `merchant_stores`, `notifications`, `product_reports`, `product_stores`, `products` insert (`true`) and update (`added_by`), `report_comments`, `saved_*` (items, folders, locations), `store_chat_*`, `store_orders`, `store_order_items`, `store_product_reviews`, `user_badge_cosmetics`, `user_notification_views`, `user_profiles` insert/update, `user_roles` insert (role `'user'` only), `user_scan_bonus` insert/update. Admin-only tables (`is_admin()` or role subquery) are not reachable by a guest. `point_logs` writes are `false` (safe).
Q3 (security definer RPCs with writes, granted to `authenticated`): 70 functions, almost all check `auth.uid()`/`is_admin`. Ones a guest could use as an ordinary user: `check_in_location`, `record_visit`, `rsvp_event`, `save_event`, `submit_event`, `apply_community`, `follow_community`, `unfollow_community`, `redeem_referral_code`, `generate_referral_code_for_user`, `redeem_offer_code`, `record_offer_follow`, `report_event`, `survey_*`, `sync_user_achievements`, `set_showcase_achievement`, `log_unknown_scan`, `refund_cosmetic`, `record_app_version`, `delete_user_account`. Functions with no caller check that are secdef: the `admin_set_*`/`admin_upsert_*` group (they check inside via a helper not matched by the regex, to be confirmed by reading one), `product_verdict_info` (read-only data, fine).
Not run (need the dashboard): Q5 buckets, Q6 realtime, the "Verify JWT" switch per edge function.

### Reconciliation (what changes in the plan)
1. **`google-ocr` already enforces auth in production** (`enforce_ocr_auth = 'true'`): an anonymous user's JWT passes it today, so guest gating inside `google-ocr` (Task 3) is the only thing that stops a guest spending Google money, and it must ship together with enabling anonymous sign-ins. Enabling anonymous sign-ins in the dashboard **before** the Task 3 deploy would open an unmetered OCR door to anyone: owner checklist order matters (deploy functions first, enable anonymous sign-ins last).
2. Because no policy checks `is_anonymous`, Task 2 must add **restrictive policies** (`AS RESTRICTIVE ... TO authenticated USING (coalesce((auth.jwt()->>'is_anonymous')::boolean,false)=false)`) on every table in the Q1 list above, except `ingredient_scan_logs` insert (allowed) and the read-only scanner tables. `activity_log` insert stays allowed (guest events need it) but through the existing `guard_activity_log_insert` trigger.
3. Task 2 must add an `is_anonymous` guard to the guest-reachable RPCs listed in Q3, or revoke `execute` and re-grant via a wrapper; simplest: restrictive `if coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then raise exception 'guest_not_allowed'` at the top of each function in the list.
4. `handle_new_user` / `sync_user_profiles` create a role row and profile row for every guest; `cleanup_stale_anonymous_users` must also delete these (cascade or explicit). Leaderboards and admin user counts must exclude them: needs an `is_anonymous` filter (decide in Task 2: simplest is to skip creating `user_profiles` for anonymous users in `handle_new_user`; but `ingredient_scan_logs` may have an FK to the profile, check before choosing).
5. The Discord signup/activation triggers would post a message for every guest: add `if new.is_anonymous then return new` to both.
