-- Pre-order limits (free plan): 20 orders per pre-order, 1 pre-order open at a time.
-- Source: supabase/migrations/20261218040000_preorder_limits.sql
-- A store can be given higher limits with a row in store_preorder_limits (admins only).

create table if not exists public.store_preorder_limits (
  store_id       uuid primary key references public.merchant_stores(id) on delete cascade,
  max_orders     integer not null default 20 check (max_orders between 1 and 10000),
  max_open_drops integer not null default 1 check (max_open_drops between 1 and 50),
  note           text check (note is null or char_length(note) <= 300),
  updated_at     timestamptz not null default now()
);
alter table public.store_preorder_limits enable row level security;
revoke all on public.store_preorder_limits from anon, authenticated;
grant select, insert, update, delete on public.store_preorder_limits to authenticated;
drop policy if exists "Admins manage pre-order limits" on public.store_preorder_limits;
create policy "Admins manage pre-order limits" on public.store_preorder_limits
  for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- The defaults live here only.
create or replace function public.mp_preorder_limits(p_store_id uuid, out max_orders integer, out max_open_drops integer)
language sql stable security definer
set search_path = public
as $$
  select coalesce(l.max_orders, 20), coalesce(l.max_open_drops, 1)
  from (select 1) one left join public.store_preorder_limits l on l.store_id = p_store_id;
$$;

-- Orders that use up a place. Declined and cancelled ones don't.
create or replace function public.mp_drop_order_count(p_drop_id uuid)
returns integer
language sql stable security definer
set search_path = public
as $$
  select count(*)::int from public.store_orders o
  where o.drop_id = p_drop_id and o.status not in ('rejected', 'cancelled');
$$;

-- True when the store already has its full number of published pre-orders taking orders in this window.
-- Back-to-back windows are fine, so next week's pre-order can be published early.
create or replace function public.mp_drop_window_full(p_store_id uuid, p_drop_id uuid, p_opens timestamptz, p_closes timestamptz)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select (select count(*) from public.store_drops d
          where d.store_id = p_store_id and d.status = 'published' and d.closes_at > now()
            and d.id is distinct from p_drop_id
            and d.opens_at < p_closes and d.closes_at > p_opens)
         >= (select l.max_open_drops from public.mp_preorder_limits(p_store_id) l);
$$;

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

-- Stops an order once the pre-order has its full number of orders.
create or replace function public.mp_guard_drop_order()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  if new.drop_id is null then
    return new;
  end if;
  -- Same lock as place_marketplace_order, so the last place can't be sold twice.
  perform 1 from public.store_drops where id = new.drop_id for update;
  if public.mp_drop_order_count(new.drop_id)
     >= (select l.max_orders from public.mp_preorder_limits(new.store_id) l) then
    raise exception 'drop_full' using errcode = '22023';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_mp_guard_drop_order on public.store_orders;
create trigger trg_mp_guard_drop_order
  before insert on public.store_orders
  for each row execute function public.mp_guard_drop_order();

-- Tells the seller when three quarters of the places are used, and when it is full.
create or replace function public.mp_after_drop_order()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  v_used integer;
  v_max integer;
  v_owner uuid;
  v_title text;
begin
  if new.drop_id is null then
    return null;
  end if;
  v_used := public.mp_drop_order_count(new.drop_id);
  select l.max_orders into v_max from public.mp_preorder_limits(new.store_id) l;
  if v_used = v_max or v_used = ceil(v_max * 0.75)::int then
    select s.user_id into v_owner from public.merchant_stores s where s.id = new.store_id;
    select d.title into v_title from public.store_drops d where d.id = new.drop_id;
    perform public.mp_notify(v_owner,
      case when v_used = v_max then 'store_drop_full' else 'store_drop_almost_full' end,
      case when v_used = v_max then 'Your pre-order is full' else 'Your pre-order is almost full' end,
      v_title || ': ' || v_used || ' of ' || v_max || ' orders.',
      '/merchant/store/drops/' || new.drop_id, new.id);
  end if;
  return null;
end;
$$;

drop trigger if exists trg_mp_after_drop_order on public.store_orders;
create trigger trg_mp_after_drop_order
  after insert on public.store_orders
  for each row execute function public.mp_after_drop_order();

-- For the app. Everyone sees whether it is full; only the store's managers see the numbers.
create or replace function public.get_drop_capacity(p_drop_id uuid)
returns jsonb
language plpgsql stable security definer
set search_path = public
as $$
declare
  v_store uuid;
  v_used integer;
  v_max integer;
  v_manager boolean;
begin
  select d.store_id, coalesce(public.can_manage_merchant_store(d.store_id), false) into v_store, v_manager
  from public.store_drops d join public.merchant_stores s on s.id = d.store_id
  where d.id = p_drop_id
    and ((d.status = 'published' and s.is_active) or public.can_manage_merchant_store(d.store_id));
  if v_store is null then
    return null;
  end if;
  v_used := public.mp_drop_order_count(p_drop_id);
  select l.max_orders into v_max from public.mp_preorder_limits(v_store) l;
  if v_manager then
    return jsonb_build_object('full', v_used >= v_max, 'can_manage', true, 'used', v_used, 'max', v_max);
  end if;
  return jsonb_build_object('full', v_used >= v_max, 'can_manage', false);
end;
$$;

-- The seller's own limits, for the pre-order list.
create or replace function public.get_store_preorder_limits(p_store_id uuid)
returns jsonb
language plpgsql stable security definer
set search_path = public
as $$
begin
  if public.mp_is_guest() or not coalesce(public.can_manage_merchant_store(p_store_id), false) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return (select jsonb_build_object('max_orders', l.max_orders, 'max_open_drops', l.max_open_drops)
          from public.mp_preorder_limits(p_store_id) l);
end;
$$;

revoke all on function public.mp_preorder_limits(uuid) from public, anon, authenticated;
revoke all on function public.mp_drop_order_count(uuid) from public, anon, authenticated;
revoke all on function public.mp_drop_window_full(uuid, uuid, timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public.mp_guard_drop_order() from public, anon, authenticated;
revoke all on function public.mp_after_drop_order() from public, anon, authenticated;
revoke all on function public.get_drop_capacity(uuid) from public;
revoke all on function public.get_store_preorder_limits(uuid) from public, anon;
grant execute on function public.get_drop_capacity(uuid) to anon, authenticated;
grant execute on function public.get_store_preorder_limits(uuid) to authenticated;
