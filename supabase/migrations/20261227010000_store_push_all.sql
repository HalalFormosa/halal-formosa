-- A phone push for every buyer–seller message: chat messages people write, and every order step.
-- Deploy the updated send-order-push function BEFORE applying this migration.

-- 'Payment confirmed', 'on the way' and 'transfer not found' had no notice at all.
alter table public.notifications
  drop constraint if exists notifications_type_check,
  add constraint notifications_type_check check (type in (
    'product_approved', 'product_rejected', 'location_approved', 'location_rejected', 'report_reply',
    'store_order_new', 'store_order_accepted', 'store_order_rejected', 'store_order_payment_sent',
    'store_order_ready', 'store_order_delivered', 'store_order_completed', 'store_order_cancelled',
    'store_order_paid', 'store_order_shipped', 'store_order_payment_not_found',
    'store_drop_almost_full', 'store_drop_full', 'store_plan_almost_full', 'store_plan_full'));

create or replace function public.mp_notify_paid_shipped()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  v_store text;
  v_type text;
begin
  select name into v_store from public.merchant_stores where id = new.store_id;
  v_type := case when old.status = 'payment_sent' and new.status = 'accepted' then 'store_order_payment_not_found'
                 else 'store_order_' || new.status end;
  perform public.mp_notify(new.user_id, v_type,
    case v_type when 'store_order_paid' then v_store || ' confirmed your payment'
                when 'store_order_shipped' then 'Your order from ' || v_store || ' is on the way'
                else v_store || ' could not find your transfer' end,
    'Tap to see the order.', '/store/my-orders?order=' || new.id, new.id);
  return null;
end;
$$;

revoke all on function public.mp_notify_paid_shipped() from public, anon, authenticated;

drop trigger if exists trg_mp_notify_paid_shipped on public.store_orders;
create trigger trg_mp_notify_paid_shipped
  after update of status on public.store_orders
  for each row
  when (new.user_id is not null and new.store_id is not null
        and ((new.status in ('paid', 'shipped') and old.status is distinct from new.status)
             or (old.status = 'payment_sent' and new.status = 'accepted')))
  execute function public.mp_notify_paid_shipped();

-- Every order notice becomes a push, not only new/accepted/declined.
drop trigger if exists trg_push_order_notification on public.notifications;
create trigger trg_push_order_notification
  after insert on public.notifications
  for each row
  when (new.type like 'store\_order\_%')
  execute function public.mp_push_order_notification();

-- Messages people write. Order and status cards already push through the notice above.
create or replace function public.mp_push_chat_message()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  perform net.http_post(
    url := 'https://svmlwnzmheiishkdwafk.functions.supabase.co/send-order-push',
    headers := jsonb_build_object('Content-Type', 'application/json',
                                  'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
    body := jsonb_build_object('message_id', new.id));
  return new;
exception when others then
  -- Never let a push problem undo a message.
  return new;
end;
$$;

revoke all on function public.mp_push_chat_message() from public, anon, authenticated;

drop trigger if exists trg_push_chat_message on public.store_chat_messages;
create trigger trg_push_chat_message
  after insert on public.store_chat_messages
  for each row
  when (new.kind = 'text')
  execute function public.mp_push_chat_message();
