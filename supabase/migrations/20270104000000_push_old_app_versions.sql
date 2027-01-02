-- Applied 2027-01-02. Lets send-push reach phones whose app still has OneSignal inside (docs/plans/push-without-onesignal.md, Phase 4).
-- Those phones come from OneSignal's list and have no app_version until the app itself registers them.
-- Load OneSignal's list only after this and the matching send-push are live. Until PUSH_PROVIDER is 'own' these phones are skipped.

-- As before, and each phone says whether it is such an old one.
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

  select coalesce(jsonb_agg(jsonb_build_object('token', d.token, 'platform', d.platform, 'locale', d.locale, 'old', d.old)), '[]'),
         count(*), max(d.token)
  into devices, n, v_last
  from (
    select p.token, p.platform, p.locale, p.app_version is null as old from public.push_devices p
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
