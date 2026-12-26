-- Nationality breakdown for business owners, with a 5-person minimum.
-- 1) get_offer_report: claimed and redeemed by nationality, per offer (Silver and Gold).
-- 2) get_business_analytics: the Insights audience list gets the same minimum.

-- {"ID":16,"TW":3,"":13} ("" = not stated) -> which groups are large enough to name.
create or replace function public.group_nationalities(p_counts jsonb, p_min integer default 5)
returns jsonb
language plpgsql immutable
set search_path to 'public'
as $$
declare
  v_shown jsonb;
  v_total int;
  v_other int;
  v_drop text;
begin
  select coalesce(sum(value::int), 0),
         coalesce(jsonb_object_agg(key, value::int) filter (where value::int >= p_min), '{}'::jsonb)
    into v_total, v_shown
    from jsonb_each_text(p_counts);
  loop
    v_other := v_total - (select coalesce(sum(value::int), 0) from jsonb_each_text(v_shown));
    exit when v_other = 0 or v_other >= p_min or v_shown = '{}'::jsonb;
    -- a small remainder could point at individuals: hide the next smallest group with it
    select key into v_drop from jsonb_each_text(v_shown) order by value::int, key desc limit 1;
    v_shown := v_shown - v_drop;
  end loop;
  if (v_shown - '') = '{}'::jsonb then
    return jsonb_build_object('enough', false, 'groups', '[]'::jsonb, 'other', 0, 'not_stated', 0);
  end if;
  return jsonb_build_object(
    'enough', true,
    'groups', (select jsonb_agg(jsonb_build_object('code', key, 'count', value::int) order by value::int desc, key)
                 from jsonb_each_text(v_shown - '')),
    'other', v_other,
    'not_stated', coalesce((v_shown ->> '')::int, 0));
end;
$$;
revoke all on function public.group_nationalities(jsonb, integer) from public, anon, authenticated;

create or replace function public.get_offer_report(p_location_id integer, p_days integer default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_days integer := greatest(least(coalesce(p_days, 30), 365), 1);
  v_since timestamptz := now() - make_interval(days => v_days);
  v_result jsonb;
  v_level text;
  v_audience boolean;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if not (public.is_admin() or exists (
        select 1 from public.location_owners lo
         where lo.location_id = p_location_id and lo.user_id = auth.uid())) then
    raise exception 'not_allowed';
  end if;

  -- The nationality breakdown follows the Insights audience list: Silver and Gold.
  select (value::jsonb) -> coalesce((select tier from public.location_plans where location_id = p_location_id), 'free') ->> 'analytics'
    into v_level from public.app_config where key = 'business_plan_features';
  v_audience := coalesce(v_level, 'basic') in ('advanced', 'pro');

  select coalesce(jsonb_agg(x order by x->>'title'), '[]'::jsonb) into v_result
  from (
    select jsonb_build_object(
      'offer_id', o.id,
      'title', o.title,
      'code_prefix', o.code_prefix,
      'is_active', o.is_active,
      'days', v_days,
      'audience_locked', not v_audience,
      -- Always all time and one count per person, so two date ranges can't be compared to single someone out.
      'audience', case when v_audience then jsonb_build_object(
        'claimed', public.group_nationalities((
          select coalesce(jsonb_object_agg(n, c), '{}'::jsonb) from (
            select coalesce(up.nationality, '') as n, count(distinct oc.user_id) as c
              from public.offer_codes oc left join public.user_profiles up on up.id = oc.user_id
             where oc.offer_id = o.id group by 1) g)),
        'redeemed', public.group_nationalities((
          select coalesce(jsonb_object_agg(n, c), '{}'::jsonb) from (
            select coalesce(up.nationality, '') as n, count(distinct oc.user_id) as c
              from public.offer_codes oc left join public.user_profiles up on up.id = oc.user_id
             where oc.offer_id = o.id and oc.redeemed_at is not null group by 1) g))
      ) end,
      'issued',   (select count(*) from public.offer_codes c where c.offer_id = o.id and c.issued_at >= v_since),
      'people',   (select count(distinct c.user_id) from public.offer_codes c where c.offer_id = o.id and c.issued_at >= v_since),
      'redeemed', (select count(*) from public.offer_codes c where c.offer_id = o.id and c.redeemed_at >= v_since),
      'open',     (select count(*) from public.offer_codes c where c.offer_id = o.id and c.redeemed_at is null and c.expires_at > now()),
      'expired',  (select count(*) from public.offer_codes c where c.offer_id = o.id and c.redeemed_at is null and c.expires_at <= now()),
      'voided',   (select count(*) from public.offer_code_voids v where v.offer_id = o.id and v.voided_at >= v_since),
      'followed', jsonb_build_object(
        'instagram', (select count(*) from public.offer_follow_taps t where t.offer_id = o.id and t.platform = 'instagram' and t.tapped_at >= v_since),
        'tiktok',    (select count(*) from public.offer_follow_taps t where t.offer_id = o.id and t.platform = 'tiktok' and t.tapped_at >= v_since),
        'facebook',  (select count(*) from public.offer_follow_taps t where t.offer_id = o.id and t.platform = 'facebook' and t.tapped_at >= v_since)
      ),
      'last_redeemed_at', (select max(c.redeemed_at) from public.offer_codes c where c.offer_id = o.id),
      'series', (
        select coalesce(jsonb_agg(jsonb_build_object('date', d.day, 'issued', d.i, 'redeemed', d.r) order by d.day), '[]'::jsonb)
        from (
          select g.day::date as day,
                 (select count(*) from public.offer_codes c where c.offer_id = o.id and (c.issued_at at time zone 'Asia/Taipei')::date = g.day::date) as i,
                 (select count(*) from public.offer_codes c where c.offer_id = o.id and (c.redeemed_at at time zone 'Asia/Taipei')::date = g.day::date) as r
            from generate_series(((now() at time zone 'Asia/Taipei')::date - (least(v_days, 30) - 1)),
                                 (now() at time zone 'Asia/Taipei')::date, interval '1 day') as g(day)
        ) d
      )
    ) as x
    from public.location_offers o
    where o.location_id = p_location_id
  ) s;

  return v_result;
end;
$$;

CREATE OR REPLACE FUNCTION public.get_business_analytics(p_location_id integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
declare
  v_tier text; v_level text; v_features jsonb;
  v_since timestamptz := now() - interval '30 days';
  v_eid text := p_location_id::text;
  v_type int;
  v_result jsonb; v_intents jsonb; v_nat jsonb; v_gender jsonb; v_dow jsonb; v_hod jsonb; v_ts jsonb;
  v_impr int; v_opens int; v_actions int; v_terms jsonb;
  v_my_opens int; v_cat_total int; v_cat_avg numeric; v_beat int;
begin
  if not (public.is_location_manager(p_location_id) or public.is_admin()) then
    raise exception 'Not authorized for this location';
  end if;

  select coalesce(tier,'free') into v_tier from public.location_plans where location_id = p_location_id;
  v_tier := coalesce(v_tier,'free');
  select (value::jsonb) -> v_tier into v_features from public.app_config where key='business_plan_features';
  v_level := coalesce(v_features->>'analytics','basic');

  -- BASIC (all)
  v_result := jsonb_build_object(
    'level', v_level,
    'total_views',       (select coalesce(view_count,0) from public.locations where id=p_location_id),
    'detail_opens_30d',  (select count(*) from public.activity_log where entity_type='place' and entity_id=v_eid and activity_type='explore_place_detail_view' and created_at>=v_since),
    'unique_viewers_30d',(select count(distinct user_id) from public.activity_log where entity_type='place' and entity_id=v_eid and activity_type='explore_place_detail_view' and created_at>=v_since and user_id is not null),
    'card_clicks_30d',   (select count(*) from public.activity_log where entity_type='place' and entity_id=v_eid and activity_type='explore_place_card_click' and created_at>=v_since),
    'marker_clicks_30d', (select count(*) from public.activity_log where entity_type='place' and entity_id=v_eid and activity_type='explore_marker_click' and created_at>=v_since)
  );

  -- STANDARD+
  if v_level in ('standard','advanced','pro') then
    select jsonb_build_object(
      'directions', count(*) filter (where activity_type in ('explore_detail_open_maps','explore_navigate_click')),
      'call',       count(*) filter (where activity_type='explore_detail_call'),
      'instagram',  count(*) filter (where activity_type='explore_detail_instagram'),
      'foodpanda',  count(*) filter (where activity_type='explore_detail_foodpanda'),
      'ubereats',   count(*) filter (where activity_type='explore_detail_ubereats'),
      'share',      count(*) filter (where activity_type in ('explore_share_place','explore_detail_share')),
      'photo_views',count(*) filter (where activity_type='explore_detail_open_image')
    ) into v_intents
    from public.activity_log where entity_type='place' and entity_id=v_eid and created_at>=v_since;
    v_result := v_result || jsonb_build_object(
      'saves', (select count(*) from public.saved_locations where location_id=p_location_id),
      'intents', v_intents
    );
  end if;

  -- ADVANCED+ : audience + peaks + trend
  if v_level in ('advanced','pro') then
    -- only groups of 5 or more are named (group_nationalities)
    select public.group_nationalities(coalesce(jsonb_object_agg(nationality, c), '{}'::jsonb)) into v_nat
    from (select up.nationality, count(distinct al.user_id) c
          from public.activity_log al join public.user_profiles up on up.id=al.user_id
          where al.entity_type='place' and al.entity_id=v_eid and coalesce(up.nationality,'') <> '' group by up.nationality) s;
    select coalesce(jsonb_agg(jsonb_build_object('gender', gender, 'count', c) order by c desc), '[]'::jsonb) into v_gender
    from (select up.gender, count(distinct al.user_id) c
          from public.activity_log al join public.user_profiles up on up.id=al.user_id
          where al.entity_type='place' and al.entity_id=v_eid and up.gender is not null group by up.gender) s;
    select coalesce(jsonb_object_agg(dow, c), '{}'::jsonb) into v_dow from (
      select extract(dow from created_at at time zone 'Asia/Taipei')::int dow, count(*) c
      from public.activity_log where entity_type='place' and entity_id=v_eid and created_at>=v_since group by 1) s;
    select coalesce(jsonb_object_agg(hod, c), '{}'::jsonb) into v_hod from (
      select extract(hour from created_at at time zone 'Asia/Taipei')::int hod, count(*) c
      from public.activity_log where entity_type='place' and entity_id=v_eid and created_at>=v_since group by 1) s;
    select coalesce(jsonb_agg(jsonb_build_object('date', d, 'count', c) order by d), '[]'::jsonb) into v_ts from (
      select (created_at at time zone 'Asia/Taipei')::date d, count(*) c
      from public.activity_log where entity_type='place' and entity_id=v_eid and activity_type='explore_place_detail_view' and created_at>=v_since group by 1) s;
    v_result := v_result || jsonb_build_object('nationalities', v_nat->'groups', 'nationalities_other', v_nat->'other', 'gender', v_gender, 'peak_dow', v_dow, 'peak_hour', v_hod, 'timeseries', v_ts);
  end if;

  -- PRO (Gold) : funnel + benchmarking + search terms + visit & review counts
  if v_level = 'pro' then
    v_impr := (select count(*) from public.activity_log where entity_type='place' and entity_id=v_eid and activity_type='explore_place_impression' and created_at>=v_since);
    v_opens := (v_result->>'detail_opens_30d')::int;
    v_actions := coalesce((v_intents->>'directions')::int,0) + coalesce((v_intents->>'call')::int,0)
               + coalesce((v_intents->>'instagram')::int,0) + coalesce((v_intents->>'foodpanda')::int,0)
               + coalesce((v_intents->>'ubereats')::int,0) + coalesce((v_intents->>'share')::int,0);
    v_result := v_result || jsonb_build_object(
      'funnel', jsonb_build_object(
        'impressions', v_impr, 'opens', v_opens, 'actions', v_actions,
        'open_rate',   case when v_impr>0 then round(100.0*v_opens/v_impr,1) else 0 end,
        'action_rate', case when v_opens>0 then round(100.0*v_actions/v_opens,1) else 0 end
      ),
      'total_visits_30d', (select count(*) from public.location_visits where location_id=p_location_id and dwell_confirmed=true and last_seen_at>=v_since),
      'total_reviews_30d', (select count(*) from public.location_reviews where location_id=p_location_id and created_at>=v_since)
    );

    -- top search terms you appear in (30d)
    select coalesce(jsonb_agg(jsonb_build_object('q', q, 'count', c) order by c desc), '[]'::jsonb) into v_terms
    from (
      select activity_detail->>'q' q, count(*) c
      from public.activity_log
      where entity_type='place' and entity_id=v_eid and activity_type='explore_place_impression'
        and coalesce(activity_detail->>'q','') <> '' and created_at>=v_since
      group by 1 order by c desc limit 8
    ) s;
    v_result := v_result || jsonb_build_object('search_terms', v_terms);

    -- benchmarking vs same category (by 30d detail opens)
    select type_id into v_type from public.locations where id=p_location_id;
    if v_type is not null then
      with cat as (select id from public.locations where type_id=v_type and approved and not is_archived),
      opens as (
        select c.id lid, coalesce(o.c,0) c from cat c
        left join (
          select entity_id::int lid, count(*) c from public.activity_log
          where entity_type='place' and activity_type='explore_place_detail_view' and created_at>=v_since and entity_id ~ '^[0-9]+$'
          group by 1
        ) o on o.lid=c.id
      )
      select
        (select c from opens where lid=p_location_id),
        (select count(*) from cat),
        (select round(avg(c)::numeric,1) from opens),
        (select count(*) from opens where c < (select c from opens where lid=p_location_id))
      into v_my_opens, v_cat_total, v_cat_avg, v_beat;

      v_result := v_result || jsonb_build_object('benchmark', jsonb_build_object(
        'category', (select name from public.location_types where id=v_type),
        'my_opens_30d', coalesce(v_my_opens,0),
        'category_total', coalesce(v_cat_total,0),
        'category_avg_30d', coalesce(v_cat_avg,0),
        'percentile', case when coalesce(v_cat_total,0)>0 then round(100.0*coalesce(v_beat,0)/v_cat_total)::int else 0 end,
        'rank', coalesce(v_cat_total,0) - coalesce(v_beat,0)
      ));
    end if;
  end if;

  return v_result;
end;
$function$;
