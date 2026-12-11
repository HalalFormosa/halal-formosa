-- Daily product digest push.
-- Before: notify-event pushed "New Product Published!" to every device for each approved
-- product, with a 60-minute cooldown that silently dropped the rest. Several pushes a day
-- went to all ~1,900 devices and push click-through fell (1.36%, down 11% in 30 days).
-- After: notify-event queues new_product / update_product here, and send-product-digest sends
-- one push a day at 12:30 UTC (20:30 Taipei, after Isha all year round). Discord is unchanged.

create table if not exists public.product_push_queue (
  id bigint generated always as identity primary key,
  type text not null check (type in ('new_product', 'update_product')),
  barcode text not null check (barcode ~ '^[0-9A-Za-z_-]{1,40}$'),
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  notification_id text
);

create index if not exists product_push_queue_unsent_idx
  on public.product_push_queue (created_at) where sent_at is null;

-- Server-only: RLS on with no policies, so only the service role (edge functions) can read or write.
alter table public.product_push_queue enable row level security;
revoke all on public.product_push_queue from anon, authenticated;

do $$
begin
  if exists (select 1 from cron.job where jobname = 'daily-product-digest') then
    perform cron.unschedule('daily-product-digest');
  end if;
end $$;

select cron.schedule(
  'daily-product-digest',
  '30 12 * * *',
  $job$
    select net.http_post(
      url := 'https://svmlwnzmheiishkdwafk.functions.supabase.co/send-product-digest',
      headers := jsonb_build_object('Content-Type', 'application/json',
                                    'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
      body := '{}'::jsonb)
  $job$
);
