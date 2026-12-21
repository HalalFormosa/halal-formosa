-- A record of every event push the app sends to people (owner decision 2026-12-21: "event pushes first").
-- One row per person per push: what kind, which event, who, and whether OneSignal accepted it.
-- No message text is stored. Admins can read it; nobody else can see or change it. Rows older than 90 days are removed.

create table if not exists public.push_delivery_log (
  id          bigint generated always as identity primary key,
  created_at  timestamptz not null default now(),
  source      text not null,                       -- which job sent it, e.g. 'event'
  kind        text not null,                       -- day, 2h, cancel, new
  event_id    uuid,
  user_id     uuid not null,
  status      text not null check (status in ('sent', 'failed', 'skipped')),
  provider_id text,                                -- OneSignal's notification id when it accepted the push
  error       text
);

create index if not exists push_delivery_log_created_idx on public.push_delivery_log (created_at desc);
create index if not exists push_delivery_log_user_idx    on public.push_delivery_log (user_id, created_at desc);
create index if not exists push_delivery_log_event_idx   on public.push_delivery_log (event_id);

alter table public.push_delivery_log enable row level security;
revoke all on public.push_delivery_log from public, anon, authenticated;
grant select on public.push_delivery_log to authenticated;
grant all on public.push_delivery_log to service_role;

drop policy if exists "admins read push delivery log" on public.push_delivery_log;
create policy "admins read push delivery log" on public.push_delivery_log
  for select to authenticated using (public.is_admin());

-- Keep 90 days. Runs once a day at 03:30 Taipei (19:30 UTC).
select cron.schedule(
  'push-delivery-log-cleanup',
  '30 19 * * *',
  $$delete from public.push_delivery_log where created_at < now() - interval '90 days'$$
);
