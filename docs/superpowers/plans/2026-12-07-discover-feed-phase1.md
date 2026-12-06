# Discover Feed, Phase 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the Search tab's default view into a Discover feed of product posts with Love (new), Save (existing folders), a capped daily discovery quest in XP, contributor credit, and batched impression counting (off by default).

**Architecture:** Four Supabase migrations add aggregate stats, loves, the discovery quest and the feed RPC; every write that matters (love counts, XP, impressions) goes through `security definer` RPCs, never direct client writes. The client gets one service (`DiscoverService.ts`), four composables (loves, saved items, quest, impressions) and five components; `SearchView.vue` only gains the Discover | Browse switch and mounts `DiscoverFeed.vue`.

**Tech Stack:** Ionic Vue 8 + Capacitor 8, TypeScript, vue-i18n, Vitest + @vue/test-utils, Supabase Postgres 15 (plpgsql), Docker for SQL tests.

**Spec:** `docs/superpowers/specs/2026-12-07-product-discover-feed-design.md` (read §3, §5, §8, §10 before starting). Storyboard: https://claude.ai/artifact/AXeC9v5BwMFNjuxBp3z2Lk (screens 1–5 are this phase).

## Global Constraints

- Branch `discover-feed-phase1` from `main`. Every commit `git commit -s` (DCO check fails otherwise) and ends with the attribution line the session gives you.
- Run unit tests with `npx vitest run --exclude ".claude/**"`; type check with `npx vue-tsc --noEmit`.
- **Never apply a migration to the live Supabase project** (`svmlwnzmheiishkdwafk`) in Tasks 1–14. Task 15 does it, only after the owner says yes in chat.
- Do not change `search_products` or `get_for_you_products` (old app versions in the stores call them). The feed uses its own RPC.
- Heart colour is `var(--ion-color-carrot)` (#E67E22), filled when loved, never red. Green/blue/yellow/red only on verdict labels, always with the label text. Yellow (Syubhah) label uses black text.
- Feed and Loved images: `getOptimizedImageUrl(url, 500, 500, 'cover')` or smaller (served from the free `front_thumb.jpg`). Never show `photo_back_url` in the feed.
- XP values (point_rules): `browse_milestone_3` = 5, `browse_milestone_6` = 5, `browse_milestone_10` = 10. Max 20 XP/day from browsing. A product counts once per user per Taipei day (`(now() at time zone 'Asia/Taipei')::date`) after 3 000 ms open on Product details.
- Love count is public: show it when ≥ 1, outline heart only at 0. Loving and saving give no XP.
- Private profiles (`user_profiles.public_profile` is not true) appear only as their themed alias; never send their `display_name` or user id to the client.
- Guests (`user.is_anonymous`) can browse; Love/Save send them to `/login?redirect=/tabs/search`; they earn no XP.
- Impressions: counted only when `app_config` key `discover_impressions_enabled` has value `'true'`. The migration inserts it as `'false'`. Flipping it is a cost decision for the owner (three confirmations), not part of this plan.
- Motion: heart burst ≤ 800 ms, button pop 200 ms, XP chip 600 ms, confetti only at milestone 10 (reuse `fireConfetti()` from `src/composables/usePoints.ts`). All disabled under `prefers-reduced-motion: reduce`. Light haptic on love via `@capacitor/haptics` (native only).
- Strings: English, `zh` and `id` locale files; other locales fall back to English. Use the app's words: "XP", "Halal Formosa Pro", "Halal", "Muslim-friendly", "Syubhah", "Haram".
- Native house ad card every 6 posts for non-donors (reuse `HouseAdNativeCard`, same rule as `SearchView.vue:562`).

## Review Focus

1. **Rapid taps on Love** (double-tap then heart tap, or three taps while a request is in flight): the final heart state and count must match the user's last intent, never flicker or double-count. Test in Task 7.
2. **Love fails (offline, product removed, 401):** the heart and count revert and a toast shows; no stuck state. Test in Task 7 and SQL in Task 2 (`product_not_found`).
3. **Taipei midnight while the app is open:** the quest chip must not show yesterday's 10/10 after midnight; it refetches progress on app resume and on Search tab enter. Test in Task 9.
4. **Guest taps Love, Save or opens the quest sheet:** sign-in redirect for Love/Save, "Sign in to earn XP" line in the sheet, no RPC that awards XP is called. Tests in Tasks 7, 9, 12.
5. **Leaving Product details before 3 s, or reopening the same product the same day:** no discovery recorded in the first case; no second count in the second (server dedupes, client shows no XP chip). Tests in Task 9 and SQL Task 3.

---

## File Structure

| File | Responsibility |
|---|---|
| `supabase/migrations/20261209000000_discover_feed_stats.sql` | `product_feed_stats_daily`, `bump_feed_stat`, `record_feed_impressions`, rate-limit table, `app_config` flag row |
| `supabase/migrations/20261209010000_product_loves.sql` | `product_loves`, `products.love_count`, `set_product_love`, `my_loved_products`, saves counter trigger |
| `supabase/migrations/20261209020000_discovery_quest.sql` | `product_browse_days`, point rules, `record_product_discovery`, `discovery_progress_today` |
| `supabase/migrations/20261209030000_discover_feed_rpc.sql` | `themed_alias(uuid)`, `discover_feed(...)` |
| `supabase/tests/discover_phase1/{run.sh,stub.sql,test_*.sql}` | Docker SQL tests, same pattern as `supabase/tests/events_phase1/` |
| `src/types/Discover.ts` | `DiscoverPost`, `DiscoveryResult`, `DiscoveryProgress`, `LoveSource`, `FeedSurface` |
| `src/services/DiscoverService.ts` | All RPC calls for this feature |
| `src/composables/useLoves.ts` | Shared love state, optimistic toggle |
| `src/composables/useSavedItems.ts` | Save logic pulled out of `ItemDetailsView.vue` |
| `src/composables/useDiscoveryQuest.ts` | Progress state, 3 s dwell timer, XP chip events |
| `src/composables/useFeedImpressions.ts` | Visibility tracking + batched flush |
| `src/components/discover/DiscoverPostCard.vue` | One post |
| `src/components/discover/LoveButton.vue` | Heart + count + pop (used by card, details, Loved grid) |
| `src/components/discover/DiscoveryQuestChip.vue`, `DiscoveryQuestSheet.vue` | Quest ring and rules sheet |
| `src/components/discover/DiscoverFeed.vue` | Feed list, paging, ads, states |
| `src/components/SaveProductSheet.vue` | Folder picker sheet (from `ItemDetailsView.vue`) |
| Modify `src/views/search/SearchView.vue` | Discover | Browse switch, mount feed |
| Modify `src/views/search/ItemDetailsView.vue` | Use `useSavedItems` + `SaveProductSheet`, add `LoveButton`, start/stop dwell |
| Modify `src/views/profile/SavedItemsView.vue` | "Loved" segment |
| Modify `src/locales/{en,zh,id}.json` | `discover.*` keys |

---

### Task 1: Stats table, impressions RPC and flag (SQL)

**Files:**
- Create: `supabase/migrations/20261209000000_discover_feed_stats.sql`
- Create: `supabase/tests/discover_phase1/run.sh`, `stub.sql`, `test_stats.sql`

**Interfaces:**
- Produces (SQL):
  - table `product_feed_stats_daily(product_id uuid references products(id) on delete cascade, day date, surface text, impressions int default 0, opens int default 0, loves int default 0, saves int default 0, primary key (product_id, day, surface))`, RLS on, no policies (read later by admin/business RPCs only).
  - `bump_feed_stat(p_product_id uuid, p_surface text, p_column text, p_delta int default 1) returns void`, `security definer`, internal: `revoke execute ... from public, anon, authenticated`. `p_column` must be one of `impressions|opens|loves|saves` else raise. Day = Taipei date.
  - `record_feed_impressions(p_product_ids uuid[], p_surface text) returns int` (number of ids counted), `security definer`, grant to `anon, authenticated`.
  - table `feed_impression_calls(user_id uuid, hour timestamptz, calls int, primary key (user_id, hour))`, RLS on, no policies.
  - `app_config` row `('discover_impressions_enabled', 'false', 'Count Discover feed impressions (cost: DB writes). Owner decision.')` inserted `on conflict do nothing` (check whether `key` is unique first; if not, guard with `where not exists`).

- [ ] **Step 1: Write `stub.sql` and `run.sh`** modelled on `supabase/tests/events_phase1/` (stub `auth.uid()`, `auth.jwt()`, roles `anon`/`authenticated`, and minimal `products(id, barcode, name, status, approved, is_archived, is_rejected, photo_front_url, product_category_id, partner_id, added_by, view_count, created_at, approved_at)`, `product_categories(id,name)`, `stores(id,name)`, `product_stores(product_id,store_id)`, `partners(id, partner_tier, is_active)`, `user_profiles(id, display_name, public_profile, points)`, `point_rules`, `point_logs(id uuid default gen_random_uuid(), user_id, action, points, created_at default now())`, `saved_items`, `app_config(id bigserial, key text, value text, description text, updated_at timestamptz)`, and `increment_points(uid uuid, p int)` copied from production: `update user_profiles set points = coalesce(points,0)+p where id = uid returning points`). `run.sh` loads stub + the four migrations of this plan in order, then every `test_*.sql`.

- [ ] **Step 2: Write `test_stats.sql`** (each check `do $$ begin assert ...; end $$;`):
  - flag off → `select record_feed_impressions(array[p1,p2], 'discover_feed')` returns `0` and the stats table stays empty.
  - flag on, as user A → returns `2`; row for (p1, Taipei today, 'discover_feed') has `impressions = 1`; calling again with `[p1]` makes it `2`.
  - 150 ids in one call → returns `100` (rest ignored).
  - surface `'evil'` → returns `0` (allowed: `discover_feed`, `discover_rail`, `story`).
  - 61st call by the same user within the hour → returns `0`.
  - no session (`auth.uid()` null) → returns `0`.
  - `bump_feed_stat` is not executable by `authenticated` (`has_function_privilege` false).

- [ ] **Step 3: Run `bash supabase/tests/discover_phase1/run.sh`.** Expected: fails (migration file missing).
- [ ] **Step 4: Write the migration** to satisfy the interfaces above. Ids not in `products` are skipped (join, don't error).
- [ ] **Step 5: Run `bash supabase/tests/discover_phase1/run.sh`.** Expected: no `ASSERT` errors, exit 0.
- [ ] **Step 6: Commit** `feat(discover): feed stats table and impressions RPC (flag off)`.

### Task 2: Loves (SQL)

**Files:**
- Create: `supabase/migrations/20261209010000_product_loves.sql`
- Create: `supabase/tests/discover_phase1/test_loves.sql`

**Interfaces:**
- Consumes: `bump_feed_stat` (Task 1).
- Produces (SQL):
  - table `product_loves(user_id uuid not null references auth.users(id) on delete cascade, product_id uuid not null references products(id) on delete cascade, created_at timestamptz not null default now(), primary key (user_id, product_id))`; index on `(product_id)`; RLS on; policy: select own rows only (`user_id = auth.uid()`); no insert/update/delete policies.
  - `alter table products add column if not exists love_count int not null default 0`.
  - trigger on `product_loves` insert/delete keeping `products.love_count` (never below 0).
  - `set_product_love(p_product_id uuid, p_loved boolean, p_surface text default 'details') returns int` (the new `love_count`), `security definer`, `set search_path = public`, grant `authenticated`. Raises `'guest_not_allowed'` when `coalesce((auth.jwt()->>'is_anonymous')::boolean, false)`, `'not_signed_in'` when `auth.uid()` null, `'product_not_found'` unless the product is approved, not archived, not rejected. Idempotent: loving twice or unloving a non-loved product changes nothing. On a real new love calls `bump_feed_stat(p_product_id, p_surface, 'loves', 1)`.
  - `my_loved_products(p_limit int default 50, p_offset int default 0) returns table(id uuid, barcode text, name text, status text, photo_front_url text, love_count int, loved_at timestamptz)` ordered `loved_at desc`, own loves only, approved products only.
  - trigger `after insert on saved_items` → `bump_feed_stat(new.product_id, 'details', 'saves', 1)`.

- [ ] **Step 1: Write `test_loves.sql`:** love → returns `1`, `products.love_count = 1`; love again → `1`; second user loves → `2`; unlove → `1`; unlove again → `1`; guest JWT → raises `guest_not_allowed`; unapproved product → raises `product_not_found`; user B cannot `select` user A's rows from `product_loves`; direct `insert into product_loves` as `authenticated` fails; `my_loved_products()` returns newest first; stats row `loves = 2` after the two loves.
- [ ] **Step 2: Run `run.sh`.** Expected: fails.
- [ ] **Step 3: Write the migration.**
- [ ] **Step 4: Run `run.sh`.** Expected: exit 0.
- [ ] **Step 5: Commit** `feat(discover): product loves with public counts`.

### Task 3: Discovery quest (SQL)

**Files:**
- Create: `supabase/migrations/20261209020000_discovery_quest.sql`
- Create: `supabase/tests/discover_phase1/test_quest.sql`

**Interfaces:**
- Consumes: `bump_feed_stat`, `increment_points(uid uuid, p int)`, `point_rules`, `point_logs`.
- Produces (SQL):
  - `point_rules` rows (`on conflict (action) do nothing`): `('browse_milestone_3','Discovered 3 products',5,true)`, `('browse_milestone_6','Discovered 6 products',5,true)`, `('browse_milestone_10','Discovered 10 products',10,true)`.
  - table `product_browse_days(user_id uuid references auth.users(id) on delete cascade, product_id uuid references products(id) on delete cascade, day date, created_at timestamptz default now(), primary key (user_id, product_id, day))`, RLS on, select-own policy only.
  - `record_product_discovery(p_product_id uuid) returns jsonb` `{ "count_today": int, "awarded_now": int, "milestones_hit": int[], "new": bool }`, `security definer`, grant `authenticated`. Guest or no session → `{"count_today":0,"awarded_now":0,"milestones_hit":[],"new":false,"guest":true}` without writing. Unknown/unapproved product → raise `product_not_found`. New row → also `bump_feed_stat(p_product_id,'details','opens',1)`. Award each milestone (3, 6, 10) at most once per user per day: before awarding, check `point_logs` for that action with `created_at` on the same Taipei day; insert `point_logs` row and call `increment_points` with the rule's points (read from `point_rules`, skip if inactive). Take `pg_advisory_xact_lock(hashtext(auth.uid()::text))` first so two parallel calls can't both award.
  - `discovery_progress_today() returns jsonb` `{ "count_today": int, "milestones_hit": int[] }`, grant `authenticated`.

- [ ] **Step 1: Write `test_quest.sql`:** 2 products → `count_today = 2`, no points; 3rd → `awarded_now = 5`, `milestones_hit = {3}`, user points +5; same product again → `new = false`, `count_today = 3`, `awarded_now = 0`; reach 10 → total points +20 and three `point_logs` rows; 11th product → `awarded_now = 0`; a row dated yesterday (insert directly with `day = taipei_today - 1`) does not count today; guest → `guest = true` and no rows; `discovery_progress_today()` matches.
- [ ] **Step 2: Run `run.sh`.** Expected: fails.
- [ ] **Step 3: Write the migration.**
- [ ] **Step 4: Run `run.sh`.** Expected: exit 0.
- [ ] **Step 5: Commit** `feat(discover): daily discovery quest with server-capped XP`.

### Task 4: Themed alias and feed RPC (SQL + parity test)

**Files:**
- Create: `supabase/migrations/20261209030000_discover_feed_rpc.sql`
- Create: `supabase/tests/discover_phase1/test_feed.sql`
- Create: `tests/unit/discover/themedAliasParity.spec.ts`

**Interfaces:**
- Produces (SQL):
  - `themed_alias(p_user_id uuid) returns text`, `immutable`, same 15 names in the same order as `getThemedAnonymousName` in `src/composables/useLeaderboard.ts`, `'Explorer'` for null. It must reproduce the JS loop exactly over the uuid's lowercase text form:

    ```
    -- JS: hash = charCode + ((hash << 5) - hash), hash starts 0, then Math.abs(hash) % 15
    -- (hash << 5) is ToInt32(ToInt32(hash) * 32); the "- hash" uses the full (non-int32) value.
    -- Use numeric for hash. ToInt32(x): m := mod(x, 2^32) made non-negative; if m >= 2^31 then m - 2^32.
    h := 0;
    for each character c: h := ascii(c) + ToInt32(ToInt32(h) * 32) - h;
    return names[(abs(h) mod 15) + 1];
    ```
  - `discover_feed(p_limit int default 20, p_offset int default 0, p_seed int default 0) returns table(id uuid, barcode text, name text, status text, photo_front_url text, category_name text, partner_tier text, love_count int, view_count int, created_at timestamptz, store_names text[], contributor_name text, contributor_is_alias boolean, viewer_loved boolean, viewer_saved boolean)`, `security definer`, `set search_path = public`, `stable`, grant `anon, authenticated`. Rows: approved, not archived, not rejected. Order: products with `approved_at >= now() - interval '14 days'` first by `approved_at desc`, then the rest by `md5(id::text || p_seed::text)`. `partner_tier` only when the partner `is_active`. `store_names` = array of `stores.name` ordered by `stores.sort_order`. `contributor_name` = `display_name` when `public_profile is true` and display_name not blank, else `themed_alias(added_by)`; null when `added_by` is null. `viewer_loved` / `viewer_saved` false when no session. Never return `added_by`. `p_limit` capped at 50.

- [ ] **Step 1: Write `test_feed.sql`:** a fixed table of 20 `(uuid, expected_alias)` pairs written one per line as `('<uuid>', '<Alias>'),` inside a `values` list, asserting `themed_alias(uuid) = expected`; feed hides unapproved/archived/rejected rows; a 3-day-old product comes before a 60-day-old one; same seed → same order across two pages (offset 0/limit 2 + offset 2/limit 2 = offset 0/limit 4); public contributor shows display name; private contributor shows `themed_alias` and the row text contains neither the display name nor the user id; `viewer_loved` true after `set_product_love`.
- [ ] **Step 2: Write `themedAliasParity.spec.ts`:** read `supabase/tests/discover_phase1/test_feed.sql`, extract the pairs with `/\('([0-9a-f-]{36})',\s*'([A-Za-z]+)'\)/g`, assert there are 20, and assert `getThemedAnonymousName(uuid, 0) === alias` for each. Generate the expected aliases by running the JS function once, so JS is the source of truth.
- [ ] **Step 3: Run `npx vitest run tests/unit/discover/themedAliasParity.spec.ts` and `run.sh`.** Expected: vitest passes (pairs came from JS), SQL fails (function missing).
- [ ] **Step 4: Write the migration.**
- [ ] **Step 5: Run both again.** Expected: both pass.
- [ ] **Step 6: Commit** `feat(discover): discover_feed RPC with private-safe contributor names`.

### Task 5: Types and DiscoverService

**Files:**
- Create: `src/types/Discover.ts`, `src/services/DiscoverService.ts`
- Test: `tests/unit/services/DiscoverService.spec.ts` (mock `@/plugins/supabaseClient` like `EventsService.spec.ts`)

**Interfaces:**
- Produces:
  - `type LoveSource = 'feed' | 'details' | 'loved_list'`; `type FeedSurface = 'discover_feed' | 'discover_rail' | 'story'`
  - `interface DiscoverPost { id: string; barcode: string; name: string; status: 'Halal'|'Muslim-friendly'|'Syubhah'|'Haram'; photoFrontUrl: string | null; categoryName: string | null; partnerTier: string | null; loveCount: number; viewCount: number; createdAt: string; storeNames: string[]; contributorName: string | null; contributorIsAlias: boolean; viewerLoved: boolean; viewerSaved: boolean }`
  - `interface DiscoveryResult { countToday: number; awardedNow: number; milestonesHit: number[]; isNew: boolean; guest: boolean }`
  - `interface DiscoveryProgress { countToday: number; milestonesHit: number[] }`
  - `interface LovedProduct { id: string; barcode: string; name: string; status: DiscoverPost['status']; photoFrontUrl: string | null; loveCount: number; lovedAt: string }`
  - `DISCOVER_PAGE_SIZE = 20`, `DISCOVERY_MILESTONES = [3, 6, 10] as const`, `DISCOVERY_DWELL_MS = 3000`
  - `taipeiSeed(now?: Date): number` → `yyyymmdd` of the Asia/Taipei date (e.g. `20261207`)
  - `fetchDiscoverFeed(page: number, seed: number): Promise<DiscoverPost[]>` (throws on error)
  - `setProductLove(productId: string, loved: boolean, surface?: FeedSurface | 'details'): Promise<number>` (throws `Error` whose `message` is the server code)
  - `fetchLovedProducts(page: number): Promise<LovedProduct[]>`
  - `recordProductDiscovery(productId: string): Promise<DiscoveryResult>`
  - `getDiscoveryProgress(): Promise<DiscoveryProgress>` (returns `{countToday:0, milestonesHit:[]}` on error)
  - `isImpressionsEnabled(): Promise<boolean>` (reads `app_config`, cached for the session, false on error)
  - `recordFeedImpressions(ids: string[], surface: FeedSurface): Promise<void>` (swallows errors)

- [ ] **Step 1: Write tests:** `taipeiSeed(new Date('2026-12-07T17:30:00Z'))` → `20261208`; `fetchDiscoverFeed(2, 20261207)` calls `rpc('discover_feed', { p_limit: 20, p_offset: 40, p_seed: 20261207 })` and maps snake_case to the camelCase shape; `setProductLove` rejects with `message === 'product_not_found'` when rpc returns that error; `getDiscoveryProgress` returns zeros on error; `isImpressionsEnabled` calls the database once across two calls.
- [ ] **Step 2: Run `npx vitest run tests/unit/services/DiscoverService.spec.ts`.** Expected: FAIL (module missing).
- [ ] **Step 3: Implement both files.**
- [ ] **Step 4: Run again.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(discover): DiscoverService and types`.

### Task 6: Extract Save into useSavedItems + SaveProductSheet

**Files:**
- Create: `src/composables/useSavedItems.ts`, `src/components/SaveProductSheet.vue`
- Modify: `src/views/search/ItemDetailsView.vue` (remove `loadFoldersAndSavedState`, `openSaveModal`, `createNewFolder`, `saveToFolder` and the save modal markup around lines 925–1030; use the new pieces)
- Test: `tests/unit/composables/useSavedItems.spec.ts`

**Interfaces:**
- Produces:
  - `useSavedItems()` → `{ folders: Ref<{id:string,name:string}[]>, totalSaved: Ref<number>, isSaved(productId: string): boolean, load(userId: string, productId: string): Promise<void>, requestSave(productId: string, isDonor: boolean): 'open_sheet' | 'limit_reached' | 'already_saved', saveToFolder(userId: string, productId: string, folderId: string, source: 'feed' | 'details'): Promise<'saved' | 'already_saved' | 'error'>, createFolder(userId: string, name: string): Promise<{id:string,name:string} | null> }`
  - `<SaveProductSheet :is-open :product-id :product-name :product-photo :source @saved @dismiss />` — contains the folder list, new-folder input, the existing `SaveLimitSheet` (`kind="item"`) and the "x of 5 free" line from storyboard screen 3. Uses `FREE_SAVE_LIMIT` from `src/constants/savedLimits.ts`.

- [ ] **Step 1: Write tests:** `requestSave` returns `'limit_reached'` when `totalSaved = 5`, not donor, product not saved; `'open_sheet'` for a donor at 5; `saveToFolder` logs `ActivityLogService.log('product_save_success', { barcode?, product_id, folder_id, source })`; Postgres `23505` → `'already_saved'`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement**, moving the logic out of `ItemDetailsView.vue` without behaviour change (same toasts, same `saved_folder_create` log, same limit sheet source names).
- [ ] **Step 4: Run the new test, `tests/unit/components/SaveLimitSheet.spec.ts` and `npx vue-tsc --noEmit`.** Expected: PASS, no type errors.
- [ ] **Step 5: Commit** `refactor(saved): share save-to-folder sheet between details and feed`.

### Task 7: useLoves + LoveButton

**Files:**
- Create: `src/composables/useLoves.ts`, `src/components/discover/LoveButton.vue`
- Test: `tests/unit/composables/useLoves.spec.ts`, `tests/unit/components/LoveButton.spec.ts`

**Interfaces:**
- Consumes: `setProductLove` (Task 5).
- Produces:
  - `useLoves()` → `{ stateOf(productId: string): { loved: boolean; count: number }, seed(posts: Array<{id:string; viewerLoved:boolean; loveCount:number}>): void, toggle(productId: string, source: LoveSource, opts?: { forceLove?: boolean }): Promise<void> }`. Module-level shared state so feed, details and Loved list agree. Guest or signed-out → `router.push('/login?redirect=/tabs/search')` and no RPC. Optimistic update, then RPC; on error revert to the pre-tap state and show toast `discover.love.error`. Per-product serialisation: while a request is in flight, further taps update the optimistic state and queue one follow-up request with the latest intent only. Server surface mapping: `feed` → `'discover_feed'`, `details` and `loved_list` → `'details'`. On a new love from `feed`, show toast `discover.love.added` with action `discover.love.seeAll` → `/profile/saved-items`. Logs `product_love` / `product_unlove` with `{ product_id, source }`. On native, `Haptics.impact({ style: ImpactStyle.Light })` on love.
  - `<LoveButton :product-id :size="'md' | 'sm'" :source />` — heart icon (filled carrot when loved, outline otherwise), count when ≥ 1, `aria-pressed`, `aria-label` from `discover.love.add` / `discover.love.remove`, 200 ms pop class on love, min 44×44 hit area.

- [ ] **Step 1: Write tests:** toggle on → state `{loved:true,count:n+1}` before the RPC resolves; RPC rejects → state back to original and toast shown; three fast toggles (on, off, on) with the first RPC pending → final state loved, at most 2 RPC calls, last call has `p_loved: true` (Review Focus 1); `forceLove` on an already-loved product does nothing (double-tap must not unlove); guest → router push to `/login?redirect=/tabs/search` and no RPC (Review Focus 4); LoveButton renders no number at count 0 and `128` at 128.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(discover): love toggle with optimistic, serialised updates`.

### Task 8: DiscoverPostCard

**Files:**
- Create: `src/components/discover/DiscoverPostCard.vue`
- Test: `tests/unit/components/DiscoverPostCard.spec.ts`

**Interfaces:**
- Consumes: `DiscoverPost`, `useLoves`, `LoveButton`, `getOptimizedImageUrl`, `fromNowToTaipei` (as used in `SearchView.vue`).
- Produces: `<DiscoverPostCard :post="DiscoverPost" @open="(post) => void" @save="(post) => void" @share="(post) => void" @why="(post) => void" />`. Layout per storyboard screen 1: header (first store name as "at {store}", category, relative time, "added by {name}" when `contributorName`), square photo, verdict pill with label text, action row (LoveButton, Save, Share, "Why?"), name (2-line clamp). No reason line under the name in Phase 1 (`discover_feed` has no reliable source for it; spec §5.3 leaves it optional). The first-time hint `discover.post.doubleTapHint` shows on the photo (prop `showHint`, set by the feed for the first post) until the user's first love (localStorage key `discover_double_tap_hint_seen`). Photo gestures: two taps within 300 ms → `toggle(id, 'feed', { forceLove: true })` + heart burst overlay (scale 0→1.2→1, fade, ≤ 800 ms); one tap → emit `open` after 300 ms if no second tap. Burst and pop hidden under reduced motion.

- [ ] **Step 1: Write tests (fake timers):** single tap emits `open` after 300 ms; double tap emits no `open` and calls `toggle` with `forceLove: true`; verdict pill text equals `$t('search.status.Syubhah')` for a Syubhah post; "added by Mochi" shown when `contributorName = 'Mochi'`, absent when null; image `src` ends with `front_thumb.jpg` for a storage URL ending `/front.jpg`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(discover): product post card with double-tap love`.

### Task 9: useDiscoveryQuest + chip + sheet + dwell on details

**Files:**
- Create: `src/composables/useDiscoveryQuest.ts`, `src/components/discover/DiscoveryQuestChip.vue`, `src/components/discover/DiscoveryQuestSheet.vue`
- Modify: `src/views/search/ItemDetailsView.vue` (call `startDwell(item.id)` once the product has loaded in `onIonViewDidEnter`, `cancelDwell()` in `onIonViewWillLeave`)
- Test: `tests/unit/composables/useDiscoveryQuest.spec.ts`, `tests/unit/components/DiscoveryQuestSheet.spec.ts`

**Interfaces:**
- Consumes: `recordProductDiscovery`, `getDiscoveryProgress`, `DISCOVERY_DWELL_MS`, `DISCOVERY_MILESTONES`, `fireConfetti`.
- Produces: `useDiscoveryQuest()` → `{ progress: Ref<DiscoveryProgress>, lastAward: Ref<{ xp: number; at: number } | null>, refresh(): Promise<void>, startDwell(productId: string): void, cancelDwell(): void }` (module-level state). After `DISCOVERY_DWELL_MS` it calls `recordProductDiscovery`; updates `progress`; when `awardedNow > 0` sets `lastAward` (chip shows "+{xp} XP" for 600 ms) and logs `discover_quest_milestone { milestone, xp }`; when `milestonesHit` newly includes 10 calls `fireConfetti()`. `refresh()` is called on Search tab enter and on `App` `resume` (Capacitor `App.addListener('resume')`) to handle Taipei midnight. Guests: no timer, no RPC.
  - `<DiscoveryQuestChip :compact="boolean" @open-sheet />`: ring `count/10`, eyebrow "TODAY'S DISCOVERY", line "{n} more for +{xp} XP" (next milestone) or "All done for today" at 10.
  - `<DiscoveryQuestSheet :is-open @dismiss />`: copy from storyboard screen 4; guest variant shows `discover.quest.guest`.

- [ ] **Step 1: Write tests (fake timers):** `cancelDwell()` before 3 000 ms → no RPC (Review Focus 5); after 3 000 ms → one RPC; result with `isNew: false` → `lastAward` stays null (Review Focus 5); `awardedNow: 10, milestonesHit: [3,6,10]` → `fireConfetti` called once; `refresh()` after a mocked progress of `{countToday: 0}` replaces a stale `{countToday: 10}` (Review Focus 3); guest → `startDwell` does nothing; sheet for a guest shows the `discover.quest.guest` text and no progress list (Review Focus 4).
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(discover): daily discovery quest chip, sheet and dwell timer`.

### Task 10: useFeedImpressions

**Files:**
- Create: `src/composables/useFeedImpressions.ts`
- Test: `tests/unit/composables/useFeedImpressions.spec.ts`

**Interfaces:**
- Consumes: `isImpressionsEnabled`, `recordFeedImpressions`.
- Produces: `useFeedImpressions(surface: FeedSurface)` → `{ observe(el: Element, productId: string): void, unobserve(el: Element): void, flush(): Promise<void> }`. Does nothing when the flag is false. A product counts when ≥ 50 % visible for ≥ 1 000 ms, once per product per app session (module-level `Set`). Queue flushes every 30 000 ms, on `document.visibilitychange` to hidden, on Capacitor App `pause`, and on unmount; ≤ 100 ids per call (split larger queues).

- [ ] **Step 1: Write tests (mock IntersectionObserver, fake timers):** flag false → never calls `recordFeedImpressions`; visible 1 000 ms → queued, sent at 30 s; visible 900 ms then hidden → not queued; same product twice → sent once; 230 queued → 3 calls (100, 100, 30); visibilitychange hidden → immediate flush.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(discover): batched feed impressions behind flag`.

### Task 11: DiscoverFeed

**Files:**
- Create: `src/components/discover/DiscoverFeed.vue`
- Test: `tests/unit/components/DiscoverFeed.spec.ts`

**Interfaces:**
- Consumes: `fetchDiscoverFeed`, `taipeiSeed`, `useLoves().seed`, `DiscoverPostCard`, `DiscoveryQuestChip`, `DiscoveryQuestSheet`, `SaveProductSheet`, `useFeedImpressions('discover_feed')`, `HouseAdNativeCard`, existing share-card flow used by product details (`useShareCard`).
- Produces: `<DiscoverFeed :is-donor="boolean" />`, emits nothing; navigates to `/item/:barcode` on `open` and to `/item/:barcode#ingredients` on `why` (if the details page has no such anchor, open details only). Loads page 0 on mount with seed `taipeiSeed()`, more pages through `ion-infinite-scroll` until a page returns < 20. Quest chip at top (compact when scrolled > 120 px). Native ad after every 6th post for non-donors. Skeleton (3 card skeletons) while loading the first page; error state with retry button (`discover.feed.error`, `common.retry` if it exists); empty state (`discover.feed.empty`). Logs `discover_open` once per mount and `discover_post_open { product_id, position }`.

- [ ] **Step 1: Write tests:** renders 20 cards from a mocked page; infinite load requests page 1 with the same seed; a page of 7 disables infinite scroll; first-page error shows the retry button and retry refetches; donor → no `HouseAdNativeCard`; non-donor with 12 posts → 2 ad cards.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(discover): Discover feed component`.

### Task 12: SearchView switch + details heart

**Files:**
- Modify: `src/views/search/SearchView.vue` (header actions area ~lines 112–160; results area ~171)
- Modify: `src/views/search/ItemDetailsView.vue` (add `LoveButton` next to the Save button at line ~22, `source="details"`; seed `useLoves` from the loaded product's `love_count` and the viewer's love — add `love_count` to the details product select and query `product_loves` for the viewer)
- Test: `tests/unit/views/SearchDiscoverSwitch.spec.ts`

**Interfaces:**
- Consumes: `DiscoverFeed`, `LoveButton`.
- Produces: `searchMode: Ref<'discover' | 'browse'>` in SearchView. Rules: starts `'discover'`; becomes `'browse'` when `searchQuery` is non-empty or `hasActiveFilters` is true; returns to `'discover'` when both are cleared, unless the user tapped Browse themselves this session (then stays). The segmented control (storyboard screen 1, "Discover" / "Browse") sits between the search button and the filter button. In Discover mode the grid/list toggle, the For You info card and the product grid are hidden; the refresher reloads the feed. Logs `search_mode_switch { to, reason: 'tap' | 'query' | 'filter' }`.

- [ ] **Step 1: Write tests:** mounts in discover and renders `DiscoverFeed`; typing a query switches to browse; clearing it returns to discover; tapping Browse then clearing a query stays in browse; guest tapping Save in a post routes to `/login?redirect=/tabs/search` (Review Focus 4).
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the full unit suite `npx vitest run --exclude ".claude/**"` and `npx vue-tsc --noEmit`.** Expected: all pass, no type errors.
- [ ] **Step 5: Commit** `feat(search): Discover | Browse switch and love on product details`.

### Task 13: Loved list in Saved

**Files:**
- Modify: `src/views/profile/SavedItemsView.vue`
- Test: `tests/unit/views/SavedItemsLoved.spec.ts`

**Interfaces:**
- Consumes: `fetchLovedProducts`, `useLoves`, `LoveButton` (size `sm`, source `loved_list`).
- Produces: a segment "Loved · {count}" | "Folders · {count}" at the top (storyboard screen 5), Loved selected by default when the user has ≥ 1 love, else Folders. Loved = 2-column grid, newest first, infinite scroll by 50, verdict pill, heart corner; unloving removes the card after the request succeeds. Empty state `discover.loved.empty` with a button to `/tabs/search`.

- [ ] **Step 1: Write tests:** shows Loved tab with mocked 2 items in order; unlove removes the card after the mocked RPC resolves and keeps it when it rejects; zero loves → Folders selected.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(saved): Loved list`.

### Task 14: Strings (en, zh, id) + parity test

**Files:**
- Modify: `src/locales/en.json`, `src/locales/zh.json`, `src/locales/id.json`
- Create: `tests/unit/discoverLocales.spec.ts` (copy the shape of `tests/unit/eventsLocales.spec.ts`, root key `discover`)

**Interfaces:**
- Produces the `discover` namespace used by Tasks 6–13. English values (exact):
  - `mode.discover` "Discover", `mode.browse` "Browse", `mode.browseCount` "Browse · {count} results"
  - `quest.eyebrow` "TODAY'S DISCOVERY", `quest.moreFor` "{n} more for +{xp} XP", `quest.done` "All done for today", `quest.title` "{n} products discovered", `quest.how` "Open a product and look for a few seconds. Each product counts once a day.", `quest.step` "Discover {n}", `quest.limit` "Up to 20 XP a day. Resets at midnight, Taipei time.", `quest.guest` "Sign in to earn XP. Guests can still browse.", `quest.keepGoing` "Keep discovering", `quest.complete` "{n} products discovered today", `quest.completeBody` "You earned {xp} XP. Come back tomorrow for more.", `quest.xpChip` "+{xp} XP"
  - `post.at` "at {store}", `post.addedBy` "added by {name}", `post.why` "Why?", `post.doubleTapHint` "Double-tap to love"
  - `love.add` "Love", `love.remove` "Remove love", `love.added` "Added to Loved", `love.seeAll` "See all", `love.error` "Couldn't update. Try again."
  - `save.usage` "{used} of {limit} free", `save.proLine` "Halal Formosa Pro saves without limit. Loving is always free."
  - `loved.tab` "Loved · {count}", `loved.foldersTab` "Folders · {count}", `loved.intro` "Everything you loved, newest first. Free and unlimited.", `loved.empty` "Nothing loved yet. Double-tap a product in Discover."
  - `feed.error` "Couldn't load products.", `feed.empty` "No products to show yet.", `feed.retry` "Try again"
- `zh` is Traditional Chinese; keep XP and the four verdict names as the app already translates them.

- [ ] **Step 1: Write `discoverLocales.spec.ts`.**
- [ ] **Step 2: Run it.** Expected: FAIL (keys missing).
- [ ] **Step 3: Add the strings** (replace any hard-coded copy left in Tasks 6–13 with these keys).
- [ ] **Step 4: Run the full suite + `npx vue-tsc --noEmit` + `npm run lint`.** Expected: all pass.
- [ ] **Step 5: Commit** `feat(discover): en, zh-TW and id strings`.

### Task 15: Apply to live and device check (owner gate)

- [ ] **Step 1: Stop and ask the owner in chat** to approve applying the four migrations to the live project. State that they create tables/RPCs only, impressions stay off (`discover_impressions_enabled = 'false'`), and no cost is added until that flag is turned on. Wait for a clear yes.
- [ ] **Step 2: Apply the four migrations in order** with the Supabase MCP `apply_migration`, then run `select record_feed_impressions(array[]::uuid[], 'discover_feed')` (expect `0`) and `select count(*) from discover_feed(5, 0, 20261207)` (expect `5`).
- [ ] **Step 3: Build and run on one Android and one iOS device** (`npx cap sync`), check: feed loads, double-tap love and count, Save limit sheet at 5, quest XP chip at 3, reduced-motion setting removes the burst, Arabic layout mirrors the action row. Note anything that fails.
- [ ] **Step 4: Push the branch and open a PR to `main`** with the storyboard link and the owner-gate note about the impressions flag.
