-- Daily install, uninstall, rating and crash figures from Google Play and the App Store, filled by the
-- fetch-store-stats edge function. Counts only, no personal data. Admins can read it; only the server writes it.

create table if not exists public.store_daily_stats (
  store          text not null check (store in ('play', 'app_store')),
  date           date not null,                 -- the day as the store reports it
  country        text not null,                 -- two-letter code, 'UNKNOWN', or 'ALL' for the day's total
  installs       integer,
  uninstalls     integer,
  active_devices integer,                       -- Play only: devices that have the app
  downloads      integer,                       -- App Store only: first-time downloads
  redownloads    integer,
  updates        integer,
  rating_daily   numeric(3, 2),                 -- Play only
  rating_total   numeric(3, 2),                 -- Play only
  crashes        integer,                       -- by day only, under 'ALL'
  anrs           integer,                       -- Play only, under 'ALL'
  updated_at     timestamptz not null default now(),
  primary key (store, date, country)
);

comment on table public.store_daily_stats is
  'Store figures per day. Rows with country = ALL are totals: never add them to the country rows. Empty means the store did not report it.';

alter table public.store_daily_stats enable row level security;
revoke all on public.store_daily_stats from public, anon, authenticated;
grant select on public.store_daily_stats to authenticated;
grant all on public.store_daily_stats to service_role;

drop policy if exists "admins read store daily stats" on public.store_daily_stats;
create policy "admins read store daily stats" on public.store_daily_stats
  for select to authenticated using ((select public.is_admin()));

-- Every day at 06:15 Taipei (22:15 UTC). Deploy the function before applying this.
do $$
begin
  if exists (select 1 from cron.job where jobname = 'daily-store-stats') then
    perform cron.unschedule('daily-store-stats');
  end if;
end $$;

select cron.schedule(
  'daily-store-stats',
  '15 22 * * *',
  $job$
    select net.http_post(
      url := 'https://svmlwnzmheiishkdwafk.functions.supabase.co/fetch-store-stats',
      headers := jsonb_build_object('Content-Type', 'application/json',
                                    'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
      body := '{}'::jsonb,
      timeout_milliseconds := 60000)
  $job$
);
