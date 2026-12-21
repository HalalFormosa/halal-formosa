-- Free seller plan: a launch trial (owner decision 2026-12-21), per store per calendar month (Asia/Taipei):
--   until 31 March 2027:  4 pre-orders, 50 items, NT$5,000 of in-app orders, 1 open pre-order at a time.
--   from 1 April 2027:    back to 2 pre-orders, 20 items, NT$5,000, 1 open (the limits of 20261218050000).
-- The switch happens by itself at 1 April 00:00 Asia/Taipei, a month boundary, so no month changes limits halfway.
-- To extend the trial, replace the date below. Stores with a row in store_preorder_limits keep what an admin set.
-- The seller usage card (src/components/store/SellerPlanUsage.vue) shows the same end date; change both together.

create or replace function public.mp_preorder_limits(
  p_store_id uuid, out max_open_drops integer, out max_monthly_drops integer,
  out max_monthly_sales integer, out max_monthly_items integer)
language sql stable security definer
set search_path = public
as $$
  select coalesce(l.max_open_drops, 1),
         coalesce(l.max_monthly_drops, case when t.trial then 4 else 2 end),
         coalesce(l.max_monthly_sales, 5000),
         coalesce(l.max_monthly_items, case when t.trial then 50 else 20 end)
  from (select now() < timestamptz '2027-04-01 00:00:00+08' as trial) t
  left join public.store_preorder_limits l on l.store_id = p_store_id;
$$;
