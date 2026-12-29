-- Store reviews only from people who received the product.
-- Before: any signed-in, non-guest user could review any product, and an existing review could be
-- moved to another product by updating product_id.
-- After: a new review needs a received order (status 'completed') with that product, a review stays
-- on its product and author, and `bought` ("Bought this" in the app) is set by the database only.
-- Reading, editing and deleting your own review work as before.
--
-- 'completed' is reached when the buyer taps Received (buyer_confirm_received), or when the seller
-- closes the order at least 3 days after handover (merchant_update_order).
--
-- Undo: supabase/rollbacks/20261225010000_reviews_after_receiving_rollback.sql

alter table public.store_product_reviews
  add column if not exists bought boolean not null default false;

comment on column public.store_product_reviews.bought is
  'The reviewer has a received order with this product. Set by trg_store_review_guard, never by the client.';

-- Looked up by product on every new review.
create index if not exists store_order_items_product_idx on public.store_order_items (product_id);

-- Reviews from before this rule (none on 2026-12-25) keep standing; only real purchases get the mark.
update public.store_product_reviews r set bought = true
where exists (
  select 1 from public.store_order_items i join public.store_orders o on o.id = i.order_id
  where i.product_id = r.product_id and o.user_id = r.user_id and o.status = 'completed'
);

create or replace function public.guard_store_review()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if new.product_id is distinct from old.product_id or new.user_id is distinct from old.user_id then
      raise exception 'review_cannot_move' using errcode = '42501';
    end if;
  end if;
  -- Whatever the client sent for `bought` is replaced here.
  new.bought := exists (
    select 1 from public.store_order_items i join public.store_orders o on o.id = i.order_id
    where i.product_id = new.product_id and o.user_id = new.user_id and o.status = 'completed'
  );
  -- Once earned, the mark stays, even if the order row is later removed.
  if tg_op = 'UPDATE' then
    new.bought := new.bought or old.bought;
  end if;
  return new;
end;
$$;
revoke all on function public.guard_store_review() from public, anon, authenticated;

drop trigger if exists trg_store_review_guard on public.store_product_reviews;
create trigger trg_store_review_guard
  before insert or update on public.store_product_reviews
  for each row execute function public.guard_store_review();

-- The subquery runs with the user's own rights: buyers can read their own orders and items.
drop policy if exists "Users can insert own reviews" on public.store_product_reviews;
drop policy if exists "Buyers review what they received" on public.store_product_reviews;
create policy "Buyers review what they received" on public.store_product_reviews
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.store_order_items i join public.store_orders o on o.id = i.order_id
      where i.product_id = store_product_reviews.product_id
        and o.user_id = (select auth.uid())
        and o.status = 'completed'
    )
  );
