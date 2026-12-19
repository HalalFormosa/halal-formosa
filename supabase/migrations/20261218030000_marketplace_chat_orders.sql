-- Marketplace: orders through chat, COD meeting places, handover + "Received", sales numbers.
--
-- 1. Stores choose how COD meet-ups work: fixed places (1-10) or flexible (agree in chat).
--    Stores and pre-orders can carry an order message template.
-- 2. Chat messages get a kind + payload so the app can draw order cards and meeting-place cards.
--    Only server functions can write those; people can still only send plain text.
-- 3. Placing an order posts the order (name, items, quantities, total) into the buyer <-> store chat
--    and notifies the store. Accepting it posts the meeting place (or asks to agree on one).
-- 4. New status 'delivered': seller says "met" / "delivered"; the buyer then taps "Received" and the
--    order is completed. Sales and stock count at completion for direct-pay orders.
--    If the buyer never taps it, the seller may complete it 3 days after handover.
-- 5. get_store_sales(): totals, per product and per day for the seller dashboard.

-- =============================================================================================
-- 1. Store and pre-order settings
-- =============================================================================================

alter table public.merchant_stores
  add column if not exists cod_mode text not null default 'flexible',
  add column if not exists cod_places jsonb not null default '[]'::jsonb,
  add column if not exists order_template text;

alter table public.merchant_stores
  drop constraint if exists merchant_stores_cod_mode_check,
  add constraint merchant_stores_cod_mode_check check (cod_mode in ('fixed', 'flexible')),
  drop constraint if exists merchant_stores_cod_places_check,
  add constraint merchant_stores_cod_places_check check (
    jsonb_typeof(cod_places) = 'array' and jsonb_array_length(cod_places) <= 10
    and char_length(cod_places::text) <= 6000),
  drop constraint if exists merchant_stores_order_template_check,
  add constraint merchant_stores_order_template_check check (order_template is null or char_length(order_template) <= 500);

grant select (cod_mode, cod_places, order_template) on public.merchant_stores to anon, authenticated;

alter table public.store_drops
  add column if not exists order_template text;
alter table public.store_drops
  drop constraint if exists store_drops_order_template_check,
  add constraint store_drops_order_template_check check (order_template is null or char_length(order_template) <= 500);

-- Places are checked here as well as in the app: each needs a name; text fields are capped.
create or replace function public.mp_valid_cod_places(p jsonb)
returns boolean
language sql immutable
set search_path = ''
as $$
  select coalesce(bool_and(
           jsonb_typeof(e) = 'object'
           and char_length(trim(coalesce(e ->> 'name', ''))) between 1 and 80
           and char_length(coalesce(e ->> 'address', '')) <= 200
           and char_length(coalesce(e ->> 'note', '')) <= 200
           and (e -> 'lat' is null or jsonb_typeof(e -> 'lat') in ('number', 'null'))
           and (e -> 'lng' is null or jsonb_typeof(e -> 'lng') in ('number', 'null'))), true)
  from jsonb_array_elements(p) e;
$$;

alter table public.merchant_stores
  drop constraint if exists merchant_stores_cod_places_valid,
  add constraint merchant_stores_cod_places_valid check (public.mp_valid_cod_places(cod_places));

-- =============================================================================================
-- 2. Chat messages: kind + payload, written only by server functions
-- =============================================================================================

alter table public.store_chat_messages
  add column if not exists kind text not null default 'text',
  add column if not exists payload jsonb,
  add column if not exists order_id uuid references public.store_orders(id) on delete set null;

alter table public.store_chat_messages
  drop constraint if exists store_chat_messages_kind_check,
  add constraint store_chat_messages_kind_check check (kind in ('text', 'order', 'location', 'status'));

create index if not exists store_chat_messages_order_idx on public.store_chat_messages (order_id) where order_id is not null;

-- People send plain text only. (Server functions run as the table owner and skip RLS.)
drop policy if exists "people_send_text_only" on public.store_chat_messages;
create policy "people_send_text_only" on public.store_chat_messages
  as restrictive for insert to anon, authenticated
  with check (kind = 'text' and payload is null and order_id is null);

-- The read flag is the only thing people may change on a message (this was wider before).
create or replace function public.guard_store_chat_message_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('anon', 'authenticated')
     and (new.message is distinct from old.message
          or new.image_url is distinct from old.image_url
          or new.sender_id is distinct from old.sender_id
          or new.conversation_id is distinct from old.conversation_id
          or new.kind is distinct from old.kind
          or new.payload is distinct from old.payload
          or new.order_id is distinct from old.order_id
          or new.created_at is distinct from old.created_at) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_store_chat_message_update on public.store_chat_messages;
create trigger trg_guard_store_chat_message_update
  before update on public.store_chat_messages
  for each row execute function public.guard_store_chat_message_update();

-- Finds (or opens) the store chat for a buyer, and posts one server message into it.
create or replace function public.mp_store_conversation(p_buyer uuid, p_store_id uuid)
returns uuid
language plpgsql security definer
set search_path = public
as $$
declare
  v_owner uuid;
  v_id uuid;
begin
  select user_id into v_owner from public.merchant_stores where id = p_store_id;
  select c.id into v_id from public.store_chat_conversations c
   where c.buyer_id = p_buyer and c.store_user_id = v_owner and c.product_id is null
   order by c.last_message_at desc nulls last limit 1;
  if v_id is null then
    select c.id into v_id from public.store_chat_conversations c
     where c.buyer_id = p_buyer and c.store_user_id = v_owner
     order by c.last_message_at desc nulls last limit 1;
  end if;
  if v_id is null then
    insert into public.store_chat_conversations (buyer_id, store_user_id, store_id)
    values (p_buyer, v_owner, p_store_id) returning id into v_id;
  end if;
  return v_id;
end;
$$;

create or replace function public.mp_post_chat(
  p_conversation uuid, p_sender uuid, p_kind text, p_text text, p_payload jsonb, p_order uuid)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_buyer uuid;
begin
  insert into public.store_chat_messages (conversation_id, sender_id, message, kind, payload, order_id)
  values (p_conversation, p_sender, left(p_text, 2000), p_kind, p_payload, p_order);
  select buyer_id into v_buyer from public.store_chat_conversations where id = p_conversation;
  update public.store_chat_conversations set
    last_message = left(p_text, 200),
    last_message_at = now(),
    buyer_unread = coalesce(buyer_unread, 0) + case when p_sender = v_buyer then 0 else 1 end,
    store_unread = coalesce(store_unread, 0) + case when p_sender = v_buyer then 1 else 0 end
  where id = p_conversation;
end;
$$;

-- In-app notice to a user (the Activity feed).
create or replace function public.mp_notify(p_user uuid, p_type text, p_title text, p_body text, p_path text, p_order uuid)
returns void
language sql security definer
set search_path = public
as $$
  insert into public.notifications (user_id, type, title, body, action_path, related_table, related_id)
  values (p_user, p_type, left(p_title, 120), left(p_body, 300), p_path, 'store_orders', p_order::text);
$$;

-- =============================================================================================
-- 3. Orders: meeting place, chat link, 'delivered'
-- =============================================================================================

alter table public.store_orders
  add column if not exists meet_place jsonb,
  add column if not exists conversation_id uuid references public.store_chat_conversations(id) on delete set null,
  add column if not exists handed_over_at timestamptz,
  add column if not exists received_at timestamptz;

alter table public.store_orders
  drop constraint if exists store_orders_status_check,
  add constraint store_orders_status_check check (status in (
    'pending', 'awaiting_seller', 'accepted', 'rejected', 'payment_sent', 'paid', 'ready', 'shipped',
    'delivered',        -- seller says met / delivered; waiting for the buyer's "Received"
    'completed', 'cancelled'));

-- Sales and stock: direct-pay orders count when completed (after the buyer's "Received");
-- old ECPay orders keep counting at payment.
create or replace function public.update_product_stats_on_payment()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  if not new.stats_counted
     and (new.status = 'completed'
          or (new.status in ('paid', 'ready', 'shipped', 'delivered')
              and (new.payment_method is null or new.payment_method like 'ecpay_%'))) then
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

-- Fills a template: {name} {items} {total} {phone} {delivery} {place} {store} {preorder}.
create or replace function public.mp_fill_template(p_template text, p_vars jsonb)
returns text
language plpgsql immutable
set search_path = ''
as $$
declare
  v text := p_template;
  k text;
begin
  for k in select jsonb_object_keys(p_vars) loop
    v := replace(v, '{' || k || '}', coalesce(p_vars ->> k, ''));
  end loop;
  return v;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Place an order (adds the meeting place choice; posts the order into the chat)
-- ---------------------------------------------------------------------------------------------
drop function if exists public.place_marketplace_order(uuid, jsonb, text, text, text, text, text, text, text, uuid, text);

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
  p_pickup_slot text default null,
  p_meet_place integer default null)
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
  v_place jsonb;
  v_conv uuid;
  v_items_text text;
  v_items_json jsonb;
  v_template text;
  v_text text;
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

  if coalesce(p_payment_method, '') not in ('cash', 'bank_transfer')
     or not (p_payment_method = any(v_store.payment_methods)) then
    raise exception 'payment_method_unavailable' using errcode = '22023';
  end if;

  if p_delivery_method not in ('pickup', 'seller_delivery', 'seller_ships', 'cod_meetup')
     or not coalesce(v_store.delivery_options ? p_delivery_method, false) then
    raise exception 'delivery_method_unavailable' using errcode = '22023';
  end if;
  v_fee := case p_delivery_method
             when 'seller_delivery' then v_store.local_delivery_fee
             when 'seller_ships' then v_store.shipping_fee
             else 0 end;

  -- Meet-up at one of the store's fixed places: the buyer picks one.
  if p_delivery_method = 'cod_meetup' and v_store.cod_mode = 'fixed' and jsonb_array_length(v_store.cod_places) > 0 then
    if p_meet_place is null or p_meet_place < 0 or p_meet_place >= jsonb_array_length(v_store.cod_places) then
      raise exception 'meet_place_required' using errcode = '22023';
    end if;
    v_place := v_store.cod_places -> p_meet_place;
  end if;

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

  if (select count(*) from public.store_orders o
      where o.user_id = v_uid and o.status = 'awaiting_seller') >= 20 then
    raise exception 'too_many_open_orders' using errcode = '22023';
  end if;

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

  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 50 then
    raise exception 'invalid_items' using errcode = '22023';
  end if;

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

  v_conv := public.mp_store_conversation(v_uid, p_store_id);

  insert into public.store_orders (
    user_id, store_id, status, total_amount, shipping_fee, currency, is_cod, payment_method,
    delivery_method, drop_id, buyer_name, buyer_phone, buyer_email, shipping_address, note, pickup_slot,
    meet_place, conversation_id)
  values (
    v_uid, p_store_id, 'awaiting_seller', v_subtotal + v_fee, v_fee, 'TWD', p_payment_method = 'cash', p_payment_method,
    p_delivery_method, p_drop_id, trim(p_buyer_name), trim(p_buyer_phone), nullif(trim(p_buyer_email), ''),
    nullif(trim(p_shipping_address), ''), nullif(trim(p_note), ''), nullif(trim(p_pickup_slot), ''),
    v_place, v_conv)
  returning id into v_order_id;

  insert into public.store_order_items (order_id, product_id, quantity, unit_price)
  select v_order_id, p.id, (x ->> 'quantity')::int, p.price
  from jsonb_array_elements(v_lines) x
  join public.store_products p on p.id = (x ->> 'product_id')::uuid;

  -- The order goes into the chat: buyer's name, what and how many, total.
  select string_agg('- ' || p.name || ' x' || oi.quantity, E'\n' order by p.name),
         jsonb_agg(jsonb_build_object('name', p.name, 'name_zh', p.name_zh, 'quantity', oi.quantity,
                                      'unit_price', oi.unit_price) order by p.name)
    into v_items_text, v_items_json
  from public.store_order_items oi join public.store_products p on p.id = oi.product_id
  where oi.order_id = v_order_id;

  v_template := coalesce(nullif(trim(v_drop.order_template), ''), nullif(trim(v_store.order_template), ''),
                         E'Hi, I''m {name}. I''d like to order:\n{items}\nTotal: NT${total}');
  v_text := public.mp_fill_template(v_template, jsonb_build_object(
    'name', trim(p_buyer_name),
    'items', v_items_text,
    'total', to_char(v_subtotal + v_fee, 'FM999,999,990'),
    'phone', trim(p_buyer_phone),
    'delivery', p_delivery_method,
    'place', coalesce(v_place ->> 'name', ''),
    'store', v_store.name,
    'preorder', coalesce(v_drop.title, '')));
  if nullif(trim(p_note), '') is not null then
    v_text := v_text || E'\n' || trim(p_note);
  end if;

  perform public.mp_post_chat(v_conv, v_uid, 'order', v_text, jsonb_build_object(
    'order_id', v_order_id, 'buyer_name', trim(p_buyer_name), 'items', v_items_json,
    'total', v_subtotal + v_fee, 'fee', v_fee, 'payment_method', p_payment_method,
    'delivery_method', p_delivery_method, 'place', v_place, 'drop_title', v_drop.title), v_order_id);

  perform public.mp_notify(v_store.user_id, 'store_order_new',
    'New order from ' || trim(p_buyer_name),
    replace(v_items_text, E'\n', ', ') || ' · NT$' || to_char(v_subtotal + v_fee, 'FM999,999,990'),
    '/store/chat/' || v_conv, v_order_id);

  return v_order_id;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Accept / decline: on accept the chat gets the meeting place (or a note to agree on one)
-- ---------------------------------------------------------------------------------------------
create or replace function public.merchant_decide_order(p_order_id uuid, p_accept boolean, p_note text default null)
returns text
language plpgsql security definer
set search_path = public
as $$
declare
  v_order public.store_orders;
  v_store public.merchant_stores;
  v_conv uuid;
  v_text text;
  v_place jsonb;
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

  select * into v_store from public.merchant_stores where id = v_order.store_id;
  v_conv := coalesce(v_order.conversation_id, public.mp_store_conversation(v_order.user_id, v_order.store_id));

  if not p_accept then
    v_text := 'Order declined.' || coalesce(' ' || nullif(trim(p_note), ''), '');
    perform public.mp_post_chat(v_conv, v_store.user_id, 'status', v_text,
      jsonb_build_object('order_id', p_order_id, 'status', 'rejected'), p_order_id);
    perform public.mp_notify(v_order.user_id, 'store_order_rejected', v_store.name || ' declined your order',
      coalesce(nullif(trim(p_note), ''), 'Tap to see the chat.'), '/store/chat/' || v_conv, p_order_id);
    return 'rejected';
  end if;

  perform public.mp_post_chat(v_conv, v_store.user_id, 'status',
    'Order accepted.' || coalesce(' ' || nullif(trim(p_note), ''), ''),
    jsonb_build_object('order_id', p_order_id, 'status', 'accepted'), p_order_id);

  -- Where to meet.
  if v_order.delivery_method = 'cod_meetup' then
    v_place := v_order.meet_place;
    if v_place is null and v_store.cod_mode = 'fixed' and jsonb_array_length(v_store.cod_places) = 1 then
      v_place := v_store.cod_places -> 0;
    end if;
    if v_place is not null then
      v_text := 'Meeting place: ' || (v_place ->> 'name')
        || coalesce(E'\n' || nullif(v_place ->> 'address', ''), '')
        || coalesce(E'\n' || nullif(v_place ->> 'note', ''), '');
      perform public.mp_post_chat(v_conv, v_store.user_id, 'location', v_text,
        jsonb_build_object('order_id', p_order_id, 'place', v_place), p_order_id);
    else
      perform public.mp_post_chat(v_conv, v_store.user_id, 'location',
        'Let''s agree on where and when to meet. Where works for you?',
        jsonb_build_object('order_id', p_order_id, 'flexible', true), p_order_id);
    end if;
  elsif v_order.delivery_method = 'pickup' and nullif(trim(v_store.pickup_note), '') is not null then
    perform public.mp_post_chat(v_conv, v_store.user_id, 'location', 'Pick up at: ' || v_store.pickup_note,
      jsonb_build_object('order_id', p_order_id, 'place', jsonb_build_object('name', v_store.pickup_note)), p_order_id);
  end if;

  perform public.mp_notify(v_order.user_id, 'store_order_accepted', v_store.name || ' accepted your order',
    'Tap to see the details in the chat.', '/store/chat/' || v_conv, p_order_id);
  return 'accepted';
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Seller moves an order along. Handover is 'delivered'; the buyer completes it.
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
  v_store public.merchant_stores;
  v_ok boolean;
  v_conv uuid;
begin
  select * into v_order from public.store_orders where id = p_order_id for update;
  if v_order.id is null or v_order.store_id is null or public.mp_is_guest()
     or not public.can_manage_merchant_store(v_order.store_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if v_order.payment_method is null or v_order.payment_method not in ('cash', 'bank_transfer') then
    raise exception 'not_direct_pay' using errcode = '22023';
  end if;

  v_ok := case v_order.status
    when 'accepted'     then p_status in ('paid', 'cancelled')
                              or (v_order.payment_method = 'cash' and p_status in ('ready', 'shipped', 'delivered'))
    when 'payment_sent' then p_status in ('paid', 'accepted', 'cancelled')
    when 'paid'         then p_status in ('ready', 'shipped', 'delivered', 'cancelled')
    when 'ready'        then p_status in ('shipped', 'delivered', 'cancelled')
    when 'shipped'      then p_status in ('delivered')
    -- The buyer normally confirms; after 3 days without an answer the seller may close it.
    when 'delivered'    then p_status = 'completed' and v_order.handed_over_at < now() - interval '3 days'
    else false end;
  if not coalesce(v_ok, false) then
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
    handed_over_at = case when p_status = 'delivered' then now() else handed_over_at end,
    delivered_at = case when p_status in ('delivered', 'completed') then coalesce(delivered_at, now()) else delivered_at end,
    tracking_number = coalesce(nullif(trim(p_tracking_number), ''), tracking_number),
    courier_name = coalesce(nullif(trim(p_courier_name), ''), courier_name),
    seller_note = coalesce(nullif(trim(p_note), ''), seller_note),
    decided_by = auth.uid(),
    updated_at = now()
  where id = p_order_id;

  if p_status in ('delivered', 'cancelled', 'ready') then
    select * into v_store from public.merchant_stores where id = v_order.store_id;
    v_conv := coalesce(v_order.conversation_id, public.mp_store_conversation(v_order.user_id, v_order.store_id));
    perform public.mp_post_chat(v_conv, v_store.user_id, 'status',
      case p_status
        when 'delivered' then case when v_order.delivery_method in ('cod_meetup', 'pickup')
                                   then 'Seller marked the order as handed over. Please tap Received once you have it.'
                                   else 'Seller marked the order as delivered. Please tap Received once you have it.' end
        when 'ready' then 'Your order is ready.'
        else 'Order cancelled by the seller.' || coalesce(' ' || nullif(trim(p_note), ''), '') end,
      jsonb_build_object('order_id', p_order_id, 'status', p_status), p_order_id);
    perform public.mp_notify(v_order.user_id, 'store_order_' || p_status,
      case p_status when 'delivered' then 'Did you get your order from ' || v_store.name || '?'
                    when 'ready' then 'Your order from ' || v_store.name || ' is ready'
                    else v_store.name || ' cancelled your order' end,
      case p_status when 'delivered' then 'Tap Received to finish the order.' else 'Tap to see the order.' end,
      '/store/my-orders?order=' || p_order_id, p_order_id);
  end if;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Buyer: "Received" completes the order (sales + stock count here)
-- ---------------------------------------------------------------------------------------------
create or replace function public.buyer_confirm_received(p_order_id uuid)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_order public.store_orders;
  v_store public.merchant_stores;
  v_conv uuid;
begin
  select * into v_order from public.store_orders where id = p_order_id for update;
  if v_order.id is null or v_order.user_id is distinct from auth.uid() or public.mp_is_guest() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if v_order.status <> 'delivered' then
    raise exception 'bad_transition' using errcode = '22023';
  end if;
  update public.store_orders set
    status = 'completed', received_at = now(), delivered_at = coalesce(delivered_at, now()), updated_at = now()
  where id = p_order_id;

  select * into v_store from public.merchant_stores where id = v_order.store_id;
  v_conv := coalesce(v_order.conversation_id, public.mp_store_conversation(v_order.user_id, v_order.store_id));
  perform public.mp_post_chat(v_conv, v_order.user_id, 'status', 'Order received. Thank you!',
    jsonb_build_object('order_id', p_order_id, 'status', 'completed'), p_order_id);
  perform public.mp_notify(v_store.user_id, 'store_order_completed', 'Order completed',
    coalesce(v_order.buyer_name, 'The buyer') || ' received the order.', '/merchant/store/sales', p_order_id);
end;
$$;

-- Buyer cancelling also tells the seller in the chat.
create or replace function public.mp_after_buyer_cancel()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  v_conv uuid;
  v_owner uuid;
begin
  if new.status = 'cancelled' and old.status is distinct from 'cancelled'
     and new.user_id = auth.uid() and new.conversation_id is not null then
    v_conv := new.conversation_id;
    select user_id into v_owner from public.merchant_stores where id = new.store_id;
    perform public.mp_post_chat(v_conv, new.user_id, 'status',
      'Order cancelled by the buyer.' || coalesce(' ' || nullif(trim(new.cancel_reason), ''), ''),
      jsonb_build_object('order_id', new.id, 'status', 'cancelled'), new.id);
    perform public.mp_notify(v_owner, 'store_order_cancelled', 'Order cancelled',
      coalesce(new.buyer_name, 'The buyer') || ' cancelled an order.', '/store/chat/' || v_conv, new.id);
  end if;
  return null;
end;
$$;

drop trigger if exists trg_mp_after_buyer_cancel on public.store_orders;
create trigger trg_mp_after_buyer_cancel
  after update of status on public.store_orders
  for each row execute function public.mp_after_buyer_cancel();

-- Buyer marking a transfer as sent also tells the seller.
create or replace function public.mp_after_payment_sent()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  v_owner uuid;
begin
  if new.status = 'payment_sent' and old.status is distinct from 'payment_sent' then
    select user_id into v_owner from public.merchant_stores where id = new.store_id;
    perform public.mp_notify(v_owner, 'store_order_payment_sent', 'Transfer to check',
      coalesce(new.buyer_name, 'A buyer') || ' says the transfer is done.', '/merchant/store/orders', new.id);
  end if;
  return null;
end;
$$;

drop trigger if exists trg_mp_after_payment_sent on public.store_orders;
create trigger trg_mp_after_payment_sent
  after update of status on public.store_orders
  for each row execute function public.mp_after_payment_sent();

-- =============================================================================================
-- 4. Sales numbers for the seller dashboard (completed orders only)
-- =============================================================================================
create or replace function public.get_store_sales(p_store_id uuid, p_days integer default 30)
returns jsonb
language plpgsql stable security definer
set search_path = public
as $$
declare
  v_from timestamptz := now() - make_interval(days => greatest(1, least(coalesce(p_days, 30), 366)));
  v_result jsonb;
begin
  if public.mp_is_guest() or not public.can_manage_merchant_store(p_store_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  with done as (
    select o.* from public.store_orders o
    where o.store_id = p_store_id and o.status = 'completed'
      and coalesce(o.received_at, o.delivered_at, o.updated_at) >= v_from
  ), lines as (
    select oi.product_id, oi.quantity, oi.unit_price, d.id as order_id,
           (coalesce(d.received_at, d.delivered_at, d.updated_at) at time zone 'Asia/Taipei')::date as day
    from done d join public.store_order_items oi on oi.order_id = d.id
  )
  select jsonb_build_object(
    'orders', (select count(*) from done),
    'revenue', (select coalesce(sum(total_amount), 0) from done),
    'items', (select coalesce(sum(quantity), 0) from lines),
    'buyers', (select count(distinct user_id) from done),
    'open_orders', (select count(*) from public.store_orders o
                    where o.store_id = p_store_id
                      and o.status in ('awaiting_seller', 'accepted', 'payment_sent', 'paid', 'ready', 'shipped', 'delivered')),
    'waiting_received', (select count(*) from public.store_orders o where o.store_id = p_store_id and o.status = 'delivered'),
    'products', coalesce((
      select jsonb_agg(x order by x.revenue desc) from (
        select p.id, p.name, p.name_zh, p.stock_quantity as stock,
               sum(l.quantity) as quantity, sum(l.quantity * l.unit_price) as revenue
        from lines l join public.store_products p on p.id = l.product_id
        group by p.id, p.name, p.name_zh, p.stock_quantity) x), '[]'::jsonb),
    'days', coalesce((
      select jsonb_agg(y order by y.day) from (
        select l.day, count(distinct l.order_id) as orders, sum(l.quantity * l.unit_price) as revenue
        from lines l group by l.day) y), '[]'::jsonb),
    'low_stock', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'name_zh', p.name_zh, 'stock', p.stock_quantity)
                       order by p.stock_quantity)
      from public.store_products p
      where p.store_id = p_store_id and p.is_active and coalesce(p.stock_quantity, 0) <= 5), '[]'::jsonb)
  ) into v_result;
  return v_result;
end;
$$;

-- =============================================================================================
-- 5. Who may call what
-- =============================================================================================
revoke all on function public.mp_store_conversation(uuid, uuid) from public, anon, authenticated;
revoke all on function public.mp_post_chat(uuid, uuid, text, text, jsonb, uuid) from public, anon, authenticated;
revoke all on function public.mp_notify(uuid, text, text, text, text, uuid) from public, anon, authenticated;
revoke all on function public.mp_after_buyer_cancel() from public, anon, authenticated;
revoke all on function public.mp_after_payment_sent() from public, anon, authenticated;
revoke all on function public.guard_store_chat_message_update() from public, anon, authenticated;

revoke all on function public.place_marketplace_order(uuid, jsonb, text, text, text, text, text, text, text, uuid, text, integer) from public, anon;
revoke all on function public.buyer_confirm_received(uuid) from public, anon;
revoke all on function public.get_store_sales(uuid, integer) from public, anon;
grant execute on function public.place_marketplace_order(uuid, jsonb, text, text, text, text, text, text, text, uuid, text, integer) to authenticated;
grant execute on function public.buyer_confirm_received(uuid) to authenticated;
grant execute on function public.get_store_sales(uuid, integer) to authenticated;
