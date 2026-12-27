-- Free seller plan: items and sales count only completed orders (the buyer tapped Received, or the seller
-- closed it 3 days after handover). An order that is still open, or was cancelled, may never be a sale.
-- Replaces mp_month_usage of 20261218060000, so a cancelled order no longer counts even if it was paid.
-- Product "sold" numbers, stock and get_store_sales already count completed orders only.

-- A month is the month the order was completed, the same day get_store_sales puts it on.
create or replace function public.mp_month_usage(p_store_id uuid, out sales numeric, out items integer)
language sql stable security definer
set search_path = public
as $$
  with o as (
    select so.id, so.total_amount - coalesce(so.shipping_fee, 0) as amount
    from public.store_orders so
    where so.store_id = p_store_id and so.status = 'completed'
      and coalesce(so.received_at, so.delivered_at, so.updated_at)
          >= date_trunc('month', now() at time zone 'Asia/Taipei') at time zone 'Asia/Taipei')
  select (select coalesce(sum(o.amount), 0) from o),
         (select coalesce(sum(oi.quantity), 0)::int from public.store_order_items oi join o on o.id = oi.order_id);
$$;

revoke all on function public.mp_month_usage(uuid) from public, anon, authenticated;

-- One order still can't be bigger than what is left this month.
create or replace function public.mp_after_order_items()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  v_order record;
  v_used record;
  v_max record;
begin
  for v_order in
    select o.id, o.store_id, sum(n.quantity)::int as quantity
    from new_items n join public.store_orders o on o.id = n.order_id
    where o.store_id is not null and o.status not in ('rejected', 'cancelled', 'pending', 'completed')
    group by o.id
  loop
    select * into v_used from public.mp_month_usage(v_order.store_id);
    select * into v_max from public.mp_preorder_limits(v_order.store_id);
    if v_used.items + v_order.quantity > v_max.max_monthly_items then
      raise exception 'monthly_item_limit' using errcode = '22023';
    end if;
  end loop;
  return null;
end;
$$;

revoke all on function public.mp_after_order_items() from public, anon, authenticated;

-- The seller's "close to / reached the limit" notice now fires when a completed order moves the numbers.
create or replace function public.mp_after_order_completed()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  v_used record;
  v_max record;
  v_owner uuid;
  v_quantity integer;
  v_after numeric;
  v_before numeric;
begin
  if coalesce(new.received_at, new.delivered_at, new.updated_at)
     < date_trunc('month', now() at time zone 'Asia/Taipei') at time zone 'Asia/Taipei' then
    return null;  -- handed over in an earlier month: it doesn't move this month's numbers
  end if;
  perform pg_advisory_xact_lock(hashtextextended('store_plan:' || new.store_id::text, 0));
  select * into v_used from public.mp_month_usage(new.store_id);
  select * into v_max from public.mp_preorder_limits(new.store_id);
  select coalesce(sum(quantity), 0)::int into v_quantity from public.store_order_items where order_id = new.id;
  -- How much of the plan is used: whichever of sales and items is further along.
  v_after := greatest(v_used.sales / v_max.max_monthly_sales, v_used.items::numeric / v_max.max_monthly_items);
  v_before := greatest((v_used.sales - (new.total_amount - coalesce(new.shipping_fee, 0))) / v_max.max_monthly_sales,
                       (v_used.items - v_quantity)::numeric / v_max.max_monthly_items);
  if (v_after >= 1 and v_before < 1) or (v_after >= 0.75 and v_before < 0.75) then
    select s.user_id into v_owner from public.merchant_stores s where s.id = new.store_id;
    perform public.mp_notify(v_owner,
      case when v_after >= 1 then 'store_plan_full' else 'store_plan_almost_full' end,
      case when v_after >= 1 then 'You reached this month''s free limit' else 'You are close to this month''s free limit' end,
      v_used.items || ' of ' || v_max.max_monthly_items || ' items and NT$' || to_char(v_used.sales, 'FM999,999,990')
        || ' of NT$' || to_char(v_max.max_monthly_sales, 'FM999,999,990') || ' this month.',
      '/merchant/store/sales', new.id);
  end if;
  return null;
end;
$$;

revoke all on function public.mp_after_order_completed() from public, anon, authenticated;

drop trigger if exists trg_mp_after_order_completed on public.store_orders;
create trigger trg_mp_after_order_completed
  after update of status on public.store_orders
  for each row
  when (new.status = 'completed' and old.status is distinct from 'completed' and new.store_id is not null)
  execute function public.mp_after_order_completed();
