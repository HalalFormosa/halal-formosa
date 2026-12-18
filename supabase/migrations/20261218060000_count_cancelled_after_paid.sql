-- Free seller plan: an order the seller cancels after marking it paid still counts this month.
-- Source: supabase/migrations/20261218060000_count_cancelled_after_paid.sql
-- Before this, cancelling a paid order gave its items and sales back, so a seller could cancel in the
-- app, still hand the order over, and never reach the limit. Orders cancelled before payment, declined
-- orders and unpaid ECPay orders still don't count. Replaces mp_month_usage of 20261218050000 only.
create or replace function public.mp_month_usage(p_store_id uuid, out sales numeric, out items integer)
language sql stable security definer
set search_path = public
as $$
  with o as (
    select so.id, so.total_amount - coalesce(so.shipping_fee, 0) as amount
    from public.store_orders so
    where so.store_id = p_store_id
      and (so.status not in ('rejected', 'cancelled', 'pending')
           or (so.status = 'cancelled' and so.paid_at is not null))
      and so.created_at >= date_trunc('month', now() at time zone 'Asia/Taipei') at time zone 'Asia/Taipei')
  select (select coalesce(sum(o.amount), 0) from o),
         (select coalesce(sum(oi.quantity), 0)::int from public.store_order_items oi join o on o.id = oi.order_id);
$$;

revoke all on function public.mp_month_usage(uuid) from public, anon, authenticated;
