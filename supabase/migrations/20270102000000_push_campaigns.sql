-- Applied 2027-01-01. Notifications that admins write themselves, in the admin console (Notifications page).
-- Needs 20270101000000_push_devices_and_jobs. Apply first, then deploy send-campaign-push, then the console page.
-- Applying this changes nothing for users: nothing is sent until an admin presses Send.

create table public.push_campaigns (
  id          uuid primary key default gen_random_uuid(),
  headings    jsonb not null,                            -- one text per language: {"en": "...", "id": "..."}
  contents    jsonb not null,
  image       text,
  link        text,
  link_label  text,                                      -- what the link opens, for the history list
  -- Who gets it. Everything empty = everyone.
  platform    text check (platform in ('ios', 'android')),
  languages   text[],
  pro         boolean,                                   -- true = Pro only, false = everyone else
  user_ids    uuid[],                                    -- these people only; the other filters are then empty
  status      text not null default 'draft'
              check (status in ('draft', 'scheduled', 'sending', 'sent', 'failed', 'cancelled')),
  send_at     timestamptz,
  created_by  uuid references auth.users (id) on delete set null,
  sent_by     uuid references auth.users (id) on delete set null,   -- who pressed Send
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  claimed_at  timestamptz,
  attempts    integer not null default 0,
  sent_at     timestamptz,
  error       text,
  -- OneSignal's own numbers, and the numbers of our own sender. One of the two stays empty.
  onesignal_id text,
  sent        integer not null default 0,
  failed      integer not null default 0,
  opened      integer,
  own_sent    integer not null default 0,
  own_failed  integer not null default 0,
  stats_at    timestamptz
);
create index push_campaigns_due_idx on public.push_campaigns (send_at) where status in ('scheduled', 'sending');
create index push_campaigns_created_idx on public.push_campaigns (created_at desc);
alter table public.push_campaigns enable row level security;
revoke all on public.push_campaigns from public, anon, authenticated;
grant all on public.push_campaigns to service_role;
create trigger trg_admin_audit after insert or update or delete on public.push_campaigns
  for each row execute function public.audit_admin_action('admin');

-- ---------------------------------------------------------------------------------------------------------------
-- our own sender learns the same filters
-- ---------------------------------------------------------------------------------------------------------------
alter table public.push_jobs
  add column platform  text check (platform in ('ios', 'android')),
  add column languages text[],
  add column pro       boolean;

-- The app's language codes (zh, zh-CN, ms-bn) as the codes messages use (zh-Hant, zh-Hans, ms).
create function public.push_language(p_locale text) returns text
language sql immutable set search_path = '' as $$
  select case
    when p_locale ~* '^zh' then case when p_locale ~* '(cn|hans|sg)' then 'zh-Hans' else 'zh-Hant' end
    else lower(split_part(replace(coalesce(nullif(p_locale, ''), 'en'), '_', '-'), '-', 1))
  end
$$;
revoke all on function public.push_language(text) from public, anon, authenticated;

create function public.push_device_matches(
  d public.push_devices, p_platform text, p_languages text[], p_pro boolean, p_user_ids uuid[]
) returns boolean
language sql stable set search_path = '' as $$
  select (p_user_ids is null or coalesce(d.user_id = any (p_user_ids), false))
     and (p_platform is null or d.platform = p_platform)
     and (p_languages is null or public.push_language(d.locale) = any (p_languages))
     and (p_pro is null or (d.user_id is not null and public.is_pro_user(d.user_id)) = p_pro)
$$;
revoke all on function public.push_device_matches(public.push_devices, text, text[], boolean, uuid[]) from public, anon, authenticated;

-- Same as before, with the filters.
create or replace function public.claim_push_batch(p_limit integer default 500) returns jsonb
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
    select p.token, p.platform, p.locale from public.push_devices p
    where p.token > j.last_token
      and (j.user_ids is null or p.user_id = any (j.user_ids))
      and public.push_device_matches(p, j.platform, j.languages, j.pro, null)
    order by p.token limit p_limit
  ) d;

  update public.push_jobs
  set last_token = coalesce(v_last, last_token), finished_at = case when n < p_limit then now() end
  where id = j.id;

  return jsonb_build_object(
    'id', j.id, 'source', j.source, 'headings', j.headings, 'contents', j.contents, 'link', j.link, 'image', j.image,
    'collapse_id', j.collapse_id, 'expires_at', j.expires_at, 'devices', devices);
end;
$$;

-- A campaign's job has the campaign's id. Its numbers are copied over, because old jobs are deleted after 90 days.
create function public.push_job_to_campaign() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.push_campaigns set own_sent = new.sent, own_failed = new.failed where id = new.id;
  return null;
end;
$$;
revoke all on function public.push_job_to_campaign() from public, anon, authenticated;
create trigger push_job_to_campaign after update of sent, failed on public.push_jobs
  for each row when (new.source = 'campaign') execute function public.push_job_to_campaign();

-- ---------------------------------------------------------------------------------------------------------------
-- what the console calls
-- ---------------------------------------------------------------------------------------------------------------

-- A message can reach every phone, so besides being an admin the caller must have passed two-factor sign-in.
create function public._push_guard() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public._admin_guard();
  if coalesce(auth.jwt() ->> 'aal', '') <> 'aal2' then
    raise exception 'Complete two-factor sign-in first' using errcode = '42501';
  end if;
end;
$$;
revoke all on function public._push_guard() from public, anon, authenticated;

-- Creates (p_id null) or changes a draft. Anything already scheduled or sent cannot be changed.
create function public.admin_save_push_campaign(
  p_id uuid, p_headings jsonb, p_contents jsonb, p_image text default null, p_link text default null,
  p_link_label text default null, p_platform text default null, p_languages text[] default null,
  p_pro boolean default null, p_user_ids uuid[] default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  k constant text[] := array['en', 'zh-Hant', 'zh-Hans', 'id', 'ms', 'ar', 'hi', 'th', 'vi', 'tr', 'ja', 'ko'];
  v_image text := nullif(btrim(p_image), '');
  v_link  text := nullif(btrim(p_link), '');
  v_languages text[] := case when cardinality(p_languages) > 0 then p_languages end;
  v_people    uuid[] := case when cardinality(p_user_ids) > 0 then p_user_ids end;
  v_id uuid;
  r record;
begin
  perform public._push_guard();
  if jsonb_typeof(p_headings) is distinct from 'object' or jsonb_typeof(p_contents) is distinct from 'object' then
    raise exception 'The title and the message are required' using errcode = '22023';
  end if;
  for r in select key from jsonb_each(p_headings) union select key from jsonb_each(p_contents) union select 'en' loop
    if r.key <> all (k) then
      raise exception 'Unknown language: %', left(r.key, 20) using errcode = '22023';
    end if;
    if coalesce(btrim(p_headings ->> r.key), '') = '' or coalesce(btrim(p_contents ->> r.key), '') = '' then
      raise exception 'The title and the message are both required (%)', r.key using errcode = '22023';
    end if;
    if length(p_headings ->> r.key) > 100 or length(p_contents ->> r.key) > 500 then
      raise exception 'The title can have 100 characters and the message 500 (%)', r.key using errcode = '22023';
    end if;
  end loop;
  if v_image !~ '^https://' or length(v_image) > 1000 then
    raise exception 'The picture must be an https:// link' using errcode = '22023';
  end if;
  if v_link !~ '^(https://|myapp://)[^[:space:]]+$' or length(v_link) > 1000 then
    raise exception 'The link must start with https:// or myapp://' using errcode = '22023';
  end if;
  if not coalesce(v_languages <@ k, true) then
    raise exception 'Unknown language' using errcode = '22023';
  end if;
  if cardinality(v_people) > 200 then
    raise exception 'Choose at most 200 people' using errcode = '22023';
  end if;
  if v_people is not null and (p_platform is not null or v_languages is not null or p_pro is not null) then
    raise exception 'Choose people, or a group, not both' using errcode = '22023';
  end if;

  if p_id is null then
    insert into public.push_campaigns
      (headings, contents, image, link, link_label, platform, languages, pro, user_ids, created_by)
    values (p_headings, p_contents, v_image, v_link, left(nullif(btrim(p_link_label), ''), 200), p_platform, v_languages,
            p_pro, v_people, auth.uid())
    returning id into v_id;
    return v_id;
  end if;

  update public.push_campaigns
  set headings = p_headings, contents = p_contents, image = v_image, link = v_link,
      link_label = left(nullif(btrim(p_link_label), ''), 200), platform = p_platform, languages = v_languages,
      pro = p_pro, user_ids = v_people, updated_at = now()
  where id = p_id and status = 'draft'
  returning id into v_id;
  if v_id is null then
    raise exception 'Only a draft can be changed' using errcode = '22023';
  end if;
  return v_id;
end;
$$;

-- Sends a draft: now (p_send_at null) or at a time in the next 90 days. A draft can be sent only once.
create function public.admin_send_push_campaign(p_id uuid, p_send_at timestamptz default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public._push_guard();
  if p_send_at < now() - interval '1 minute' then
    raise exception 'That time has already passed' using errcode = '22023';
  end if;
  if p_send_at > now() + interval '90 days' then
    raise exception 'Choose a time in the next 90 days' using errcode = '22023';
  end if;
  update public.push_campaigns
  set status = 'scheduled', send_at = coalesce(p_send_at, now()), sent_by = auth.uid(), updated_at = now()
  where id = p_id and status = 'draft';
  if not found then
    raise exception 'This notification was already sent, scheduled or deleted' using errcode = '22023';
  end if;
  perform public.push_campaigns_kick();
end;
$$;

-- Returns false when it is too late: the sender has already started.
create function public.admin_cancel_push_campaign(p_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform public._push_guard();
  update public.push_campaigns set status = 'cancelled', updated_at = now() where id = p_id and status = 'scheduled';
  return found;
end;
$$;

create function public.admin_delete_push_draft(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public._push_guard();
  delete from public.push_campaigns where id = p_id and status = 'draft';
  if not found then
    raise exception 'Only a draft can be deleted' using errcode = '22023';
  end if;
end;
$$;

create function public.admin_list_push_campaigns(
  p_status text default null, p_id uuid default null, p_limit integer default 25, p_offset integer default 0
) returns table (
  id uuid, headings jsonb, contents jsonb, image text, link text, link_label text, platform text, languages text[],
  pro boolean, user_ids uuid[], people jsonb, status text, send_at timestamptz, sent_at timestamptz, created_at timestamptz,
  author_id uuid, author_name text, sent integer, failed integer, opened integer, error text, total_count bigint
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public._admin_guard();
  return query
    select c.id, c.headings, c.contents, c.image, c.link, c.link_label, c.platform, c.languages, c.pro, c.user_ids,
           (select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.display_name) order by p.display_name)
              from public.user_profiles p where p.id = any (c.user_ids)),
           c.status, c.send_at, c.sent_at, c.created_at, a.id, a.display_name,
           c.sent + c.own_sent, c.failed + c.own_failed, c.opened, c.error, count(*) over ()
    from public.push_campaigns c
    left join public.user_profiles a on a.id = coalesce(c.sent_by, c.created_by)
    where (p_status is null or c.status = p_status) and (p_id is null or c.id = p_id)
    order by coalesce(c.sent_at, c.send_at, c.created_at) desc, c.id
    limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0);
end;
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'admin_save_push_campaign(uuid, jsonb, jsonb, text, text, text, text, text[], boolean, uuid[])',
    'admin_send_push_campaign(uuid, timestamptz)', 'admin_cancel_push_campaign(uuid)', 'admin_delete_push_draft(uuid)',
    'admin_list_push_campaigns(text, uuid, integer, integer)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- ---------------------------------------------------------------------------------------------------------------
-- what the sender calls
-- ---------------------------------------------------------------------------------------------------------------

-- Phones on our own list that match. Used for the number on the confirm screen.
create function public.count_push_devices(p_platform text, p_languages text[], p_pro boolean, p_user_ids uuid[]) returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::integer from public.push_devices d
  where public.push_device_matches(d, p_platform, p_languages, p_pro, p_user_ids)
$$;
revoke all on function public.count_push_devices(text, text[], boolean, uuid[]) from public, anon, authenticated;
grant execute on function public.count_push_devices(text, text[], boolean, uuid[]) to service_role;

-- Takes the next due notification. One that the sender started but never finished is handed out again after 5
-- minutes, at most 3 times; the sender always uses the same id for it, so phones do not get it twice.
-- One that is more than an hour late is not sent at all: it could be the middle of the night by then.
create function public.claim_push_campaign() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  c public.push_campaigns;
begin
  update public.push_campaigns
  set status = 'failed', updated_at = now(),
      error = case when status = 'scheduled' then 'It was more than an hour late, so it was not sent.'
                   else 'The sender stopped 3 times. Some phones may have received it.' end
  where (status = 'scheduled' and send_at < now() - interval '1 hour')
     or (status = 'sending' and attempts >= 3 and claimed_at < now() - interval '5 minutes');

  select * into c from public.push_campaigns
  where (status = 'scheduled' and send_at <= now())
     or (status = 'sending' and claimed_at < now() - interval '5 minutes')
  order by send_at limit 1 for update skip locked;
  if not found then
    return null;
  end if;
  update public.push_campaigns set status = 'sending', claimed_at = now(), attempts = attempts + 1 where id = c.id;
  return to_jsonb(c);
end;
$$;
revoke all on function public.claim_push_campaign() from public, anon, authenticated;
grant execute on function public.claim_push_campaign() to service_role;

-- Starts the sender when a notification is due. Does nothing otherwise, so an idle minute costs no function call.
create function public.push_campaigns_kick() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.push_campaigns
             where (status = 'scheduled' and send_at <= now())
                or (status = 'sending' and claimed_at < now() - interval '5 minutes')) then
    perform net.http_post(
      url := 'https://svmlwnzmheiishkdwafk.functions.supabase.co/send-campaign-push',
      headers := jsonb_build_object('Content-Type', 'application/json',
                                    'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
      body := '{}'::jsonb);
  end if;
end;
$$;
revoke all on function public.push_campaigns_kick() from public, anon, authenticated;

select cron.schedule('push-campaigns', '* * * * *', 'select public.push_campaigns_kick()');
