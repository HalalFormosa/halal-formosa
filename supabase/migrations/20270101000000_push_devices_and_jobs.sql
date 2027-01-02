-- Applied 2027-01-01. Sending pushes ourselves, straight to Google and Apple (docs/plans/push-without-onesignal.md, Phase 1).
-- Applying this changes nothing for users: nothing is queued while PUSH_PROVIDER is unset or 'onesignal'.
-- Needs notify_usage (20261231190000) and the vault secret cron_secret. Deploy send-push right after.

-- One row per phone. Server-only: a device token is enough to push to that phone.
create table public.push_devices (
  token        text collate "C" primary key,
  platform     text not null check (platform in ('ios', 'android')),
  user_id      uuid references auth.users (id) on delete cascade,  -- null when nobody is signed in on the phone
  locale       text,
  app_version  text,
  created_at   timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create index push_devices_user_idx on public.push_devices (user_id) where user_id is not null;
alter table public.push_devices enable row level security;
revoke all on public.push_devices from public, anon, authenticated;
grant all on public.push_devices to service_role;

-- One row per message to send. headings and contents hold one text per language: {"en": "...", "id": "..."}.
create table public.push_jobs (
  id          uuid primary key default gen_random_uuid(),
  source      text not null,
  user_ids    uuid[],                                   -- null = every phone
  headings    jsonb not null,
  contents    jsonb not null,
  link        text,
  image       text,
  collapse_id text,                                     -- a newer message with the same id replaces the older one
  created_at  timestamptz not null default now(),
  due_at      timestamptz not null default now(),
  expires_at  timestamptz not null,
  last_token  text collate "C" not null default '',     -- progress: phones up to this token have been handed out
  sent        integer not null default 0,
  failed      integer not null default 0,
  finished_at timestamptz
);
create index push_jobs_open_idx on public.push_jobs (due_at) where finished_at is null;
alter table public.push_jobs enable row level security;
revoke all on public.push_jobs from public, anon, authenticated;
grant all on public.push_jobs to service_role;

-- Apple allows a new sign-in token only once every 20 minutes, so all function instances share this one.
create table public.push_apple_token (
  id        boolean primary key default true check (id),
  value     text not null,
  issued_at timestamptz not null
);
alter table public.push_apple_token enable row level security;
revoke all on public.push_apple_token from public, anon, authenticated;
grant all on public.push_apple_token to service_role;

-- The app calls this at start, after signing in and after signing out. Works signed out, because broadcasts also
-- reach signed-out phones; the phone then belongs to nobody. Guests count as signed out.
-- Returns false when the hourly limit for new phones is reached; the app simply tries again at the next start.
create function public.register_push_device(
  p_token text, p_platform text, p_locale text default null, p_app_version text default null
) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := case when coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then null else auth.uid() end;
begin
  if not coalesce(
       (p_platform = 'ios' and p_token ~ '^[0-9a-fA-F]{64,200}$')
       or (p_platform = 'android' and p_token ~ '^[0-9A-Za-z_:-]+$' and length(p_token) between 100 and 1000), false) then
    raise exception 'invalid_device';
  end if;

  update public.push_devices d
  set user_id = v_user, platform = p_platform, locale = left(p_locale, 20), app_version = left(p_app_version, 20),
      last_seen_at = now()
  where d.token = p_token;
  if found then
    return true;
  end if;

  -- Only new phones count towards the limit, so made-up tokens cannot fill the table.
  insert into public.notify_usage as u (bucket, hour)
  values ('push_device:' || coalesce(v_user::text, 'public'), date_trunc('hour', now()))
  on conflict (bucket, hour) do update set n = u.n + 1
  where u.n < (case when v_user is null then 600 else 10 end);
  if not found then
    return false;
  end if;

  insert into public.push_devices (token, platform, user_id, locale, app_version)
  values (p_token, p_platform, v_user, left(p_locale, 20), left(p_app_version, 20))
  on conflict (token) do update set user_id = excluded.user_id, last_seen_at = now();
  return true;
end;
$$;
revoke all on function public.register_push_device(text, text, text, text) from public;
grant execute on function public.register_push_device(text, text, text, text) to anon, authenticated;

-- Starts the worker when a message is due. Does nothing otherwise, so an idle minute costs no function call.
create function public.push_kick() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.push_jobs where finished_at is null and due_at <= now()) then
    perform net.http_post(
      url := 'https://svmlwnzmheiishkdwafk.functions.supabase.co/send-push',
      headers := jsonb_build_object('Content-Type', 'application/json',
                                    'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
      body := '{}'::jsonb);
  end if;
end;
$$;
revoke all on function public.push_kick() from public, anon, authenticated;

create function public.push_jobs_kick() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.push_kick();
  return null;
end;
$$;
revoke all on function public.push_jobs_kick() from public, anon, authenticated;
create trigger push_jobs_kick after insert on public.push_jobs
  for each statement execute function public.push_jobs_kick();

-- Hands out the next group of phones for the oldest due message. Progress is saved here, before sending, so two
-- workers never get the same phones and a crash can skip a group but never send it twice.
-- Returns null when nothing is due.
create function public.claim_push_batch(p_limit integer default 500) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  j public.push_jobs;
  devices jsonb;
  n integer;
  v_last text;
begin
  update public.push_jobs set finished_at = now() where finished_at is null and expires_at <= now();

  select * into j from public.push_jobs
  where finished_at is null and due_at <= now()
  order by due_at, created_at limit 1 for update skip locked;
  if not found then
    return null;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('token', d.token, 'platform', d.platform, 'locale', d.locale)), '[]'),
         count(*), max(d.token)
  into devices, n, v_last
  from (
    select token, platform, locale from public.push_devices
    where token > j.last_token and (j.user_ids is null or user_id = any (j.user_ids))
    order by token limit p_limit
  ) d;

  update public.push_jobs
  set last_token = coalesce(v_last, last_token), finished_at = case when n < p_limit then now() end
  where id = j.id;

  return jsonb_build_object(
    'id', j.id, 'source', j.source, 'headings', j.headings, 'contents', j.contents, 'link', j.link, 'image', j.image,
    'collapse_id', j.collapse_id, 'expires_at', j.expires_at, 'devices', devices);
end;
$$;
revoke all on function public.claim_push_batch(integer) from public, anon, authenticated;
grant execute on function public.claim_push_batch(integer) to service_role;

-- Records the result of a group, forgets phones that no longer exist, and starts the next group if there is one.
create function public.finish_push_batch(p_job uuid, p_sent integer, p_failed integer, p_dead text[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.push_jobs set sent = sent + p_sent, failed = failed + p_failed where id = p_job;
  delete from public.push_devices where token = any (p_dead);
  perform public.push_kick();
end;
$$;
revoke all on function public.finish_push_batch(uuid, integer, integer, text[]) from public, anon, authenticated;
grant execute on function public.finish_push_batch(uuid, integer, integer, text[]) to service_role;

-- Every minute: messages held back for quiet hours, and anything a worker left unfinished.
select cron.schedule('push-jobs', '* * * * *', 'select public.push_kick()');

-- Daily at 03:40 Taipei: messages after 90 days, phones not seen for 270 days (when Google drops a token too).
select cron.schedule('push-cleanup', '40 19 * * *', $$
  delete from public.push_jobs where created_at < now() - interval '90 days';
  delete from public.push_devices where last_seen_at < now() - interval '270 days';
$$);
