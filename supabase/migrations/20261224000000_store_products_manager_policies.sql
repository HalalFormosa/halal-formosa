-- store_products: writes follow the store, not whoever's user_id is on the row.
-- Before: any signed-in user could add a product to any store (only user_id = auth.uid() was checked),
-- and community managers could not edit the community store's products.
-- After: only the store's owner, its community managers and admins can write, and a product
-- always carries the store's account as user_id.

drop policy if exists "Merchants can manage their own products" on public.store_products;

create policy "Store managers read their products" on public.store_products
  for select to authenticated
  using (public.can_manage_merchant_store(store_id));

create policy "Store managers add products" on public.store_products
  for insert to authenticated
  with check (
    public.can_manage_merchant_store(store_id)
    and user_id = (select s.user_id from public.merchant_stores s where s.id = store_id)
  );

create policy "Store managers update products" on public.store_products
  for update to authenticated
  using (public.can_manage_merchant_store(store_id))
  with check (
    public.can_manage_merchant_store(store_id)
    and user_id = (select s.user_id from public.merchant_stores s where s.id = store_id)
  );

create policy "Store managers delete products" on public.store_products
  for delete to authenticated
  using (public.can_manage_merchant_store(store_id));
