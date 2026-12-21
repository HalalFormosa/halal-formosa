-- A bell per followed community (owner decision 2026-12-21). Following is not enough to get pushes: the follower
-- chooses "notify me" with the bell. Off by default. Reminders, cancellations and new-event pushes all need it.
-- The app asks for the phone's notification permission when the bell goes on.
-- Replaces claim_event_notifications from 20261221030000.

alter table public.community_follows add column if not exists notify boolean not null default false;

-- Only the follower changes their own bell. (There is no update policy on community_follows on purpose.)
create or replace function public.set_community_notify(p_id uuid, p_on boolean)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rows integer;
begin
  if auth.uid() is null then raise exception 'not_allowed' using errcode = '42501'; end if;
  update public.community_follows set notify = coalesce(p_on, false)
   where community_id = p_id and user_id = auth.uid();
  get diagnostics v_rows = row_count;
  return v_rows > 0;   -- false when the user does not follow this community
end;
$$;
revoke all on function public.set_community_notify(uuid, boolean) from public, anon;
grant execute on function public.set_community_notify(uuid, boolean) to authenticated;

create or replace function public.claim_event_notifications(p_dry boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_day    jsonb;
  v_2h     jsonb;
  v_cancel jsonb;
  v_new    jsonb := '[]'::jsonb;
  ev       record;
  v_limit  integer;
  v_sent   integer;
  v_rows   jsonb;
  v_run    jsonb := '{}'::jsonb;   -- dry run only: announcements counted so far in this call, per community
begin
  -- 1 day before ---------------------------------------------------------------------------------------------
  select coalesce(jsonb_agg(x), '[]'::jsonb) into v_day from (
    select 'day' as kind, r.event_id, r.user_id, e.title, e.starts_at, e.venue_text, c.name as community_name, c.slug as community_slug
      from public.event_rsvps r
      join public.events e on e.id = r.event_id and e.status = 'approved'
      join public.communities c on c.id = e.community_id and c.status = 'verified'
     where r.remind_day and r.reminded_day_at is null
       and e.starts_at >  now() + interval '2 hours'
       and e.starts_at <= now() + interval '24 hours'
       and r.created_at < e.starts_at - interval '22 hours'
       and exists (select 1 from public.community_follows f where f.community_id = e.community_id and f.user_id = r.user_id and f.notify)
       for update of r skip locked
  ) x;
  if not p_dry then
    update public.event_rsvps r set reminded_day_at = now()
     where (r.event_id, r.user_id) in (select (j->>'event_id')::uuid, (j->>'user_id')::uuid from jsonb_array_elements(v_day) j);
  end if;

  -- 2 hours before -------------------------------------------------------------------------------------------
  select coalesce(jsonb_agg(x), '[]'::jsonb) into v_2h from (
    select '2h' as kind, r.event_id, r.user_id, e.title, e.starts_at, e.venue_text, c.name as community_name, c.slug as community_slug
      from public.event_rsvps r
      join public.events e on e.id = r.event_id and e.status = 'approved'
      join public.communities c on c.id = e.community_id and c.status = 'verified'
     where r.remind_2h and r.reminded_2h_at is null
       and e.starts_at >  now()
       and e.starts_at <= now() + interval '2 hours'
       and exists (select 1 from public.community_follows f where f.community_id = e.community_id and f.user_id = r.user_id and f.notify)
       for update of r skip locked
  ) x;
  if not p_dry then
    update public.event_rsvps r set reminded_2h_at = now(), reminded_day_at = coalesce(reminded_day_at, now())
     where (r.event_id, r.user_id) in (select (j->>'event_id')::uuid, (j->>'user_id')::uuid from jsonb_array_elements(v_2h) j);
  end if;

  -- cancellations --------------------------------------------------------------------------------------------
  select coalesce(jsonb_agg(x), '[]'::jsonb) into v_cancel from (
    select 'cancel' as kind, r.event_id, r.user_id, e.title, e.starts_at, e.venue_text, c.name as community_name, c.slug as community_slug
      from public.events e
      join public.communities c on c.id = e.community_id
      join public.event_rsvps r on r.event_id = e.id
     where e.status = 'cancelled' and e.cancel_notified_at is null
       and e.cancelled_at > now() - interval '3 days' and e.starts_at > now()
       and exists (select 1 from public.community_follows f where f.community_id = e.community_id and f.user_id = r.user_id and f.notify)
  ) x;
  if not p_dry then
    -- stamp every cancelled event in the window, also those nobody had RSVPed to
    update public.events set cancel_notified_at = now()
     where status = 'cancelled' and cancel_notified_at is null and cancelled_at > now() - interval '3 days' and starts_at > now();
  end if;

  -- new events from followed communities ---------------------------------------------------------------------
  for ev in
    select e.id, e.community_id, e.series_id, e.title, e.starts_at, e.venue_text, e.audience, c.name as community_name, c.slug as community_slug, c.plan
      from public.events e
      join public.communities c on c.id = e.community_id and c.status = 'verified'
     where e.status = 'approved' and e.announced_at is null
       and e.approved_at > now() - interval '3 days'
       and e.starts_at > now() + interval '1 hour'
     order by e.approved_at
     limit 50
       for update of e skip locked
  loop
    v_limit := coalesce((public.community_limits(ev.plan)->>'announcements_per_month')::integer, 2);
    select count(*) into v_sent from public.events s
     where s.community_id = ev.community_id and s.announced_at > now() - interval '30 days' and not s.announce_skipped;
    if p_dry then v_sent := v_sent + coalesce((v_run->>ev.community_id::text)::integer, 0); end if;

    -- over the monthly limit, or a later occurrence of a weekly series: followers see it in the app, no push
    if v_sent >= v_limit
       or (ev.series_id is not null and exists (select 1 from public.events s where s.series_id = ev.series_id and s.id <> ev.id and s.starts_at < ev.starts_at)) then
      if not p_dry then
        update public.events set announced_at = now(), announce_skipped = true where id = ev.id;
      end if;
      continue;
    end if;

    select coalesce(jsonb_agg(jsonb_build_object(
             'kind', 'new', 'event_id', ev.id, 'user_id', f.user_id, 'title', ev.title, 'starts_at', ev.starts_at,
             'venue_text', ev.venue_text, 'community_name', ev.community_name, 'community_slug', ev.community_slug)), '[]'::jsonb)
      into v_rows
      from public.community_follows f
      left join public.user_profiles p on p.id = f.user_id
     where f.community_id = ev.community_id
       and f.notify
       and not exists (select 1 from public.event_rsvps r where r.event_id = ev.id and r.user_id = f.user_id)
       and not (ev.audience = 'sisters'  and coalesce(p.gender, '') = 'Male')
       and not (ev.audience = 'brothers' and coalesce(p.gender, '') = 'Female');
    v_new := v_new || v_rows;
    if p_dry then v_run := jsonb_set(v_run, array[ev.community_id::text], to_jsonb(coalesce((v_run->>ev.community_id::text)::integer, 0) + 1)); end if;
    if not p_dry then
      update public.events set announced_at = now() where id = ev.id;
    end if;
  end loop;

  return v_day || v_2h || v_cancel || v_new;
end;
$$;
-- Server only: the edge function calls it with the service role.
revoke all on function public.claim_event_notifications(boolean) from public, anon, authenticated;
grant execute on function public.claim_event_notifications(boolean) to service_role;
