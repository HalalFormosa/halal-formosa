-- Free seller plan, per store per calendar month (Asia/Taipei):
--   2 pre-orders (1 open at a time), NT$5,000 of in-app orders, 20 items sold (total quantity).
-- Source: supabase/migrations/20261218050000_free_plan_limits.sql
-- Replaces the 20-orders-per-pre-order limit of 20261218040000_preorder_limits.sql.
-- Sales are item totals without delivery fees, by the day the order was placed. Declined, cancelled
-- and unpaid ECPay orders don't count. Items are a hard limit. The order that crosses NT$5,000 still
-- goes through; the next one is refused until the 1st. Orders already placed are never blocked.
-- A store can be given higher limits in store_preorder_limits (admins only).

-- 1. The old limit per pre-order goes away.
drop trigger if exists trg_mp_guard_drop_order on public.store_orders;
drop trigger if exists trg_mp_after_drop_order on public.store_orders;
drop function if exists public.mp_guard_drop_order();
drop function if exists public.mp_after_drop_order();
drop function if exists public.get_drop_capacity(uuid);
drop function if exists public.get_store_preorder_limits(uuid);
drop function if exists public.mp_drop_order_count(uuid);
drop function if exists public.mp_preorder_limits(uuid);

-- 2. Limits per store. The defaults for stores without a row live in mp_preorder_limits only.
alter table public.store_preorder_limits
  drop column if exists max_orders,
  add column if not exists max_monthly_drops integer not null default 2 check (max_monthly_drops between 1 and 1000),
  add column if not exists max_monthly_sales integer not null default 5000 check (max_monthly_sales between 1 and 100000000),
  add column if not exists max_monthly_items integer not null default 20 check (max_monthly_items between 1 and 1000000);

create index if not exists store_orders_store_created_idx on public.store_orders (store_id, created_at);

alter table public.notifications
  drop constraint if exists notifications_type_check,
  add constraint notifications_type_check check (type in (
    'product_approved', 'product_rejected', 'location_approved', 'location_rejected', 'report_reply',
    'store_order_new', 'store_order_accepted', 'store_order_rejected', 'store_order_payment_sent',
    'store_order_ready', 'store_order_delivered', 'store_order_completed', 'store_order_cancelled',
    'store_drop_almost_full', 'store_drop_full', 'store_plan_almost_full', 'store_plan_full'));

create or replace function public.mp_preorder_limits(
  p_store_id uuid, out max_open_drops integer, out max_monthly_drops integer,
  out max_monthly_sales integer, out max_monthly_items integer)
language sql stable security definer
set search_path = public
as $$
  select coalesce(l.max_open_drops, 1), coalesce(l.max_monthly_drops, 2),
         coalesce(l.max_monthly_sales, 5000), coalesce(l.max_monthly_items, 20)
  from (select 1) one left join public.store_preorder_limits l on l.store_id = p_store_id;
$$;

-- 3. What a store used this month.
create or replace function public.mp_month_usage(p_store_id uuid, out sales numeric, out items integer)
language sql stable security definer
set search_path = public
as $$
  with o as (
    select so.id, so.total_amount - coalesce(so.shipping_fee, 0) as amount
    from public.store_orders so
    where so.store_id = p_store_id
      and so.status not in ('rejected', 'cancelled', 'pending')
      and so.created_at >= date_trunc('month', now() at time zone 'Asia/Taipei') at time zone 'Asia/Taipei')
  select (select coalesce(sum(o.amount), 0) from o),
         (select coalesce(sum(oi.quantity), 0)::int from public.store_order_items oi join o on o.id = oi.order_id);
$$;

-- Pre-orders opening in the same month as p_month. Drafts don't count; a cancelled one counts only
-- if it got orders, so a mistake can be taken back but closing and reopening isn't a way around it.
create or replace function public.mp_month_drops(p_store_id uuid, p_month timestamptz, p_except uuid default null)
returns integer
language sql stable security definer
set search_path = public
as $$
  select count(*)::int from public.store_drops d
  where d.store_id = p_store_id and d.id is distinct from p_except
    and date_trunc('month', d.opens_at at time zone 'Asia/Taipei') = date_trunc('month', p_month at time zone 'Asia/Taipei')
    and (d.status = 'published' or exists (select 1 from public.store_orders o where o.drop_id = d.id));
$$;

-- 4. Pre-orders: one open at a time, two a month.
create or replace function public.guard_store_drop()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  new.updated_at := now();
  if auth.uid() is null or public.is_admin() then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    if new.store_id is distinct from old.store_id or old.status = 'removed' then
      raise exception 'not_allowed' using errcode = '42501';
    end if;
  end if;
  if new.status = 'removed' then  -- removal is for admins (moderation)
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  -- Checked when a pre-order is published or its window changes, so editing an open one always works.
  if new.status = 'published' and new.closes_at > now()
     and (tg_op = 'INSERT' or old.status is distinct from 'published'
          or new.opens_at is distinct from old.opens_at or new.closes_at is distinct from old.closes_at) then
    -- One publish at a time per store, so two quick taps can't both pass.
    perform pg_advisory_xact_lock(hashtextextended('store_drop:' || new.store_id::text, 0));
    if public.mp_drop_window_full(new.store_id, new.id, new.opens_at, new.closes_at) then
      raise exception 'open_drop_limit' using errcode = '22023';
    end if;
    if public.mp_month_drops(new.store_id, new.opens_at, new.id)
       >= (select l.max_monthly_drops from public.mp_preorder_limits(new.store_id) l) then
      raise exception 'monthly_drop_limit' using errcode = '22023';
    end if;
    -- Hidden spam stop: 50 published drops that have not closed yet, per store.
    if (select count(*) from public.store_drops d
        where d.store_id = new.store_id and d.status = 'published' and d.closes_at > now()
          and d.id <> new.id) >= 50 then
      raise exception 'too_many_open_drops' using errcode = '22023';
    end if;
  end if;
  return new;
end;
$$;

-- 5. Orders: refused once the month's sales or items are used up.
create or replace function public.mp_guard_monthly_order()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  v_used record;
  v_max record;
begin
  if new.store_id is null then
    return new;
  end if;
  -- One order at a time per store, so two buyers can't both take the last items.
  perform pg_advisory_xact_lock(hashtextextended('store_plan:' || new.store_id::text, 0));
  select * into v_used from public.mp_month_usage(new.store_id);
  select * into v_max from public.mp_preorder_limits(new.store_id);
  if v_used.sales >= v_max.max_monthly_sales or v_used.items >= v_max.max_monthly_items then
    raise exception 'monthly_limit' using errcode = '22023';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_mp_guard_monthly_order on public.store_orders;
create trigger trg_mp_guard_monthly_order
  before insert on public.store_orders
  for each row execute function public.mp_guard_monthly_order();

-- Runs once the order's items are in: refuses an order with more items than are left, and tells the
-- seller when the month passes three quarters, and when it is used up.
create or replace function public.mp_after_order_items()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  v_order record;
  v_used record;
  v_max record;
  v_owner uuid;
  v_after numeric;
  v_before numeric;
begin
  for v_order in
    select o.id, o.store_id, o.total_amount - coalesce(o.shipping_fee, 0) as amount, sum(n.quantity)::int as quantity
    from new_items n join public.store_orders o on o.id = n.order_id
    where o.store_id is not null and o.status not in ('rejected', 'cancelled', 'pending')
    group by o.id
  loop
    select * into v_used from public.mp_month_usage(v_order.store_id);
    select * into v_max from public.mp_preorder_limits(v_order.store_id);
    if v_used.items > v_max.max_monthly_items then
      raise exception 'monthly_item_limit' using errcode = '22023';
    end if;
    -- How much of the plan is used: whichever of sales and items is further along.
    v_after := greatest(v_used.sales / v_max.max_monthly_sales, v_used.items::numeric / v_max.max_monthly_items);
    v_before := greatest((v_used.sales - v_order.amount) / v_max.max_monthly_sales,
                         (v_used.items - v_order.quantity)::numeric / v_max.max_monthly_items);
    if (v_after >= 1 and v_before < 1) or (v_after >= 0.75 and v_before < 0.75) then
      select s.user_id into v_owner from public.merchant_stores s where s.id = v_order.store_id;
      perform public.mp_notify(v_owner,
        case when v_after >= 1 then 'store_plan_full' else 'store_plan_almost_full' end,
        case when v_after >= 1 then 'You reached this month''s free limit' else 'You are close to this month''s free limit' end,
        v_used.items || ' of ' || v_max.max_monthly_items || ' items and NT$' || to_char(v_used.sales, 'FM999,999,990')
          || ' of NT$' || to_char(v_max.max_monthly_sales, 'FM999,999,990') || ' this month.',
        '/merchant/store/sales', v_order.id);
    end if;
  end loop;
  return null;
end;
$$;

drop trigger if exists trg_mp_after_order_items on public.store_order_items;
create trigger trg_mp_after_order_items
  after insert on public.store_order_items
  referencing new table as new_items
  for each statement execute function public.mp_after_order_items();

-- 6. For the app. Buyers see whether the store can take orders and how many items are left;
-- only its managers see the rest.
create or replace function public.get_store_plan_usage(p_store_id uuid)
returns jsonb
language plpgsql stable security definer
set search_path = public
as $$
declare
  v_used record;
  v_max record;
  v_manager boolean := coalesce(public.can_manage_merchant_store(p_store_id), false);
  v_public jsonb;
begin
  if not v_manager and not exists (select 1 from public.merchant_stores s where s.id = p_store_id and s.is_active) then
    return null;
  end if;
  select * into v_used from public.mp_month_usage(p_store_id);
  select * into v_max from public.mp_preorder_limits(p_store_id);
  v_public := jsonb_build_object(
    'full', v_used.sales >= v_max.max_monthly_sales or v_used.items >= v_max.max_monthly_items,
    'items_left', greatest(0, v_max.max_monthly_items - v_used.items));
  if not v_manager then
    return v_public;
  end if;
  return v_public || jsonb_build_object('numbers', jsonb_build_object(
    'sales', v_used.sales, 'max_sales', v_max.max_monthly_sales,
    'items', v_used.items, 'max_items', v_max.max_monthly_items,
    'drops', public.mp_month_drops(p_store_id, now()), 'max_drops', v_max.max_monthly_drops,
    'max_open_drops', v_max.max_open_drops));
end;
$$;

revoke all on function public.mp_preorder_limits(uuid) from public, anon, authenticated;
revoke all on function public.mp_month_usage(uuid) from public, anon, authenticated;
revoke all on function public.mp_month_drops(uuid, timestamptz, uuid) from public, anon, authenticated;
revoke all on function public.mp_guard_monthly_order() from public, anon, authenticated;
revoke all on function public.mp_after_order_items() from public, anon, authenticated;
revoke all on function public.get_store_plan_usage(uuid) from public;
grant execute on function public.get_store_plan_usage(uuid) to anon, authenticated;
