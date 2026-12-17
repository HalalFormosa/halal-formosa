-- Marketplace 2.2: pay the seller directly (cash / bank transfer), drops (pre-order windows),
-- promo posts for the Reels | Marketplace switch, and group links behind a join request.
-- Plan: docs/plans/marketplace-2-2-plan.md (owner decisions 2026-12-18).
--
-- Also closes three existing gaps:
--   1. a user could flip their own merchant application from pending to approved (the approval
--      trigger then created their store);
--   2. a user could insert a merchant_stores row for themselves directly;
--   3. a buyer could insert an order with any status/price, and order items with any unit price.
-- After this migration orders are created only by place_marketplace_order(), and every status
-- change goes through the RPCs below. The ECPay edge functions use the service role and are not
-- affected. Production builds still ship VITE_STORE_UNDER_CONSTRUCTION=true, so no released app
-- can place orders today; nothing live breaks.
--
-- Mirror in the admin console (D:\PROJECT\admin-halal-formosa): merchant applications now carry
-- seller_type / community_id / self_declared_at, and order status changes use the RPCs.
-- Tested 2026-12-18 in a rolled-back transaction on production before applying.

-- =============================================================================================
-- 0. Store columns + who may manage a store (owner, its community's managers, admins)
-- =============================================================================================

alter table public.merchant_stores
  add column if not exists seller_type text not null default 'business',
  add column if not exists community_id uuid references public.communities(id) on delete set null,
  add column if not exists payment_methods text[] not null default array['cash']::text[],
  add column if not exists local_delivery_fee integer not null default 0,
  add column if not exists shipping_fee integer not null default 0,
  add column if not exists pickup_note text;

alter table public.merchant_stores
  drop constraint if exists merchant_stores_seller_type_check,
  add constraint merchant_stores_seller_type_check check (seller_type in ('business', 'home', 'community')),
  drop constraint if exists merchant_stores_payment_methods_check,
  add constraint merchant_stores_payment_methods_check check (
    cardinality(payment_methods) >= 1
    and payment_methods <@ array['cash', 'bank_transfer', 'ecpay_cvs', 'ecpay_online']::text[]),
  drop constraint if exists merchant_stores_fees_check,
  add constraint merchant_stores_fees_check check (
    local_delivery_fee between 0 and 5000 and shipping_fee between 0 and 5000),
  drop constraint if exists merchant_stores_pickup_note_check,
  add constraint merchant_stores_pickup_note_check check (pickup_note is null or char_length(pickup_note) <= 300);

-- merchant_stores is read through column grants (sender lockdown), so new public columns need
-- their own grant. Also add them to MERCHANT_STORE_PUBLIC_COLUMNS in src/utils/merchantStore.ts.
grant select (seller_type, community_id, payment_methods, local_delivery_fee, shipping_fee, pickup_note)
  on public.merchant_stores to anon, authenticated;

create or replace function public.can_manage_merchant_store(p_store_id uuid)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select auth.uid() is not null and (
    public.is_admin()
    or exists (
      select 1 from public.merchant_stores s
      where s.id = p_store_id
        and (s.user_id = auth.uid()
             or (s.community_id is not null and exists (
                   select 1 from public.community_managers m
                   where m.community_id = s.community_id and m.user_id = auth.uid())))
    )
  );
$$;
-- anon needs execute too: the public read policies on drops and posts call it (it returns false
-- without a signed-in user).
grant execute on function public.can_manage_merchant_store(uuid) to anon, authenticated;

create or replace function public.mp_is_guest()
returns boolean
language sql stable
as $$ select coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false); $$;

-- =============================================================================================
-- 1. Merchant applications: seller types, and no more self-approval
-- =============================================================================================

alter table public.merchant_applications
  add column if not exists seller_type text not null default 'business',
  add column if not exists community_id uuid references public.communities(id) on delete set null,
  add column if not exists self_declared_at timestamptz;

alter table public.merchant_applications
  drop constraint if exists merchant_applications_seller_type_check,
  add constraint merchant_applications_seller_type_check check (seller_type in ('business', 'home', 'community')),
  drop constraint if exists merchant_applications_community_check,
  add constraint merchant_applications_community_check check (
    (seller_type = 'community') = (community_id is not null));

create or replace function public.guard_merchant_application()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  if auth.uid() is null or public.is_admin() then  -- service role / admin
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.status := 'pending';
    new.rejection_reason := null;
  else
    if new.user_id is distinct from old.user_id or old.status = 'approved' then
      raise exception 'not_allowed' using errcode = '42501';
    end if;
    -- The applicant may only resubmit a rejected application. Approval is for admins.
    if new.status is distinct from old.status
       and not (old.status = 'rejected' and new.status = 'pending') then
      raise exception 'not_allowed' using errcode = '42501';
    end if;
    new.rejection_reason := case when new.status = 'pending' and old.status = 'rejected'
                                 then null else old.rejection_reason end;
  end if;

  -- A community store can only be requested by a manager of a verified community.
  if new.seller_type = 'community' then
    if not exists (select 1 from public.communities c
                   where c.id = new.community_id and c.status = 'verified')
       or not public.is_community_member_manager(new.community_id) then
      raise exception 'community_not_managed' using errcode = '42501';
    end if;
  end if;

  -- Home sellers confirm the self-declaration (halal ingredients, hygiene, Taiwan rules).
  if new.seller_type = 'home' and new.self_declared_at is null then
    raise exception 'self_declaration_required' using errcode = '22023';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_guard_merchant_application on public.merchant_applications;
create trigger trg_guard_merchant_application
  before insert or update on public.merchant_applications
  for each row execute function public.guard_merchant_application();

create or replace function public.handle_merchant_approval()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  if (new.status = 'approved' and old.status = 'pending') then
    insert into public.merchant_stores (user_id, name, name_zh, description, is_active, seller_type, community_id)
    values (new.user_id, new.store_name, new.store_name_zh, new.store_description, true,
            new.seller_type, new.community_id)
    on conflict (user_id) do update set
      name = excluded.name,
      name_zh = excluded.name_zh,
      description = excluded.description,
      seller_type = excluded.seller_type,
      community_id = excluded.community_id,
      updated_at = now();
  end if;
  return new;
end;
$$;

-- =============================================================================================
-- 2. Merchant stores: no self-created stores; managers edit, but not ownership, type or ECPay
-- =============================================================================================

drop policy if exists "Users can manage their own merchant store" on public.merchant_stores;
drop policy if exists "Store managers update their merchant store" on public.merchant_stores;
create policy "Store managers update their merchant store" on public.merchant_stores
  for update to authenticated
  using (public.can_manage_merchant_store(id))
  with check (public.can_manage_merchant_store(id));

drop policy if exists "Admins manage merchant stores" on public.merchant_stores;
create policy "Admins manage merchant stores" on public.merchant_stores
  for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Bank details live here; read only through RPCs.
create table if not exists public.merchant_payout_details (
  store_id       uuid primary key references public.merchant_stores(id) on delete cascade,
  bank_code      text not null check (bank_code ~ '^[0-9]{3}$'),
  bank_name      text check (bank_name is null or char_length(bank_name) <= 60),
  branch_name    text check (branch_name is null or char_length(branch_name) <= 60),
  account_name   text not null check (char_length(account_name) between 1 and 80),
  account_number text not null check (account_number ~ '^[0-9-]{6,24}$'),
  updated_at     timestamptz not null default now(),
  updated_by     uuid default auth.uid()
);
alter table public.merchant_payout_details enable row level security;
revoke all on public.merchant_payout_details from anon, authenticated;

create or replace function public.guard_merchant_store_write()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  v_privileged boolean := auth.uid() is null or public.is_admin();
begin
  if not v_privileged then
    if new.user_id is distinct from old.user_id
       or new.seller_type is distinct from old.seller_type
       or new.community_id is distinct from old.community_id then
      raise exception 'not_allowed' using errcode = '42501';
    end if;
    -- ECPay methods stay off until ECPay is verified; only admins / service role turn them on.
    if exists (select 1 from unnest(new.payment_methods) m
               where m like 'ecpay_%' and not (m = any(old.payment_methods))) then
      raise exception 'payment_method_unavailable' using errcode = '22023';
    end if;
  end if;
  -- Bank transfer needs bank details first.
  if 'bank_transfer' = any(new.payment_methods)
     and not exists (select 1 from public.merchant_payout_details d where d.store_id = new.id) then
    raise exception 'bank_details_missing' using errcode = '22023';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_merchant_store_update on public.merchant_stores;
drop trigger if exists trg_guard_merchant_store_write on public.merchant_stores;
create trigger trg_guard_merchant_store_write
  before update on public.merchant_stores
  for each row execute function public.guard_merchant_store_write();

create or replace function public.get_store_payout(p_store_id uuid)
returns table (bank_code text, bank_name text, branch_name text, account_name text, account_number text, updated_at timestamptz)
language plpgsql stable security definer
set search_path = public
as $$
begin
  if not public.can_manage_merchant_store(p_store_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return query
    select d.bank_code, d.bank_name, d.branch_name, d.account_name, d.account_number, d.updated_at
    from public.merchant_payout_details d where d.store_id = p_store_id;
end;
$$;

-- Pass p_account_number = null to remove the bank details (bank transfer is then switched off).
create or replace function public.set_store_payout(
  p_store_id uuid, p_bank_code text, p_bank_name text, p_branch_name text,
  p_account_name text, p_account_number text)
returns void
language plpgsql security definer
set search_path = public
as $$
begin
  if public.mp_is_guest() or not public.can_manage_merchant_store(p_store_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_account_number is null then
    if exists (select 1 from public.store_orders o
               where o.store_id = p_store_id and o.payment_method = 'bank_transfer'
                 and o.status in ('awaiting_seller', 'accepted', 'payment_sent')) then
      raise exception 'open_transfer_orders' using errcode = '22023';
    end if;
    update public.merchant_stores
      set payment_methods = coalesce(nullif(array_remove(payment_methods, 'bank_transfer'), '{}'::text[]), array['cash']::text[])
      where id = p_store_id;
    delete from public.merchant_payout_details where store_id = p_store_id;
    return;
  end if;
  insert into public.merchant_payout_details
    (store_id, bank_code, bank_name, branch_name, account_name, account_number, updated_at, updated_by)
  values (p_store_id, trim(p_bank_code), nullif(trim(p_bank_name), ''), nullif(trim(p_branch_name), ''),
          trim(p_account_name), regexp_replace(p_account_number, '\s', '', 'g'), now(), auth.uid())
  on conflict (store_id) do update set
    bank_code = excluded.bank_code, bank_name = excluded.bank_name, branch_name = excluded.branch_name,
    account_name = excluded.account_name, account_number = excluded.account_number,
    updated_at = now(), updated_by = auth.uid();
end;
$$;

-- =============================================================================================
-- 3. Group links (LINE / WhatsApp / Telegram) behind a join request
-- =============================================================================================

create table if not exists public.merchant_group_links (
  store_id   uuid primary key references public.merchant_stores(id) on delete cascade,
  platform   text not null check (platform in ('line', 'whatsapp', 'telegram', 'other')),
  label      text check (label is null or char_length(label) <= 80),
  url        text not null check (url ~ '^https://[^[:space:]]+$' and char_length(url) <= 500),
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid()
);
alter table public.merchant_group_links enable row level security;
revoke all on public.merchant_group_links from anon, authenticated;

create table if not exists public.store_group_join_requests (
  id         uuid primary key default gen_random_uuid(),
  store_id   uuid not null references public.merchant_stores(id) on delete cascade,
  user_id    uuid not null references auth.users(id) on delete cascade,
  drop_id    uuid,  -- fk added after store_drops exists
  message    text check (message is null or char_length(message) <= 300),
  status     text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'revoked')),
  decided_by uuid,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (store_id, user_id)
);
create index if not exists store_group_join_requests_store_status_idx
  on public.store_group_join_requests (store_id, status, created_at desc);
alter table public.store_group_join_requests enable row level security;
revoke insert, update, delete on public.store_group_join_requests from anon, authenticated;

drop policy if exists "Requester or store managers read join requests" on public.store_group_join_requests;
create policy "Requester or store managers read join requests" on public.store_group_join_requests
  for select to authenticated
  using (user_id = auth.uid() or public.can_manage_merchant_store(store_id));

-- Store managers: set or remove (p_url = null) the store's group link.
create or replace function public.set_store_group_link(p_store_id uuid, p_platform text, p_url text, p_label text default null)
returns void
language plpgsql security definer
set search_path = public
as $$
begin
  if public.mp_is_guest() or not public.can_manage_merchant_store(p_store_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_url is null then
    delete from public.merchant_group_links where store_id = p_store_id;
    return;
  end if;
  insert into public.merchant_group_links (store_id, platform, label, url, updated_at, updated_by)
  values (p_store_id, p_platform, nullif(trim(p_label), ''), trim(p_url), now(), auth.uid())
  on conflict (store_id) do update set
    platform = excluded.platform, label = excluded.label, url = excluded.url,
    updated_at = now(), updated_by = auth.uid();
end;
$$;

-- Anyone: does this store have a group, and what is my request status? The url is returned only
-- to approved requesters and to the store's managers.
create or replace function public.get_store_group_info(p_store_id uuid)
returns table (has_group boolean, platform text, label text, my_status text, url text)
language plpgsql stable security definer
set search_path = public
as $$
declare
  v_link public.merchant_group_links;
  v_status text;
begin
  select * into v_link from public.merchant_group_links l where l.store_id = p_store_id;
  if auth.uid() is not null then
    select r.status into v_status from public.store_group_join_requests r
    where r.store_id = p_store_id and r.user_id = auth.uid();
  end if;
  return query select
    v_link.store_id is not null,
    v_link.platform,
    v_link.label,
    v_status,
    case when v_link.store_id is not null
              and (v_status = 'approved' or public.can_manage_merchant_store(p_store_id))
         then v_link.url end;
end;
$$;

create or replace function public.request_store_group_join(p_store_id uuid, p_drop_id uuid default null, p_message text default null)
returns text
language plpgsql security definer
set search_path = public
as $$
declare
  v_existing public.store_group_join_requests;
begin
  if auth.uid() is null or public.mp_is_guest() then
    raise exception 'sign_in_required' using errcode = '42501';
  end if;
  if not exists (select 1 from public.merchant_group_links l where l.store_id = p_store_id)
     or not exists (select 1 from public.merchant_stores s where s.id = p_store_id and s.is_active) then
    raise exception 'no_group' using errcode = '22023';
  end if;
  if p_drop_id is not null and not exists (
       select 1 from public.store_drops d where d.id = p_drop_id and d.store_id = p_store_id) then
    raise exception 'drop_not_found' using errcode = '22023';
  end if;
  -- Spam stop: at most 10 pending requests per user across all stores.
  if (select count(*) from public.store_group_join_requests r
      where r.user_id = auth.uid() and r.status = 'pending') >= 10 then
    raise exception 'too_many_requests' using errcode = '22023';
  end if;

  select * into v_existing from public.store_group_join_requests r
  where r.store_id = p_store_id and r.user_id = auth.uid();

  if v_existing.id is null then
    insert into public.store_group_join_requests (store_id, user_id, drop_id, message)
    values (p_store_id, auth.uid(), p_drop_id, nullif(trim(p_message), ''));
    return 'pending';
  end if;
  if v_existing.status in ('approved', 'pending') then
    return v_existing.status;
  end if;
  -- Rejected or revoked: may ask again after 24 hours.
  if v_existing.decided_at is not null and v_existing.decided_at > now() - interval '24 hours' then
    raise exception 'try_again_later' using errcode = '22023';
  end if;
  update public.store_group_join_requests
    set status = 'pending', drop_id = p_drop_id, message = nullif(trim(p_message), ''),
        decided_by = null, decided_at = null, updated_at = now()
    where id = v_existing.id;
  return 'pending';
end;
$$;

-- Store managers: approve / reject a pending request, or revoke an approved one.
create or replace function public.decide_store_group_join(p_request_id uuid, p_decision text)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_req public.store_group_join_requests;
begin
  select * into v_req from public.store_group_join_requests where id = p_request_id for update;
  if v_req.id is null or public.mp_is_guest() or not public.can_manage_merchant_store(v_req.store_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if not ((v_req.status = 'pending' and p_decision in ('approved', 'rejected'))
          or (v_req.status = 'approved' and p_decision = 'revoked')) then
    raise exception 'bad_transition' using errcode = '22023';
  end if;
  update public.store_group_join_requests
    set status = p_decision, decided_by = auth.uid(), decided_at = now(), updated_at = now()
    where id = p_request_id;
end;
$$;

-- =============================================================================================
-- 4. Drops (pre-order windows) and their menu
-- =============================================================================================

create table if not exists public.store_drops (
  id               uuid primary key default gen_random_uuid(),
  store_id         uuid not null references public.merchant_stores(id) on delete cascade,
  title            text not null check (char_length(title) between 1 and 120),
  title_zh         text check (title_zh is null or char_length(title_zh) <= 120),
  description      text check (description is null or char_length(description) <= 2000),
  description_zh   text check (description_zh is null or char_length(description_zh) <= 2000),
  cover_images     text[] not null default '{}' check (cardinality(cover_images) <= 5),
  opens_at         timestamptz not null,
  closes_at        timestamptz not null,
  fulfil_starts_at timestamptz,
  fulfil_ends_at   timestamptz,
  fulfil_note      text check (fulfil_note is null or char_length(fulfil_note) <= 300),
  area_city_id     uuid references public.cities(id) on delete set null,
  area_note        text check (area_note is null or char_length(area_note) <= 120),
  order_modes      text[] not null default array['in_app']::text[],
  form_url         text check (form_url is null or (form_url ~ '^https://[^[:space:]]+$' and char_length(form_url) <= 500)),
  status           text not null default 'draft' check (status in ('draft', 'published', 'cancelled', 'removed')),
  created_by       uuid default auth.uid(),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  check (closes_at > opens_at),
  check (fulfil_ends_at is null or fulfil_starts_at is null or fulfil_ends_at >= fulfil_starts_at),
  check (cardinality(order_modes) >= 1 and order_modes <@ array['in_app', 'message', 'form', 'group']::text[]),
  check (not ('form' = any(order_modes)) or form_url is not null)
);
create index if not exists store_drops_store_idx on public.store_drops (store_id, closes_at desc);
create index if not exists store_drops_open_idx on public.store_drops (closes_at) where status = 'published';

alter table public.store_group_join_requests
  drop constraint if exists store_group_join_requests_drop_id_fkey,
  add constraint store_group_join_requests_drop_id_fkey
    foreign key (drop_id) references public.store_drops(id) on delete set null;

alter table public.store_drops enable row level security;

drop policy if exists "Published drops are public" on public.store_drops;
create policy "Published drops are public" on public.store_drops
  for select to anon, authenticated
  using ((status = 'published' and exists (select 1 from public.merchant_stores s
                                           where s.id = store_id and s.is_active))
         or public.can_manage_merchant_store(store_id));

drop policy if exists "Store managers write drops" on public.store_drops;
create policy "Store managers write drops" on public.store_drops
  for all to authenticated
  using (public.can_manage_merchant_store(store_id) and not public.mp_is_guest())
  with check (public.can_manage_merchant_store(store_id) and not public.mp_is_guest());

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
  -- Hidden spam stop: 50 published drops that have not closed yet, per store.
  if new.status = 'published' and new.closes_at > now()
     and (select count(*) from public.store_drops d
          where d.store_id = new.store_id and d.status = 'published' and d.closes_at > now()
            and d.id <> new.id) >= 50 then
    raise exception 'too_many_open_drops' using errcode = '22023';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_store_drop on public.store_drops;
create trigger trg_guard_store_drop
  before insert or update on public.store_drops
  for each row execute function public.guard_store_drop();

create table if not exists public.store_drop_items (
  drop_id    uuid not null references public.store_drops(id) on delete cascade,
  product_id uuid not null references public.store_products(id) on delete cascade,
  quota      integer check (quota is null or quota between 1 and 100000),
  sort       integer not null default 0,
  primary key (drop_id, product_id)
);
alter table public.store_drop_items enable row level security;

drop policy if exists "Drop items follow their drop" on public.store_drop_items;
create policy "Drop items follow their drop" on public.store_drop_items
  for select to anon, authenticated
  using (exists (select 1 from public.store_drops d where d.id = drop_id));  -- drop RLS applies

drop policy if exists "Store managers write drop items" on public.store_drop_items;
create policy "Store managers write drop items" on public.store_drop_items
  for all to authenticated
  using (exists (select 1 from public.store_drops d
                 where d.id = drop_id and public.can_manage_merchant_store(d.store_id)))
  with check (exists (select 1 from public.store_drops d
                      join public.store_products p on p.id = product_id
                      where d.id = drop_id and p.store_id = d.store_id
                        and public.can_manage_merchant_store(d.store_id)));

-- =============================================================================================
-- 5. Promo posts (the Reels side)
-- =============================================================================================

create table if not exists public.store_promo_posts (
  id                 uuid primary key default gen_random_uuid(),
  store_id           uuid not null references public.merchant_stores(id) on delete cascade,
  drop_id            uuid references public.store_drops(id) on delete cascade,
  product_id         uuid references public.store_products(id) on delete cascade,
  caption            text check (caption is null or char_length(caption) <= 1000),
  caption_zh         text check (caption_zh is null or char_length(caption_zh) <= 1000),
  images             text[] not null default '{}' check (cardinality(images) <= 5),
  external_video_url text check (external_video_url is null or (
                       char_length(external_video_url) <= 500 and
                       external_video_url ~* '^https://(www\.)?(instagram\.com/(reel|reels|p)/|tiktok\.com/@[^/]+/video/|vt\.tiktok\.com/|vm\.tiktok\.com/)')),
  status             text not null default 'published' check (status in ('published', 'hidden', 'removed')),
  created_by         uuid default auth.uid(),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  check (drop_id is not null or product_id is not null),
  check (cardinality(images) >= 1 or external_video_url is not null)
);
create index if not exists store_promo_posts_feed_idx on public.store_promo_posts (created_at desc) where status = 'published';
create index if not exists store_promo_posts_store_idx on public.store_promo_posts (store_id, created_at desc);
alter table public.store_promo_posts enable row level security;

drop policy if exists "Published promo posts are public" on public.store_promo_posts;
create policy "Published promo posts are public" on public.store_promo_posts
  for select to anon, authenticated
  using ((status = 'published' and exists (select 1 from public.merchant_stores s
                                           where s.id = store_id and s.is_active))
         or public.can_manage_merchant_store(store_id));

drop policy if exists "Store managers write promo posts" on public.store_promo_posts;
create policy "Store managers write promo posts" on public.store_promo_posts
  for all to authenticated
  using (public.can_manage_merchant_store(store_id) and not public.mp_is_guest())
  with check (public.can_manage_merchant_store(store_id) and not public.mp_is_guest());

create or replace function public.guard_store_promo_post()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  new.updated_at := now();
  if new.drop_id is not null and not exists (
       select 1 from public.store_drops d where d.id = new.drop_id and d.store_id = new.store_id) then
    raise exception 'drop_not_in_store' using errcode = '22023';
  end if;
  if new.product_id is not null and not exists (
       select 1 from public.store_products p where p.id = new.product_id and p.store_id = new.store_id) then
    raise exception 'product_not_in_store' using errcode = '22023';
  end if;
  if auth.uid() is null or public.is_admin() then
    return new;
  end if;
  if new.status = 'removed' or (tg_op = 'UPDATE' and (old.status = 'removed' or new.store_id is distinct from old.store_id)) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  -- Hidden spam stop: 30 posts per store per day.
  if tg_op = 'INSERT' and (select count(*) from public.store_promo_posts p
                           where p.store_id = new.store_id and p.created_at > now() - interval '1 day') >= 30 then
    raise exception 'too_many_posts' using errcode = '22023';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_store_promo_post on public.store_promo_posts;
create trigger trg_guard_store_promo_post
  before insert or update on public.store_promo_posts
  for each row execute function public.guard_store_promo_post();

-- Reels feed: open drops first, then upcoming drops, then product posts; newest first inside.
-- Posts of closed / cancelled drops drop out. Runs as the caller, so RLS applies.
create or replace function public.get_marketplace_reels(p_limit integer default 20, p_offset integer default 0)
returns table (
  post_id uuid, store_id uuid, store_name text, store_name_zh text, store_logo text, seller_type text,
  caption text, caption_zh text, images text[], external_video_url text, created_at timestamptz,
  drop_id uuid, drop_title text, drop_title_zh text, opens_at timestamptz, closes_at timestamptz,
  order_modes text[], area_note text, product_id uuid, product_name text, price_from numeric, phase text)
language sql stable
set search_path = public
as $$
  with feed as (
    select p.*, s.name as s_name, s.name_zh as s_name_zh, s.logo_url, s.seller_type as s_type,
           d.title, d.title_zh, d.opens_at, d.closes_at, d.order_modes, d.area_note,
           pr.name as pr_name,
           case when d.id is null then 'product'
                when now() < d.opens_at then 'upcoming'
                else 'open' end as phase
    from public.store_promo_posts p
    join public.merchant_stores s on s.id = p.store_id and s.is_active
    left join public.store_drops d on d.id = p.drop_id
    left join public.store_products pr on pr.id = p.product_id
    where p.status = 'published'
      and (p.drop_id is null or (d.status = 'published' and d.closes_at > now()))
      and (p.product_id is null or p.drop_id is not null or pr.is_active)
  )
  select f.id, f.store_id, f.s_name, f.s_name_zh, f.logo_url, f.s_type,
         f.caption, f.caption_zh, f.images, f.external_video_url, f.created_at,
         f.drop_id, f.title, f.title_zh, f.opens_at, f.closes_at, f.order_modes, f.area_note,
         f.product_id, f.pr_name,
         case when f.drop_id is not null then (
                select min(sp.price) from public.store_drop_items i
                join public.store_products sp on sp.id = i.product_id and sp.is_active
                where i.drop_id = f.drop_id)
              else (select sp.price from public.store_products sp where sp.id = f.product_id) end,
         f.phase
  from feed f
  order by case f.phase when 'open' then 0 when 'upcoming' then 1 else 2 end, f.created_at desc
  limit least(greatest(coalesce(p_limit, 20), 1), 50) offset greatest(coalesce(p_offset, 0), 0);
$$;

-- =============================================================================================
-- 6. Orders: new columns and statuses; created and moved only through RPCs
-- =============================================================================================

alter table public.store_orders
  add column if not exists payment_method text,
  add column if not exists drop_id uuid references public.store_drops(id) on delete set null,
  add column if not exists payment_reference text,
  add column if not exists payment_proof_path text,
  add column if not exists payment_sent_at timestamptz,
  add column if not exists accepted_at timestamptz,
  add column if not exists paid_at timestamptz,
  add column if not exists decided_by uuid,
  add column if not exists seller_note text,
  add column if not exists cancel_reason text,
  add column if not exists pickup_slot text,
  add column if not exists stats_counted boolean not null default false;

-- Orders already counted by the old 'paid' trigger keep counting once.
update public.store_orders set stats_counted = true where status in ('paid', 'shipped', 'completed') and not stats_counted;

alter table public.store_orders
  drop constraint if exists store_orders_status_check,
  add constraint store_orders_status_check check (status in (
    'pending',          -- ECPay: waiting for the payment callback (old flow)
    'awaiting_seller',  -- direct pay: seller has not accepted yet
    'accepted',         -- seller accepted; bank details now visible to the buyer
    'rejected',         -- seller declined
    'payment_sent',     -- buyer says the transfer is done
    'paid',             -- payment confirmed (seller, or ECPay callback)
    'ready',            -- ready for pickup
    'shipped',
    'completed',
    'cancelled')),
  drop constraint if exists store_orders_payment_method_check,
  add constraint store_orders_payment_method_check check (
    payment_method is null or payment_method in ('cash', 'bank_transfer', 'ecpay_cvs', 'ecpay_online')),
  drop constraint if exists store_orders_text_lengths_check,
  add constraint store_orders_text_lengths_check check (
    (payment_reference is null or char_length(payment_reference) <= 30)
    and (seller_note is null or char_length(seller_note) <= 500)
    and (cancel_reason is null or char_length(cancel_reason) <= 300)
    and (pickup_slot is null or char_length(pickup_slot) <= 120));

create index if not exists store_orders_store_status_idx on public.store_orders (store_id, status, created_at desc);
create index if not exists store_orders_drop_idx on public.store_orders (drop_id) where drop_id is not null;

-- Remaining quota per item (open orders count; rejected and cancelled ones don't).
-- Security definer so it can count every buyer's orders; it returns only totals, and only for a
-- drop the caller may see. Defined here because it reads store_orders.drop_id.
create or replace function public.get_drop_items(p_drop_id uuid)
returns table (product_id uuid, name text, name_zh text, price numeric, images text[],
               quota integer, ordered integer, remaining integer, sort integer)
language sql stable security definer
set search_path = public
as $$
  select i.product_id, p.name, p.name_zh, p.price, p.images, i.quota,
         coalesce(o.qty, 0)::int as ordered,
         case when i.quota is null then null else greatest(0, i.quota - coalesce(o.qty, 0))::int end,
         i.sort
  from public.store_drop_items i
  join public.store_products p on p.id = i.product_id and p.is_active
  left join lateral (
    select sum(oi.quantity) as qty
    from public.store_order_items oi
    join public.store_orders so on so.id = oi.order_id
    where so.drop_id = i.drop_id and oi.product_id = i.product_id
      and so.status not in ('rejected', 'cancelled')
  ) o on true
  where i.drop_id = p_drop_id
    and exists (select 1 from public.store_drops d
                join public.merchant_stores s on s.id = d.store_id
                where d.id = p_drop_id
                  and ((d.status = 'published' and s.is_active) or public.can_manage_merchant_store(d.store_id)))
  order by i.sort, p.name;
$$;

-- Buyers no longer write orders directly (they could set any status or price).
drop policy if exists "Users create own orders" on public.store_orders;
drop policy if exists "Merchants update their own orders" on public.store_orders;
drop policy if exists "Merchants see their own orders" on public.store_orders;
drop policy if exists "Store managers see their orders" on public.store_orders;
create policy "Store managers see their orders" on public.store_orders
  for select to authenticated
  using (store_id is not null and public.can_manage_merchant_store(store_id));

drop policy if exists "Users create own order items" on public.store_order_items;
drop policy if exists "Store managers see their order items" on public.store_order_items;
create policy "Store managers see their order items" on public.store_order_items
  for select to authenticated
  using (exists (select 1 from public.store_orders o
                 where o.id = order_id and o.store_id is not null
                   and public.can_manage_merchant_store(o.store_id)));

-- Sales stats count once: at 'paid' (or later) for transfer / ECPay, at 'completed' for cash.
create or replace function public.update_product_stats_on_payment()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  if not new.stats_counted
     and (new.status = 'completed'
          or (new.status in ('paid', 'ready', 'shipped') and new.payment_method is distinct from 'cash')) then
    update public.store_products sp
      set sale_count = coalesce(sp.sale_count, 0) + item.quantity,
          stock_quantity = greatest(0, coalesce(sp.stock_quantity, 0) - item.quantity)
      from (select product_id, sum(quantity) as quantity
            from public.store_order_items where order_id = new.id group by product_id) as item
      where sp.id = item.product_id;
    new.stats_counted := true;
  end if;
  return new;
end;
$$;

-- BEFORE so the flag is saved with the row. On INSERT the items don't exist yet; orders are
-- always inserted as awaiting_seller / pending, so nothing is counted there.
drop trigger if exists tr_handle_payment_success on public.store_orders;
create trigger tr_handle_payment_success
  before update on public.store_orders
  for each row execute function public.update_product_stats_on_payment();

-- ---------------------------------------------------------------------------------------------
-- 6a. Buyer places an order (prices, fees, window and quotas worked out here)
--     p_items: [{"product_id": "...", "quantity": 2}, ...]
-- ---------------------------------------------------------------------------------------------
create or replace function public.place_marketplace_order(
  p_store_id uuid,
  p_items jsonb,
  p_payment_method text,
  p_delivery_method text,
  p_buyer_name text,
  p_buyer_phone text,
  p_buyer_email text default null,
  p_shipping_address text default null,
  p_note text default null,
  p_drop_id uuid default null,
  p_pickup_slot text default null)
returns uuid
language plpgsql security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_store public.merchant_stores;
  v_drop public.store_drops;
  v_fee integer := 0;
  v_subtotal numeric := 0;
  v_order_id uuid;
  v_line record;
  v_lines jsonb;
  v_remaining integer;
begin
  if v_uid is null or public.mp_is_guest() then
    raise exception 'sign_in_required' using errcode = '42501';
  end if;

  select * into v_store from public.merchant_stores where id = p_store_id;
  if v_store.id is null or not v_store.is_active then
    raise exception 'store_unavailable' using errcode = '22023';
  end if;
  if v_store.user_id = v_uid then
    raise exception 'own_store' using errcode = '22023';
  end if;

  -- Payment: only direct-pay methods the store accepts. ECPay goes through its own flow later.
  if coalesce(p_payment_method, '') not in ('cash', 'bank_transfer')
     or not (p_payment_method = any(v_store.payment_methods)) then
    raise exception 'payment_method_unavailable' using errcode = '22023';
  end if;

  -- Delivery: direct-pay methods the store offers.
  if p_delivery_method not in ('pickup', 'seller_delivery', 'seller_ships', 'cod_meetup')
     or not coalesce(v_store.delivery_options ? p_delivery_method, false) then
    raise exception 'delivery_method_unavailable' using errcode = '22023';
  end if;
  v_fee := case p_delivery_method
             when 'seller_delivery' then v_store.local_delivery_fee
             when 'seller_ships' then v_store.shipping_fee
             else 0 end;

  -- Buyer details.
  if char_length(trim(coalesce(p_buyer_name, ''))) not between 1 and 100
     or char_length(trim(coalesce(p_buyer_phone, ''))) not between 6 and 30
     or char_length(coalesce(p_buyer_email, '')) > 200
     or char_length(coalesce(p_note, '')) > 500
     or char_length(coalesce(p_pickup_slot, '')) > 120
     or char_length(coalesce(p_shipping_address, '')) > 300 then
    raise exception 'invalid_buyer_details' using errcode = '22023';
  end if;
  if p_delivery_method in ('seller_delivery', 'seller_ships') and char_length(trim(coalesce(p_shipping_address, ''))) < 5 then
    raise exception 'address_required' using errcode = '22023';
  end if;

  -- Spam stop: 20 orders per buyer still waiting for a seller.
  if (select count(*) from public.store_orders o
      where o.user_id = v_uid and o.status = 'awaiting_seller') >= 20 then
    raise exception 'too_many_open_orders' using errcode = '22023';
  end if;

  -- Drop window (locks the drop so quotas can't be oversold by two buyers at once).
  if p_drop_id is not null then
    select * into v_drop from public.store_drops where id = p_drop_id for update;
    if v_drop.id is null or v_drop.store_id <> p_store_id or v_drop.status <> 'published'
       or not ('in_app' = any(v_drop.order_modes)) then
      raise exception 'drop_unavailable' using errcode = '22023';
    end if;
    if now() < v_drop.opens_at then
      raise exception 'drop_not_open' using errcode = '22023';
    end if;
    if now() >= v_drop.closes_at then
      raise exception 'drop_closed' using errcode = '22023';
    end if;
  end if;

  -- Items: merge duplicates, 1..50 lines, 1..99 each.
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 50 then
    raise exception 'invalid_items' using errcode = '22023';
  end if;

  -- Merge duplicate product ids, then read the live price and stock for each.
  v_lines := (
    select jsonb_agg(jsonb_build_object('product_id', l.product_id, 'quantity', l.quantity))
    from (select (e ->> 'product_id')::uuid as product_id, sum((e ->> 'quantity')::int) as quantity
          from jsonb_array_elements(p_items) e
          group by 1) l);

  for v_line in
    select (x ->> 'product_id')::uuid as product_id, (x ->> 'quantity')::int as quantity,
           p.price, p.stock_quantity
    from jsonb_array_elements(v_lines) x
    left join public.store_products p
      on p.id = (x ->> 'product_id')::uuid and p.store_id = p_store_id and p.is_active
  loop
    if v_line.product_id is null or v_line.quantity is null or v_line.quantity not between 1 and 99 then
      raise exception 'invalid_items' using errcode = '22023';
    end if;
    if v_line.price is null then
      raise exception 'product_unavailable' using errcode = '22023';
    end if;
    if p_drop_id is not null then
      select case when i.quota is null then null
                  else i.quota - coalesce((
                    select sum(oi.quantity) from public.store_order_items oi
                    join public.store_orders so on so.id = oi.order_id
                    where so.drop_id = p_drop_id and oi.product_id = i.product_id
                      and so.status not in ('rejected', 'cancelled')), 0)::int end
        into v_remaining
      from public.store_drop_items i
      where i.drop_id = p_drop_id and i.product_id = v_line.product_id;
      if not found then
        raise exception 'product_not_in_drop' using errcode = '22023';
      end if;
      if v_remaining is not null and v_remaining < v_line.quantity then
        raise exception 'sold_out' using errcode = '22023';
      end if;
    else
      if v_line.stock_quantity < v_line.quantity then
        raise exception 'out_of_stock' using errcode = '22023';
      end if;
    end if;
    v_subtotal := v_subtotal + v_line.price * v_line.quantity;
  end loop;

  insert into public.store_orders (
    user_id, store_id, status, total_amount, shipping_fee, currency, is_cod, payment_method,
    delivery_method, drop_id, buyer_name, buyer_phone, buyer_email, shipping_address, note, pickup_slot)
  values (
    v_uid, p_store_id, 'awaiting_seller', v_subtotal + v_fee, v_fee, 'TWD', p_payment_method = 'cash', p_payment_method,
    p_delivery_method, p_drop_id, trim(p_buyer_name), trim(p_buyer_phone), nullif(trim(p_buyer_email), ''),
    nullif(trim(p_shipping_address), ''), nullif(trim(p_note), ''), nullif(trim(p_pickup_slot), ''))
  returning id into v_order_id;

  insert into public.store_order_items (order_id, product_id, quantity, unit_price)
  select v_order_id, p.id, (x ->> 'quantity')::int, p.price
  from jsonb_array_elements(v_lines) x
  join public.store_products p on p.id = (x ->> 'product_id')::uuid;

  return v_order_id;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- 6b. Seller accepts or declines a new order
-- ---------------------------------------------------------------------------------------------
create or replace function public.merchant_decide_order(p_order_id uuid, p_accept boolean, p_note text default null)
returns text
language plpgsql security definer
set search_path = public
as $$
declare
  v_order public.store_orders;
begin
  select * into v_order from public.store_orders where id = p_order_id for update;
  if v_order.id is null or v_order.store_id is null or public.mp_is_guest()
     or not public.can_manage_merchant_store(v_order.store_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if v_order.status <> 'awaiting_seller' then
    raise exception 'bad_transition' using errcode = '22023';
  end if;
  update public.store_orders set
    status = case when p_accept then 'accepted' else 'rejected' end,
    accepted_at = case when p_accept then now() end,
    decided_by = auth.uid(),
    seller_note = coalesce(nullif(trim(p_note), ''), seller_note),
    updated_at = now()
  where id = p_order_id;
  return case when p_accept then 'accepted' else 'rejected' end;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- 6c. Bank details for one accepted order (buyer of that order, or the store's managers)
-- ---------------------------------------------------------------------------------------------
create or replace function public.get_order_payment_details(p_order_id uuid)
returns table (bank_code text, bank_name text, branch_name text, account_name text, account_number text,
               amount numeric, currency text)
language plpgsql stable security definer
set search_path = public
as $$
declare
  v_order public.store_orders;
begin
  select * into v_order from public.store_orders where id = p_order_id;
  if v_order.id is null or v_order.payment_method is distinct from 'bank_transfer' then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if not (public.can_manage_merchant_store(v_order.store_id)
          or (v_order.user_id = auth.uid() and v_order.status in ('accepted', 'payment_sent'))) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return query
    select d.bank_code, d.bank_name, d.branch_name, d.account_name, d.account_number,
           v_order.total_amount, v_order.currency
    from public.merchant_payout_details d where d.store_id = v_order.store_id;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- 6d. Buyer: "I've paid" (bank transfer) and cancel
-- ---------------------------------------------------------------------------------------------
create or replace function public.buyer_mark_payment_sent(p_order_id uuid, p_reference text, p_proof_path text default null)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_order public.store_orders;
begin
  select * into v_order from public.store_orders where id = p_order_id for update;
  if v_order.id is null or v_order.user_id is distinct from auth.uid() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if v_order.status <> 'accepted' or v_order.payment_method is distinct from 'bank_transfer' then
    raise exception 'bad_transition' using errcode = '22023';
  end if;
  if char_length(trim(coalesce(p_reference, ''))) not between 3 and 30 then
    raise exception 'reference_required' using errcode = '22023';
  end if;
  if p_proof_path is not null and p_proof_path not like (p_order_id::text || '/%') then
    raise exception 'invalid_proof_path' using errcode = '22023';
  end if;
  update public.store_orders set
    status = 'payment_sent', payment_reference = trim(p_reference),
    payment_proof_path = p_proof_path, payment_sent_at = now(), updated_at = now()
  where id = p_order_id;
end;
$$;

create or replace function public.buyer_cancel_order(p_order_id uuid, p_reason text default null)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_order public.store_orders;
begin
  select * into v_order from public.store_orders where id = p_order_id for update;
  if v_order.id is null or v_order.user_id is distinct from auth.uid() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  -- After the buyer says they've paid, only the seller can cancel (and refund outside the app).
  if v_order.status not in ('awaiting_seller', 'accepted') then
    raise exception 'bad_transition' using errcode = '22023';
  end if;
  update public.store_orders set
    status = 'cancelled', cancel_reason = nullif(trim(p_reason), ''), updated_at = now()
  where id = p_order_id;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- 6e. Seller moves an accepted order along
-- ---------------------------------------------------------------------------------------------
create or replace function public.merchant_update_order(
  p_order_id uuid, p_status text, p_tracking_number text default null,
  p_courier_name text default null, p_note text default null)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_order public.store_orders;
  v_ok boolean;
begin
  select * into v_order from public.store_orders where id = p_order_id for update;
  if v_order.id is null or v_order.store_id is null or public.mp_is_guest()
     or not public.can_manage_merchant_store(v_order.store_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  -- Direct-pay orders only; ECPay orders keep their own flow.
  if v_order.payment_method is null or v_order.payment_method not in ('cash', 'bank_transfer') then
    raise exception 'not_direct_pay' using errcode = '22023';
  end if;

  v_ok := case v_order.status
    when 'accepted'     then p_status in ('paid', 'cancelled')
                              or (v_order.payment_method = 'cash' and p_status in ('ready', 'shipped'))
    when 'payment_sent' then p_status in ('paid', 'accepted', 'cancelled')  -- 'accepted' = payment not found
    when 'paid'         then p_status in ('ready', 'shipped', 'completed', 'cancelled')
    when 'ready'        then p_status in ('shipped', 'completed', 'cancelled')
    when 'shipped'      then p_status in ('completed')
    else false end;
  if not v_ok then
    raise exception 'bad_transition' using errcode = '22023';
  end if;
  if p_status = 'shipped' and v_order.delivery_method = 'seller_ships'
     and char_length(trim(coalesce(p_tracking_number, v_order.tracking_number, ''))) < 4 then
    raise exception 'tracking_required' using errcode = '22023';
  end if;

  update public.store_orders set
    status = p_status,
    paid_at = case when p_status = 'paid' then now() else paid_at end,
    payment_reference = case when v_order.status = 'payment_sent' and p_status = 'accepted' then null else payment_reference end,
    payment_sent_at = case when v_order.status = 'payment_sent' and p_status = 'accepted' then null else payment_sent_at end,
    shipped_at = case when p_status = 'shipped' then now() else shipped_at end,
    delivered_at = case when p_status = 'completed' then now() else delivered_at end,
    tracking_number = coalesce(nullif(trim(p_tracking_number), ''), tracking_number),
    courier_name = coalesce(nullif(trim(p_courier_name), ''), courier_name),
    seller_note = coalesce(nullif(trim(p_note), ''), seller_note),
    decided_by = auth.uid(),
    updated_at = now()
  where id = p_order_id;
end;
$$;

-- =============================================================================================
-- 7. Payment proof screenshots (private bucket, folder = order id)
-- =============================================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('order-payment-proofs', 'order-payment-proofs', false, 5242880,
        array['image/jpeg', 'image/png', 'image/webp', 'image/heic'])
on conflict (id) do nothing;

drop policy if exists "Buyers upload payment proof" on storage.objects;
create policy "Buyers upload payment proof" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'order-payment-proofs'
    and not public.mp_is_guest()
    and exists (select 1 from public.store_orders o
                where o.id::text = (storage.foldername(name))[1]
                  and o.user_id = auth.uid() and o.status = 'accepted'
                  and o.payment_method = 'bank_transfer'));

drop policy if exists "Buyer and store managers read payment proof" on storage.objects;
create policy "Buyer and store managers read payment proof" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'order-payment-proofs'
    and exists (select 1 from public.store_orders o
                where o.id::text = (storage.foldername(name))[1]
                  and (o.user_id = auth.uid() or public.can_manage_merchant_store(o.store_id))));

-- =============================================================================================
-- 8. Reports (stores, drops, posts, orders)
-- =============================================================================================

create table if not exists public.marketplace_reports (
  id          uuid primary key default gen_random_uuid(),
  reporter_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  target_type text not null check (target_type in ('store', 'drop', 'post', 'order', 'group_link', 'form_link')),
  target_id   uuid not null,
  reason      text not null check (reason in ('scam', 'not_halal', 'wrong_item', 'no_show', 'spam', 'inappropriate', 'other')),
  details     text check (details is null or char_length(details) <= 1000),
  status      text not null default 'open' check (status in ('open', 'reviewed', 'dismissed')),
  created_at  timestamptz not null default now(),
  unique (reporter_id, target_type, target_id)
);
alter table public.marketplace_reports enable row level security;

drop policy if exists "Users file reports" on public.marketplace_reports;
create policy "Users file reports" on public.marketplace_reports
  for insert to authenticated
  with check (reporter_id = auth.uid() and status = 'open' and not public.mp_is_guest());

drop policy if exists "Users read own reports" on public.marketplace_reports;
create policy "Users read own reports" on public.marketplace_reports
  for select to authenticated
  using (reporter_id = auth.uid() or public.is_admin());

drop policy if exists "Admins manage reports" on public.marketplace_reports;
create policy "Admins manage reports" on public.marketplace_reports
  for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- =============================================================================================
-- 9. Function grants
-- =============================================================================================

revoke all on function public.get_store_payout(uuid) from public, anon;
revoke all on function public.set_store_payout(uuid, text, text, text, text, text) from public, anon;
revoke all on function public.set_store_group_link(uuid, text, text, text) from public, anon;
revoke all on function public.request_store_group_join(uuid, uuid, text) from public, anon;
revoke all on function public.decide_store_group_join(uuid, text) from public, anon;
revoke all on function public.place_marketplace_order(uuid, jsonb, text, text, text, text, text, text, text, uuid, text) from public, anon;
revoke all on function public.merchant_decide_order(uuid, boolean, text) from public, anon;
revoke all on function public.get_order_payment_details(uuid) from public, anon;
revoke all on function public.buyer_mark_payment_sent(uuid, text, text) from public, anon;
revoke all on function public.buyer_cancel_order(uuid, text) from public, anon;
revoke all on function public.merchant_update_order(uuid, text, text, text, text) from public, anon;

grant execute on function public.get_store_payout(uuid) to authenticated;
grant execute on function public.set_store_payout(uuid, text, text, text, text, text) to authenticated;
grant execute on function public.set_store_group_link(uuid, text, text, text) to authenticated;
grant execute on function public.request_store_group_join(uuid, uuid, text) to authenticated;
grant execute on function public.decide_store_group_join(uuid, text) to authenticated;
grant execute on function public.place_marketplace_order(uuid, jsonb, text, text, text, text, text, text, text, uuid, text) to authenticated;
grant execute on function public.merchant_decide_order(uuid, boolean, text) to authenticated;
grant execute on function public.get_order_payment_details(uuid) to authenticated;
grant execute on function public.buyer_mark_payment_sent(uuid, text, text) to authenticated;
grant execute on function public.buyer_cancel_order(uuid, text) to authenticated;
grant execute on function public.merchant_update_order(uuid, text, text, text, text) to authenticated;

grant execute on function public.get_store_group_info(uuid) to anon, authenticated;
grant execute on function public.get_drop_items(uuid) to anon, authenticated;
grant execute on function public.get_marketplace_reels(integer, integer) to anon, authenticated;

-- Trigger-only functions are not callable directly.
revoke all on function public.guard_merchant_application() from public, anon, authenticated;
revoke all on function public.guard_merchant_store_write() from public, anon, authenticated;
revoke all on function public.guard_store_drop() from public, anon, authenticated;
revoke all on function public.guard_store_promo_post() from public, anon, authenticated;
revoke all on function public.update_product_stats_on_payment() from public, anon, authenticated;
revoke all on function public.handle_merchant_approval() from public, anon, authenticated;
