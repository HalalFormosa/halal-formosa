-- Applied 2027-01-01. Stops updated iPhones from getting every push twice while PUSH_PROVIDER is 'both'
-- (docs/plans/push-without-onesignal.md, Phase 3). Apple gives an iPhone one push address per app, so OneSignal can
-- still reach a phone that now belongs to our own sender. send-push switches that phone off in OneSignal.
-- Android needs nothing: what OneSignal sends is not shown once its code is gone from the app.
-- Needs 20270101000000_push_devices_and_jobs. Apply first, then deploy send-push.

-- When send-push should next ask OneSignal to let go of this iPhone. Null = nothing to do.
alter table public.push_devices add column onesignal_check_at timestamptz;
create index push_devices_onesignal_idx on public.push_devices (onesignal_check_at) where onesignal_check_at is not null;

-- As before, plus two things for iPhones:
-- - the address is kept in lowercase, as OneSignal has it. The app sends capitals, and the same phone must not
--   end up here twice when OneSignal's list is added later;
-- - the first time the app itself registers the phone, it is due to leave OneSignal. A phone added from OneSignal's
--   list has no app_version until then.
create or replace function public.register_push_device(
  p_token text, p_platform text, p_locale text default null, p_app_version text default null
) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := case when coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then null else auth.uid() end;
  v_token text := case when p_platform = 'ios' then lower(p_token) else p_token end;
begin
  if not coalesce(
       (p_platform = 'ios' and v_token ~ '^[0-9a-f]{64,200}$')
       or (p_platform = 'android' and v_token ~ '^[0-9A-Za-z_:-]+$' and length(v_token) between 100 and 1000), false) then
    raise exception 'invalid_device';
  end if;

  update public.push_devices d
  set user_id = v_user, platform = p_platform, locale = left(p_locale, 20), app_version = left(p_app_version, 20),
      last_seen_at = now(),
      onesignal_check_at = case when p_platform = 'ios' and d.app_version is null then now() else d.onesignal_check_at end
  where d.token = v_token;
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

  insert into public.push_devices (token, platform, user_id, locale, app_version, onesignal_check_at)
  values (v_token, p_platform, v_user, left(p_locale, 20), left(p_app_version, 20), case when p_platform = 'ios' then now() end)
  on conflict (token) do update set user_id = excluded.user_id, last_seen_at = now();
  return true;
end;
$$;

-- As before, and it also starts the worker for iPhones that are due to leave OneSignal. Runs every minute.
create or replace function public.push_kick() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.push_jobs where finished_at is null and due_at <= now())
     or exists (select 1 from public.push_devices where onesignal_check_at <= now()) then
    perform net.http_post(
      url := 'https://svmlwnzmheiishkdwafk.functions.supabase.co/send-push',
      headers := jsonb_build_object('Content-Type', 'application/json',
                                    'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
      body := '{}'::jsonb);
  end if;
end;
$$;
