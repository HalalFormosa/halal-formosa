-- Undo 20261225020000_halal_proof_private.sql.
-- WARNING: this puts the public proof links of released versions back on store_products, where everyone can read them.
-- Left in place on purpose:
--   * has_halal_proof, because 2.2.1 selects it. Once no 2.2.1 app is in use:
--       alter table public.store_products drop column has_halal_proof;
--   * the private bucket halal-proofs and its three policies, because files uploaded by 2.2.1 exist only there.
--     Before 2.2.1 is out (bucket empty) they can go: delete the bucket in the dashboard, then
--       drop policy "Store managers read halal proof" on storage.objects;
--       drop policy "Store managers upload halal proof" on storage.objects;
--       drop policy "Store managers delete halal proof" on storage.objects;

drop trigger if exists trg_guard_store_product_proof on public.store_products;
drop function if exists public.guard_store_product_proof();

update public.store_products p
set halal_proof = (
  select array_agg(coalesce(l.url, r.ref) order by r.n)
  from unnest(p.halal_proof) with ordinality r(ref, n)
  left join public.store_product_legacy_proofs l on l.product_id = p.id and r.ref = 'legacy:' || l.id
)
where exists (select 1 from unnest(p.halal_proof) x where x like 'legacy:%');

drop table if exists public.store_product_legacy_proofs;
comment on column public.store_products.halal_proof is null;
