-- Halal proof files of store products become private.
-- Before: proof sat in the public bucket product-images, and its public links in store_products.halal_proof,
-- which everyone can read.
-- After: only the store's owner, its community managers and admins (can_manage_merchant_store) can open proof.
-- Buyers read store_products.has_halal_proof, a yes/no.
--
-- halal_proof stays readable, because released versions select * and refuse to save a food product when the list
-- is empty. It now holds references that open nothing on their own:
--   <store id>/<file>   a file in the private bucket halal-proofs (2.2.1 and later)
--   legacy:<id>         a public link written by a released version, kept in store_product_legacy_proofs
--
-- Apply before 2.2.1 is released: 2.2.1 selects has_halal_proof and uploads to halal-proofs.
-- Undo: supabase/rollbacks/20261225020000_halal_proof_private_rollback.sql

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('halal-proofs', 'halal-proofs', false, 15728640, array['image/*', 'application/pdf'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- First folder = store id. CASE, so that a folder that is no uuid is refused instead of failing the cast.
create policy "Store managers read halal proof" on storage.objects
  for select to authenticated
  using (bucket_id = 'halal-proofs' and case
    when (storage.foldername(name))[1] ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
    then public.can_manage_merchant_store(((storage.foldername(name))[1])::uuid) else false end);

create policy "Store managers upload halal proof" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'halal-proofs' and case
    when (storage.foldername(name))[1] ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
    then public.can_manage_merchant_store(((storage.foldername(name))[1])::uuid) else false end);

create policy "Store managers delete halal proof" on storage.objects
  for delete to authenticated
  using (bucket_id = 'halal-proofs' and case
    when (storage.foldername(name))[1] ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
    then public.can_manage_merchant_store(((storage.foldername(name))[1])::uuid) else false end);

create table public.store_product_legacy_proofs (
  id uuid primary key default gen_random_uuid(),
  -- Deferred: the row is written just before its product is.
  product_id uuid not null references public.store_products(id) on delete cascade deferrable initially deferred,
  url text not null,
  created_at timestamptz not null default now(),
  unique (product_id, url)
);
comment on table public.store_product_legacy_proofs is
  'Public halal proof links written by app versions before 2.2.1. Written by trg_guard_store_product_proof only. The files themselves are still in the public bucket product-images.';

alter table public.store_product_legacy_proofs enable row level security;
revoke all on public.store_product_legacy_proofs from anon, authenticated;
grant select on public.store_product_legacy_proofs to authenticated;
create policy "Store managers read old proof links" on public.store_product_legacy_proofs
  for select to authenticated
  using (exists (select 1 from public.store_products p where p.id = product_id and public.can_manage_merchant_store(p.store_id)));

-- Worked out by the database, so no app can claim it.
alter table public.store_products
  add column has_halal_proof boolean generated always as (coalesce(cardinality(halal_proof), 0) > 0) stored;
comment on column public.store_products.has_halal_proof is
  'The seller attached halal proof. Nobody reviews it, so never present it as verified.';
comment on column public.store_products.halal_proof is
  'References to proof files, not links: a path in the private bucket halal-proofs, or legacy:<id> (store_product_legacy_proofs).';

create function public.guard_store_product_proof()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old  text[] := '{}';
  v_list text[] := '{}';
  v_item text;
  v_id   uuid;
begin
  if tg_op = 'UPDATE' then v_old := coalesce(old.halal_proof, '{}'); end if;

  foreach v_item in array coalesce(new.halal_proof, '{}') loop
    v_item := btrim(v_item);
    if v_item is null or v_item = '' then continue; end if;

    if v_item ~* '^https?://' then
      -- A released version, which uploads to the public bucket. Take the link off the public row.
      insert into public.store_product_legacy_proofs (product_id, url) values (new.id, v_item)
      on conflict (product_id, url) do update set url = excluded.url
      returning id into v_id;
      v_item := 'legacy:' || v_id;
    elsif v_item = any (v_old) then
      null;
    elsif new.store_id is not null and starts_with(v_item, new.store_id || '/')
      and exists (select 1 from storage.objects o where o.bucket_id = 'halal-proofs' and o.name = v_item) then
      null;
    else
      raise exception 'Halal proof file not found. Please upload it again.' using errcode = '22023';
    end if;

    if v_item <> all (v_list) then v_list := v_list || v_item; end if;
  end loop;

  new.halal_proof := v_list;
  return new;
end;
$$;
revoke all on function public.guard_store_product_proof() from public, anon, authenticated;

create trigger trg_guard_store_product_proof
  before insert or update of halal_proof on public.store_products
  for each row execute function public.guard_store_product_proof();

-- Products saved before this migration (none on 2026-12-25): take their links off the public row too.
update public.store_products set halal_proof = halal_proof
where exists (select 1 from unnest(halal_proof) p where p ~* '^\s*https?://');
