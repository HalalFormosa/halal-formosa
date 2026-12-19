-- Fixes for 20261218030000_marketplace_chat_orders: placing an order failed because
-- notifications only accepted five types, and an empty buyer email was refused.
-- Source: supabase/migrations/20261218035000_marketplace_order_fixes.sql

alter table public.notifications
  drop constraint if exists notifications_type_check,
  add constraint notifications_type_check check (type in (
    'product_approved', 'product_rejected', 'location_approved', 'location_rejected', 'report_reply',
    'store_order_new', 'store_order_accepted', 'store_order_rejected', 'store_order_payment_sent',
    'store_order_ready', 'store_order_delivered', 'store_order_completed', 'store_order_cancelled',
    'store_drop_almost_full', 'store_drop_full'));

-- Email is optional at checkout.
alter table public.store_orders alter column buyer_email drop not null;
