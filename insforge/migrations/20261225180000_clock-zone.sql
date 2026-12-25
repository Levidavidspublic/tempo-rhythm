-- Undo with insforge/undo/clock_zone.sql.
-- The coach reads this person's saved zone. Inbox start cards learn whether the block still runs.
-- zone_chosen: the person saved a time zone in Settings. seen_time_zone: last real IANA name the browser sent.

alter table public.user_preferences
  add column if not exists zone_chosen boolean not null default false,
  add column if not exists seen_time_zone text;

update public.user_preferences
  set zone_chosen = (time_zone is distinct from 'UTC')
  where deleted_at is null;

create function public.mark_zone_chosen()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
begin
  if tg_op = 'INSERT' then
    new.zone_chosen := (new.time_zone is distinct from 'UTC');
  else
    -- Preferences always sends time_zone. An update of that column is a Settings save, including UTC over UTC.
    new.zone_chosen := true;
  end if;
  return new;
end;
$$;
revoke execute on function public.mark_zone_chosen() from public, anon, authenticated;

create trigger user_preferences_mark_zone_chosen
  before insert or update of time_zone on public.user_preferences
  for each row execute function public.mark_zone_chosen();

alter function public.flow_jobs(uuid,text,jsonb) rename to jobs_clock_base;
create function public.flow_jobs(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  reply jsonb := public.jobs_clock_base(u, op, a);
begin
  if reply ? 'error' then return reply; end if;
  if op = '_claim' then
    select jsonb_build_object('work', coalesce(jsonb_agg(
      item || jsonb_build_object(
        'timeZone', z.zone,
        'zoneKnown', z.known
      ) order by n), '[]')) into reply
    from jsonb_array_elements(reply->'work') with ordinality as work(item, n)
    cross join lateral (
      select
        case
          when p.zone_chosen and p.time_zone is not null then p.time_zone
          when p.seen_time_zone is not null then p.seen_time_zone
          when p.time_zone is not null and p.time_zone is distinct from 'UTC' then p.time_zone
          else 'UTC'
        end as zone,
        case
          when p.zone_chosen and p.time_zone is not null then true
          when p.seen_time_zone is not null then true
          when p.time_zone is not null and p.time_zone is distinct from 'UTC' then true
          else false
        end as known
      from (select 1) as _
      left join public.user_preferences p
        on p.user_id = (item->>'owner')::uuid and p.deleted_at is null
    ) z;
  end if;
  return reply;
end $$;
revoke execute on function public.flow_jobs(uuid,text,jsonb) from public, anon, authenticated;

alter function public.flow_reach(uuid,text,jsonb) rename to reach_clock_base;
create function public.flow_reach(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  reply jsonb;
  items jsonb := '[]';
  item jsonb;
  extra jsonb;
  bid uuid;
  due bigint;
  z text;
  chosen boolean := false;
  seen text;
  found boolean := false;
  incoming text;
begin
  if u is null then raise insufficient_privilege; end if;
  if op = 'seen' then
    incoming := a->>'timeZone';
    if incoming is not null
      and incoming !~ '^[+-]'
      and incoming !~* '^(UTC|GMT)[+-]'
      and exists (select from pg_catalog.pg_timezone_names where name = incoming) then
      update public.user_preferences
        set seen_time_zone = incoming
        where user_id = u and deleted_at is null
          and seen_time_zone is distinct from incoming;
    end if;
    op := 'zone';
  end if;
  if op = 'zone' then
    select p.time_zone, p.zone_chosen, p.seen_time_zone, true
      into z, chosen, seen, found
      from public.user_preferences p
      where p.user_id = u and p.deleted_at is null;
    return jsonb_build_object(
      'saved', found,
      'timeZone', z,
      'chosen', coalesce(chosen, false),
      'seenTimeZone', seen
    );
  end if;
  reply := public.reach_clock_base(u, op, a);
  if op is distinct from 'inbox' or reply ? 'error' then return reply; end if;
  for item in select value from jsonb_array_elements(coalesce(reply->'items','[]')) loop
    extra := item;
    if item->>'kind' = 'start' then
      begin
        bid := null;
        due := null;
        select split_part(o.once_key, ':', 2)::uuid, split_part(o.once_key, ':', 3)::bigint
          into bid, due
          from public.coach_outreach o
          where o.id = (item->>'id')::uuid and o.user_id = u and o.kind = 'start'
            and o.once_key ~ '^start:[0-9a-f-]{36}:[0-9]+$';
        if bid is not null then
          extra := item || coalesce((
            select jsonb_build_object(
              'endsAtMs', b.ends_at_ms,
              'startsAtMs', b.starts_at_ms,
              'startDueMs', due,
              'blockStatus', b.status,
              'blockGone', b.deleted_at is not null
            )
            from public.time_blocks b
            where b.user_id = u and b.id = bid
          ), jsonb_build_object('blockGone', true, 'startDueMs', due));
        end if;
      exception when invalid_text_representation then
        extra := item;
      end;
    end if;
    items := items || jsonb_build_array(extra);
  end loop;
  return jsonb_build_object('items', items);
end $$;
revoke execute on function public.flow_reach(uuid,text,jsonb) from public, anon, authenticated;
