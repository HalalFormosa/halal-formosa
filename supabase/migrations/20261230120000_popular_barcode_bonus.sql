-- Popular missing barcodes (2.2.2).
-- A barcode that is not in the database and that at least 3 other people scanned in the last 30 days gets its
-- own prompt in the app. Submitting it pays a fixed +30 XP once an admin approves it.
--
-- The bonus is deliberately NOT a point_rules action: award-points-v2 pays any active rule whenever it is asked.
-- Only the trigger below writes it. Needs public._unmatched_barcode_scans (2026-12-28) and public.is_admin().

-- One row per barcode, ever: that is the "paid once" rule.
create table if not exists public.popular_barcode_bonuses (
  barcode    text primary key,
  product_id uuid references public.products(id) on delete set null,
  user_id    uuid references auth.users(id) on delete set null,
  points     integer not null default 30,
  status     text not null default 'pending' check (status in ('pending', 'paid', 'reversed', 'capped')),
  created_at timestamptz not null default now(),
  paid_at    timestamptz
);

create index if not exists popular_barcode_bonuses_product_idx on public.popular_barcode_bonuses (product_id);
create index if not exists popular_barcode_bonuses_user_idx on public.popular_barcode_bonuses (user_id, created_at);

alter table public.popular_barcode_bonuses enable row level security;
revoke all on table public.popular_barcode_bonuses from public, anon, authenticated;
grant select on table public.popular_barcode_bonuses to authenticated;

-- The review screens mark these submissions; nobody else needs to read the table.
drop policy if exists "admins read popular barcode bonuses" on public.popular_barcode_bonuses;
create policy "admins read popular barcode bonuses" on public.popular_barcode_bonuses
  for select to authenticated using ((select public.is_admin()));

-- Scanned by 3 or more people other than p_user. Codes starting with 2 are printed by shops, not unique.
create or replace function public._barcode_in_demand(p_barcode text, p_user uuid)
returns boolean
language sql
stable security definer
set search_path to 'public'
as $$
  select p_barcode ~ '^[0-9]{8,14}$'
     and p_barcode !~ '^2'
     and (select count(distinct s.person)
            from public._unmatched_barcode_scans(now() - interval '30 days') s
           where s.barcode = p_barcode
             and s.person is distinct from p_user::text) >= 3;
$$;

revoke all on function public._barcode_in_demand(text, uuid) from public, anon, authenticated;

-- What the app asks after a "not found": show the popular prompt, and how much XP to promise (0 = none).
create or replace function public.popular_missing_barcode(p_barcode text)
returns jsonb
language plpgsql
stable security definer
set search_path to 'public'
as $$
declare
  v_user  uuid := auth.uid();
  v_bonus integer := 30;
begin
  if v_user is null
     or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false)
     -- any submission blocks another one (barcode is unique), waiting and rejected included
     or exists (select 1 from public.products p where p.barcode = p_barcode)
     or exists (select 1 from public.product_barcodes pb where pb.barcode = p_barcode)
     or not public._barcode_in_demand(p_barcode, v_user) then
    return jsonb_build_object('popular', false, 'bonus', 0);
  end if;

  if public.is_admin()
     or exists (select 1 from public.popular_barcode_bonuses b where b.barcode = p_barcode and b.status <> 'pending')
     or (select count(*) from public.popular_barcode_bonuses b
          where b.user_id = v_user and b.status <> 'capped'
            and b.created_at >= date_trunc('day', now() at time zone 'Asia/Taipei') at time zone 'Asia/Taipei') >= 5 then
    v_bonus := 0;
  end if;

  return jsonb_build_object('popular', true, 'bonus', v_bonus);
end;
$$;

revoke all on function public.popular_missing_barcode(text) from public, anon;
grant execute on function public.popular_missing_barcode(text) to authenticated;

-- At submission: remember that this barcode was popular. Demand is checked now, not at approval.
create or replace function public.note_popular_barcode_submission()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if new.added_by is null
     or exists (select 1 from public.user_roles r where r.user_id = new.added_by and r.role = 'admin')
     or exists (select 1 from public.product_barcodes pb where pb.barcode = new.barcode)
     or not public._barcode_in_demand(new.barcode, new.added_by) then
    return new;
  end if;

  insert into public.popular_barcode_bonuses as b (barcode, product_id, user_id)
  values (new.barcode, new.id, new.added_by)
  on conflict (barcode) do update
     set product_id = excluded.product_id, user_id = excluded.user_id, created_at = now()
   where b.status = 'pending';  -- an unpaid row left by a deleted submission
  return new;
exception when others then
  -- a bonus must never stop a product submission
  raise warning 'note_popular_barcode_submission: %', sqlerrm;
  return new;
end;
$$;

revoke all on function public.note_popular_barcode_submission() from public, anon, authenticated;

drop trigger if exists trg_note_popular_barcode on public.products;
create trigger trg_note_popular_barcode
  after insert on public.products
  for each row execute function public.note_popular_barcode_submission();

-- On approval pay the bonus; on rejection take it back.
create or replace function public.settle_popular_barcode_bonus()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  b        public.popular_barcode_bonuses%rowtype;
  v_points integer;
begin
  select * into b from public.popular_barcode_bonuses
   where barcode = new.barcode and product_id = new.id and user_id is not null
   for update;
  if not found then return new; end if;

  if new.approved and not coalesce(old.approved, false) and b.status in ('pending', 'reversed') then
    -- At most 5 paid per person for one day of submissions (Taipei).
    if (select count(*) from public.popular_barcode_bonuses x
         where x.user_id = b.user_id and x.status = 'paid'
           and (x.created_at at time zone 'Asia/Taipei')::date = (b.created_at at time zone 'Asia/Taipei')::date) >= 5 then
      update public.popular_barcode_bonuses set status = 'capped' where barcode = b.barcode;
      return new;
    end if;
    v_points := b.points;
    update public.popular_barcode_bonuses set status = 'paid', paid_at = now() where barcode = b.barcode;
  elsif new.is_rejected and not coalesce(old.is_rejected, false) and b.status = 'paid' then
    v_points := -b.points;
    update public.popular_barcode_bonuses set status = 'reversed' where barcode = b.barcode;
  else
    return new;
  end if;

  insert into public.point_logs (user_id, action, points) values (b.user_id, 'popular_barcode_bonus', v_points);
  update public.user_profiles
     set points = greatest(coalesce(points, 0) + v_points, 0),
         spendable_points = greatest(coalesce(spendable_points, 0) + v_points, 0)
   where id = b.user_id;

  if v_points > 0 then
    -- the existing "product_approved" type, so app versions already installed show it too
    insert into public.notifications (user_id, type, title, body, action_path, related_table, related_id, image_url)
    values (b.user_id, 'product_approved', 'Popular product bonus: +' || v_points || ' XP',
            'Many people were looking for ' || coalesce(new.name, 'your product') || '. Thank you for adding it.',
            '/item/' || new.barcode, 'products', new.id::text, new.photo_front_url);
  end if;
  return new;
exception when others then
  -- and it must never stop a review
  raise warning 'settle_popular_barcode_bonus: %', sqlerrm;
  return new;
end;
$$;

revoke all on function public.settle_popular_barcode_bonus() from public, anon, authenticated;

drop trigger if exists trg_settle_popular_barcode on public.products;
create trigger trg_settle_popular_barcode
  after update of approved, is_rejected on public.products
  for each row execute function public.settle_popular_barcode_bonus();
