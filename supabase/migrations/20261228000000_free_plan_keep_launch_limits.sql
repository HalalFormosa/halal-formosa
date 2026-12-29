-- Free seller plan: the launch limits stay (owner decision 2026-12-28). Per store per calendar month (Asia/Taipei):
--   4 pre-orders, 50 items, NT$5,000 of in-app orders, 1 open pre-order at a time.
-- Replaces mp_preorder_limits of 20261221010000, which went back to 2 pre-orders and 20 items on 1 April 2027.
-- Stores with a row in store_preorder_limits keep what an admin set.

create or replace function public.mp_preorder_limits(
  p_store_id uuid, out max_open_drops integer, out max_monthly_drops integer,
  out max_monthly_sales integer, out max_monthly_items integer)
language sql stable security definer
set search_path = public
as $$
  select coalesce(l.max_open_drops, 1),
         coalesce(l.max_monthly_drops, 4),
         coalesce(l.max_monthly_sales, 5000),
         coalesce(l.max_monthly_items, 50)
  from (select 1) one
  left join public.store_preorder_limits l on l.store_id = p_store_id;
$$;

revoke all on function public.mp_preorder_limits(uuid) from public, anon, authenticated;

-- A row in store_preorder_limits sets all four numbers, so a new row starts from the same ones.
alter table public.store_preorder_limits
  alter column max_monthly_drops set default 4,
  alter column max_monthly_items set default 50;
