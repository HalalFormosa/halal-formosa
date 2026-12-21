create or replace function public.admin_set_event_cover(p_event_ids uuid[], p_cover_path text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_wanted integer := coalesce(cardinality(p_event_ids), 0);
  v_count  integer;
begin
  if not public.is_admin() then raise exception 'not_allowed'; end if;
  if v_wanted < 1 or v_wanted > 53 then raise exception 'event_not_found'; end if;

  -- a cover lives in its own community's folder, the same rule save_event applies
  if p_cover_path is not null and (char_length(p_cover_path) > 300 or exists (
       select 1 from public.events
        where id = any (p_event_ids) and p_cover_path not like community_id::text || '/%')) then
    raise exception 'invalid_cover_path';
  end if;

  update public.events set cover_path = p_cover_path
   where id = any (p_event_ids) and status not in ('cancelled', 'hidden');
  get diagnostics v_count = row_count;
  -- all the weeks or none: raising rolls the update back
  if v_count <> v_wanted then raise exception 'event_not_found'; end if;
  return v_count;
end;
$$;
revoke all on function public.admin_set_event_cover(uuid[], text) from public, anon;
grant execute on function public.admin_set_event_cover(uuid[], text) to authenticated;
