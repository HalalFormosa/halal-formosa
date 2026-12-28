-- Guest scan spike guard: when guest scans reach guest_scan_hourly_limit within one clock hour,
-- guest scanning closes until the next UTC day (08:00 in Taipei). The owner's on/off switch is untouched.
-- To reopen the same day, clear app_config.guest_scan_paused_day (and raise the limit, or it trips again).
-- Safe to run twice.

insert into public.app_config (key, value, description) values
  ('guest_scan_hourly_limit', '15', 'Guest scan: paid guest scans within one hour that pause guest scanning for the day (0 = never pause).'),
  ('guest_scan_paused_day',   '',   'Guest scan: UTC date on which the spike guard paused guest scanning. Set by the server.')
on conflict (key) do nothing;

alter table public.guest_scan_allowance drop constraint if exists guest_scan_allowance_subject_type_check;
alter table public.guest_scan_allowance add constraint guest_scan_allowance_subject_type_check
  check (subject_type in ('user', 'device', 'ip', 'global', 'hour'));

-- every guest path (status, scan, translate) asks this, so one change closes them all, old app versions too
create or replace function public._guest_scan_enabled()
returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select btrim(c.value) = 'true' from public.app_config c where c.key = 'guest_scan_enabled'), false)
     and not coalesce((select btrim(c.value) = to_char(now() at time zone 'UTC', 'YYYY-MM-DD')
                         from public.app_config c where c.key = 'guest_scan_paused_day'), false);
$$;

create or replace function public.consume_guest_scan(p_user uuid, p_device text, p_ip_hash text)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_day       date := (now() at time zone 'UTC')::date;
  v_device    text := nullif(left(btrim(coalesce(p_device, '')), 200), '');
  v_ip        text := nullif(left(btrim(coalesce(p_ip_hash, '')), 200), '');
  v_guest     boolean;
  v_per_day   integer;
  v_max_calls integer;
  v_ip_day    integer;
  v_cap       integer;
  v_used      integer;
  v_att       integer;
  v_limit     integer;
  v_hour      integer;
begin
  select u.is_anonymous into v_guest from auth.users u where u.id = p_user;
  if v_guest is null then
    return jsonb_build_object('allowed', false, 'reason', 'disabled');   -- unknown caller: never spend
  end if;
  if not v_guest then
    return jsonb_build_object('allowed', true, 'reason', 'ok');          -- members are not limited here
  end if;
  if not public._guest_scan_enabled() then
    return jsonb_build_object('allowed', false, 'reason', 'disabled');
  end if;

  v_per_day   := public._guest_scan_setting_int('guest_scan_per_day', 1, 1, 5);
  v_max_calls := v_per_day + 2;
  v_ip_day    := public._guest_scan_setting_int('guest_scan_ip_per_day', 3, 0, 1000000);
  v_cap       := public._guest_scan_setting_int('guest_scan_daily_cap', 0, 0, 1000000);

  -- one guest decision at a time, so the shared device, ip and global counts stay exact under concurrent calls
  perform pg_advisory_xact_lock(hashtext('guest_scan_allowance'));
  -- a scan ahead of this one in the queue may have just paused guest scanning
  if not public._guest_scan_enabled() then
    return jsonb_build_object('allowed', false, 'reason', 'disabled');
  end if;

  select a.used, a.attempts into v_used, v_att from public.guest_scan_allowance a
   where a.day = v_day and a.subject_type = 'user' and a.subject_key = p_user::text;
  if coalesce(v_used, 0) >= v_per_day then
    return jsonb_build_object('allowed', false, 'reason', 'used');
  end if;
  if coalesce(v_att, 0) >= v_max_calls then
    return jsonb_build_object('allowed', false, 'reason', 'attempts');
  end if;

  if v_device is not null then
    v_used := null; v_att := null;
    select a.used, a.attempts into v_used, v_att from public.guest_scan_allowance a
     where a.day = v_day and a.subject_type = 'device' and a.subject_key = v_device;
    if coalesce(v_used, 0) >= v_per_day or coalesce(v_att, 0) >= v_max_calls then
      return jsonb_build_object('allowed', false, 'reason', 'device');
    end if;
  end if;

  if v_ip is not null then
    v_used := null; v_att := null;
    select a.used, a.attempts into v_used, v_att from public.guest_scan_allowance a
     where a.day = v_day and a.subject_type = 'ip' and a.subject_key = v_ip;
    if coalesce(v_used, 0) >= v_ip_day or coalesce(v_att, 0) >= 3 * v_ip_day then
      return jsonb_build_object('allowed', false, 'reason', 'ip');
    end if;
  end if;

  v_att := null;
  select a.attempts into v_att from public.guest_scan_allowance a
   where a.day = v_day and a.subject_type = 'global' and a.subject_key = 'all';
  if coalesce(v_att, 0) >= v_cap then
    return jsonb_build_object('allowed', false, 'reason', 'cap');
  end if;

  insert into public.guest_scan_allowance as a (day, subject_type, subject_key, used, attempts)
  select v_day, s.t, s.k, 1, 1
    from (values ('user', p_user::text), ('device', v_device), ('ip', v_ip), ('global', 'all')) as s(t, k)
   where s.k is not null
  on conflict (day, subject_type, subject_key) do update
    set used = a.used + 1, attempts = a.attempts + 1;

  -- spike guard: count paid calls in this clock hour; at the limit, close guest scanning until the next UTC day
  v_limit := public._guest_scan_setting_int('guest_scan_hourly_limit', 15, 0, 1000000);
  insert into public.guest_scan_allowance as a (day, subject_type, subject_key, used, attempts)
  values (v_day, 'hour', to_char(now() at time zone 'UTC', 'HH24'), 1, 1)
  on conflict (day, subject_type, subject_key) do update
    set used = a.used + 1, attempts = a.attempts + 1
  returning a.attempts into v_hour;

  -- this scan still goes through; 'paused_now' tells google-ocr to send the alert, once
  if v_limit > 0 and v_hour >= v_limit then
    insert into public.app_config (key, value) values ('guest_scan_paused_day', to_char(v_day, 'YYYY-MM-DD'))
    on conflict (key) do update set value = excluded.value;
    return jsonb_build_object('allowed', true, 'reason', 'ok', 'paused_now', true, 'hourly', v_hour);
  end if;

  return jsonb_build_object('allowed', true, 'reason', 'ok');
end;
$$;
