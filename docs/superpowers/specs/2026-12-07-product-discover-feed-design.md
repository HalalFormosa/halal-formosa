# Discover feed for Search: design

Date: 2026-12-07. Status: **approved by the owner 2026-12-07** (approach B, answers in §10). Storyboard: see the "Discover feed storyboard" artifact linked in chat. Planned with Opus 5.5; to be built with Sonnet 5.5 after approval, phase by phase.

## 1. Intent

The Search tab is a tool today: you search or filter, open a product, leave. The owner wants it to feel like a social feed people browse for its own sake, so they stay longer, discover more products, and feel rewarded for it.

Success, in the owner's words: users linger longer in Search products, browsing is rewarded more, discovery and interactivity go up, with some animation but not too much.

Proposed measures (baseline from `activity_log` before launch, compare 4 weeks after):
- time in the Search tab per session
- distinct products opened per session
- share of daily active users who open Search
- loves and saves per active user
- `save_limit_reached` → Pro purchases from Search (conversion lever)
- D7 return rate of users who used Discover vs those who didn't

## 2. Goals, non-goals, anti-goals

**Goals**
- A scrollable Discover feed of product "posts" inside the Search tab.
- **Love** a product (new): one tap or a double-tap on the photo. Free and unlimited.
- **Save** a product from the feed, reusing the existing `saved_items` + folders and the free limit of 5 (`FREE_SAVE_LIMIT`), Pro unlimited.
- Daily browse rewards in XP that are fixed, visible and capped on the server.
- Discovery modules mixed into the feed: trending, new, most loved, Halal swaps for a category.
- Short, gentle motion: heart burst, button pop, XP chip, progress ring. Confetti only when the daily quest completes.

**Non-goals (v1)**
- Comments, user posts, following people, DMs. The feed shows products from the catalogue only.
- Video. Product photos are packaging shots; a TikTok-style full-screen feed would feel empty.
- A new recommendation engine. Ordering reuses `search_products` / `get_for_you_products` plus simple signals (new, views, loves).

**Anti-goals (fails even if it works)**
- Rewards that feel like gambling: no spin wheels, mystery boxes, random XP. XP amounts are fixed and shown up front (maysir).
- A red heart. Red means Haram in this app; the heart is carrot orange (`--ion-color-carrot`). Status colours stay for verdicts only (brand guidelines §4, §6).
- XP that can be farmed: browse XP is counted and capped server-side, never by a client call to `award-points-v2` (which has no frequency limit).
- Making the search tool worse for people who come to look something up. Typing a query or setting a filter still gives the grid/list results.
- Exposing who loved what. Only counts are public.
- New running costs without approval (see §8; fee changes need three confirmations).

## 3. Constraints found in the code (2026-12-07)

- `src/views/search/SearchView.vue` (2,754 lines) has grid/list modes, filters, sort (`recent | views | trending | for_you`, For You is Pro), infinite scroll (page size 20), native ads every N cards (`HouseAdNativeCard`), `v-reveal` card animation, a honeypot card for scrapers. Product rows come from the `search_products` RPC.
- Save today lives only in `src/views/search/ItemDetailsView.vue` (`loadFoldersAndSavedState`, `openSaveModal`, `createNewFolder`, `saveToFolder`, `SaveLimitSheet`). It must be pulled into a reusable sheet + composable before the feed can use it (`useSavedLocations.ts` is the pattern).
- There is **no like/love table**. Live DB: `saved_items` 121 rows from 24 users; 2,421 approved products, all with a front photo; 14 categories; statuses Halal 394, Muslim-friendly 948, Syubhah 823, Haram 256.
- Views are counted by trigger `increment_product_view_count` on `activity_log` (once per session). Client-written, so not safe to base XP on.
- Points: `point_rules` + edge function `award-points-v2` (no frequency limit), `increment_points` is service-role only. Daily Missions decide once-a-day client-side from `point_logs`.
- Images: product fronts have a stored 500 px thumbnail (`front_thumb.jpg`) that `getOptimizedImageUrl` serves for free. Feed images must stay ≤ 500 px to use it. **Back photos may not have a thumbnail**: showing them in the feed could hit the per-image-billed transform. v1 shows the front only.
- Guests (anonymous scan sessions) earn no points; same rule applies here. Love and Save ask a guest to sign in (`useAuthGate`).
- Motion: `src/directives/reveal.ts` already pops cards in; confetti Lottie at `public/lottie/Confetti.json`.

## 4. Approaches considered

| | Approach | Trade-off |
|---|---|---|
| A | **Full-screen vertical swipe** (one product per screen, TikTok-like) | Most immersive, but static packaging photos make it feel thin, it buries the search tool, and it's the biggest build. |
| **B** | **Instagram-style Discover feed** inside Search: single-column product posts, story-style "shelves" row at top, rails mixed in, Browse (today's grid) one tap away | Feels social, fits the photos we have, keeps search intact, can ship in phases. Needs a second mode in an already long view. **Recommended.** |
| C | Keep the grid, add hearts and a browse quest only | Cheapest, but doesn't change how Search feels; little extra lingering. |

**Chosen: B** (owner, 2026-12-07), with A's best idea (full-screen swiping) kept small as "Shelf stories" in phase 2.

## 5. The design (approach B)

### 5.1 Search tab layout
- A two-segment switch under the header: **Discover | Browse**. Browse is today's grid/list, unchanged.
- Discover is the default when there is no query and no filter (owner confirmed). Typing in the search bar or applying a filter switches to Browse automatically; clearing goes back.
- The current floating search pill, grid/list and filter buttons stay. In Discover the grid/list button is hidden.

### 5.2 Daily quest chip
- Top of Discover: "Today's discovery · 4/10" with a small ring and three milestone dots (3, 6, 10).
- Collapses into a small sticky ring in the header while scrolling.
- Tapping explains the rule in one sheet: "Open products to discover them. 3 → +5 XP, 6 → +5 XP, 10 → +10 XP. Resets at midnight Taipei time."
- A product counts once per day when its details page (or quick look, phase 2) has been open for ≥ 3 s.

### 5.3 Product post card
Top to bottom:
1. Header row: store avatar(s) + "at 7-Eleven", category, "3 d ago", and "added by <name>" (see §5.10).
2. Square photo (front, 500 px thumb). Verdict pill bottom-left, always with label text. Partner tier badge top-left as today.
3. Action row: **♥ Love** (count), **Save** (bookmark), **Share** (existing share card; `share_card` already gives 5 XP), and on the right a "Why?" chip that opens details at the ingredients section.
4. Name (2 lines max), then one line of reason when we have it (from product verdict info), e.g. "1 ingredient to check: gelatin". Builder decides the source; if none, omit.
5. Love count is public on every card (owner: people should see what is loved and popular). Show the number whenever it is ≥ 1; at 0 show the outline heart only.

Interactions: tap photo or name → details. Double-tap photo → love with burst. Long-press → quick menu (Love, Save, Share, Not interested — phase 2).

### 5.4 Modules woven into the feed (phase 2 except native ads)
Every ~6 posts one module, rotating ("Most loved" and "Trending" use the public love counts):
- **Trending this week** (horizontal rail, by views)
- **New this week**
- **Most loved**
- **Halal swaps**: "Looking for snacks? These are Halal" — rail of Halal / Muslim-friendly products in a category the user opened recently. High value for this audience.
- **Because you loved …** (one free rail; the full personalised order stays Pro "For You")
- Existing `HouseAdNativeCard` keeps its slot. Partner products (Gold/Silver/Bronze) appear as posts with their tier badge, at the frequency the tier already gets.

After ~40 posts: a divider "You're up to date with new products 🎉" then older picks continue. Honest stopping point, still endless if the user wants.

### 5.5 Shelf stories (phase 2)
A row of circles at the top: stores (7-Eleven, FamilyMart, PX Mart, Carrefour …) and categories. Orange ring = products added there since the user last looked. Tap → full-screen story of up to 10 products from that shelf: tap right/left, progress bars, double-tap to love, swipe up for details. Each product viewed ≥ 3 s in a story counts toward the daily quest.

### 5.6 Love
- New table `product_loves (user_id, product_id, created_at)`, primary key (user_id, product_id). RLS: a user inserts/deletes/reads only their own rows.
- `products.love_count int default 0`, kept by trigger on insert/delete. `search_products` returns it.
- Optimistic UI; on error revert and toast.
- Where loves show up: a **"Loved"** list at the top of the saved items page (free, unlimited, no folders). Clear split: **Love = quick, free, a signal; Save = organised folders (5 free, Pro unlimited).**
- Love feeds sort/ranking: "Most loved" rail, and as a signal for For You (phase 2, Pro).
- Love is shown on: feed post, product details (next to Save), and Browse grid cards (small heart corner, phase 2).

### 5.7 Save (reuse)
- Extract the details page's save logic into `useSavedItems` + `SaveProductSheet.vue`; use it in both details and the feed. No behaviour change: same folders, same `FREE_SAVE_LIMIT`, same `SaveLimitSheet` and paywall source names.

### 5.8 Rewards (fixed, transparent, capped server-side)
| What | Reward | Cap |
|---|---|---|
| Discover 3 / 6 / 10 distinct products in a day | +5 / +5 / +10 XP | 20 XP/day |
| New Daily Mission "Discover 5 products" (shows in DailyMissions) | +5 XP (mission rule) | once/day |
| Browse streak 3 / 7 / 30 days | achievement badge (existing achievements + badge cosmetics) | once each |
| Explorer badges: opened products in all 14 categories; 5 different stores | achievement badge | once each |
| **Contributor**: a product you added reaches 10 / 50 / 100 loves | +10 / +20 / +50 XP + notification | once per product per milestone |
| Loving or saving itself | no XP (keeps love honest) | — |

Server side: new table `product_browse_days (user_id, product_id, day date)` PK all three, written only by a `security definer` RPC `record_product_discovery(p_product_id uuid)` that (1) refuses guests, (2) inserts if new, (3) counts today's rows (Asia/Taipei date), (4) at 3/6/10 inserts the `point_logs` row and calls `increment_points` once per milestone per day, (5) returns `{count_today, milestones_hit, awarded_now}`. New `point_rules` rows: `browse_milestone_3`, `browse_milestone_6`, `browse_milestone_10`, `mission_discover_products`, `product_loved_10/50/100`. Contributor milestones via trigger on `product_loves`, idempotent per (product, milestone).

### 5.9 Motion (gentle and short; all off under `prefers-reduced-motion`)
- Double-tap: orange heart scales 0 → 1.2 → 1 and fades over the photo, ~450 ms. Light haptic on native.
- Heart button: pop 1 → 1.25 → 1 (200 ms), count rolls up by one.
- Save: bookmark fills with a short slide.
- XP earned: small "+5 XP" chip floats up from the quest ring and fades (600 ms). Milestone 10 → existing confetti, once a day.
- Cards: existing `v-reveal`. Stories: progress bars only.
- No shaking, no auto-playing anything, no sounds.

### 5.10 Contributor credit ("added by")
Owner decision: posts show who added the product.
- Public profile (`user_profiles.public_profile = true`): their display name.
- Private profile: **only** the themed alias (Boba, Mochi, Tofu …), never the display name they typed, never their user id.
- The alias today is computed client-side from the user id by `getThemedAnonymousName` in `src/composables/useLeaderboard.ts`. The feed must not send a private contributor's id to the client, so the feed RPC computes the name **server-side**: a SQL function `themed_alias(uuid)` that reproduces the JS hash exactly (32-bit wrap-around, same 15-name list, same order), returning `contributor_name` and `contributor_is_alias`. A unit test runs both implementations on a fixed list of ids and must match, so a private user is the same alias on the leaderboard and in the feed.
- Products with no `added_by` (or admin imports): no "added by" line.

### 5.11 Impressions (owner: yes, for the future business model)
- An impression = a post or rail card at least 50 % visible for ≥ 1 s (IntersectionObserver), counted once per product per app session on the client.
- Client batches seen product ids and flushes every 30 s, on tab leave and on app pause: one RPC call `record_feed_impressions(p_product_ids uuid[], p_surface text)` per flush, max 100 ids.
- Server stores **aggregates, not rows per view**: `product_feed_stats_daily (product_id, day, surface, impressions, opens, loves, saves)` primary key (product_id, day, surface), upserted with `+ n`. Opens/loves/saves counters are bumped by the existing RPCs/triggers so partner analytics later read one table.
- Guests count too (anonymous impressions are useful for partners); no user id is stored in this table.
- Abuse limit: the RPC ignores more than 100 ids per call and more than ~60 calls per user per hour (simple counter), so nobody can inflate a partner's numbers cheaply.
- **Cost gate:** this adds steady database writes (est. one small upsert batch per active user every 30 s while scrolling; at today's user numbers well within the current plan, so likely $0, but it is usage-based). Per the owner's rule, applying this migration needs **three separate confirmations** stating the cost. Ship it behind a flag (`discover_impressions_enabled`) that defaults off until confirmed.

## 6. Analytics events (ActivityLogService)
`discover_open`, (impressions go to `product_feed_stats_daily`, not activity_log, see §5.11), `discover_post_open`, `product_love` / `product_unlove` (source: feed | details | story | grid), `product_save_success` (add `source`), `discover_module_tap` (module), `discover_quest_milestone`, `shelf_story_open` / `shelf_story_complete`, `discover_caught_up`.

## 7. i18n
New keys under `search.discover.*`, `search.love.*`, `missions.discover*`. Ship en, zh-TW, id at least (same as Events); other locales fall back to English until translated. Locale parity test must pass.

## 8. Business model and cost

**B2C**
- Save in the feed meets the existing 5-item free limit more often → `SaveLimitSheet` → Pro. No new price.
- Personalised Discover order (loves + history, "For You") stays Pro. Free users get the standard order plus one "Because you loved" rail as a taste.
- XP is not money and can't be bought or cashed out.

**B2B**
- Partner products already carry tiers; in Discover they appear as posts with tier badges at their tier's frequency, which makes the tiers worth more.
- Business dashboard (phase 3): loves, saves, impressions, opens and open rate per product, from `product_feed_stats_daily` → a reason to upgrade the partner tier, and the data a future paid placement would be sold on. No new paid product without owner decision.

**Running cost (estimate, needs confirmation)**
- Two small tables, one trigger, one RPC: negligible at 2.4k products.
- Images: feed stays on free 500 px thumbnails. **No back photos in the feed**, no new transforms.
- No Realtime for love counts (counts refresh on load).
- Impressions (owner wants them): aggregated daily counters, batched flushes, behind a flag; three-confirmation cost gate before the migration is applied (§5.11).
- Anything that adds a fee goes through the three-confirmation rule.

**Islamic money rules**: no random rewards, no paid boosts disguised as content (sponsored = labelled), clear prices (none added).

## 9. Phases (for the builder)

1. **Phase 1, MVP**: love table + trigger + RLS + `love_count` in `search_products`; `record_product_discovery` RPC + point rules; `themed_alias` + contributor name in the feed query; impressions table + RPC + client batching behind the off-by-default flag; extract Save into composable/sheet; Discover | Browse switch; post card with love/save/share, double-tap; quest chip + sheet; "Loved" list in saved items; heart on details page; i18n en/zh-TW/id; analytics; tests (unit for composables, SQL test of the RPC cap).
2. **Phase 2, discovery**: rails (trending, new, most loved, Halal swaps, because you loved); shelf stories; heart on Browse grid; Daily Mission "Discover 5"; streak + explorer achievements; contributor love milestones + notification; "caught up" divider.
3. **Phase 3, business**: partner analytics (loves/saves/impressions) in Business dashboard; "Not interested"; love signal in For You.

Each phase: its own branch from `main`, `git commit -s` (DCO), migration applied only after owner OK, real-device check on Android and iOS.

## 10. Owner decisions (2026-12-07)
1. Approach B: yes. Discover is the default view of Search.
2. XP amounts: 3/6/10 → 5/5/10 (cap 20/day); contributor 10/50/100 loves → 10/20/50 XP. Approved.
3. "Added by": yes. Private profiles show only their themed alias, never the nickname they typed (§5.10).
4. Love counts: public, so people see what is loved, trending and popular (§5.3).
5. Impressions: yes, for the future business model (§5.11), behind the cost gate.

## 11. Left to the builder
Exact component split of `SearchView.vue` (Discover should be its own component, `DiscoverFeed.vue`, not more lines in SearchView), ordering query for the feed, rail queries, the reason-line source, empty/error/offline states, skeletons, dark mode, RTL (Arabic, Urdu) layout of the action row.
