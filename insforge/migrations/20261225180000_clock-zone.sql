-- Undo with insforge/undo/clock_zone.sql.
-- The coach reads this person's zone. Inbox start cards learn whether the block still runs.
-- zone_chosen: the person sent a time zone from Settings. zone_seen: the last IANA name their browser reported.
-- One order everywhere: the chosen zone, else the seen one, else UTC and "not known".

alter table public.user_preferences add column zone_chosen boolean not null default false;
-- Rows from before this mark: a zone other than UTC was typed or confirmed by someone.
update public.user_preferences set zone_chosen = true where deleted_at is null and time_zone <> 'UTC';

-- Not in user_preferences: a new account has no row there, and making one would change its calendar and defaults.
-- Only flow_reach writes it, for the owner of the request. No event is published for it.
create table public.zone_seen (
  user_id uuid primary key references auth.users(id) on delete cascade,
  zone text not null,
  seen_at bigint not null
);
alter table public.zone_seen enable row level security;
revoke all on public.zone_seen from public, anon, authenticated;

-- Chosen exactly when time_zone is sent. Without a default an insert that leaves it out arrives here as null.
-- Then the row takes the seen zone, so saving a theme never moves the calendar to UTC.
-- Definer: the person's own session may not read zone_seen. It reads only the row of the owner being written,
-- and the insert policy refuses any other owner.
alter table public.user_preferences alter column time_zone drop default;
create function public.mark_zone_chosen()
returns trigger
language plpgsql security definer
set search_path = pg_catalog, pg_temp
as $$
begin
  new.zone_chosen := new.time_zone is not null;
  if tg_op = 'INSERT' and new.time_zone is null then
    new.time_zone := coalesce((select s.zone from public.zone_seen s where s.user_id = new.user_id), 'UTC');
  end if;
  return new;
end;
$$;
revoke execute on function public.mark_zone_chosen() from public, anon, authenticated;

-- Runs before user_preferences_reject_unknown_time_zone (by name), which still checks the result.
create trigger user_preferences_mark_zone_chosen
  before insert or update of time_zone on public.user_preferences
  for each row execute function public.mark_zone_chosen();

create function public.clock_zone(u uuid) returns jsonb
language sql stable set search_path = pg_catalog, pg_temp as $$
  select jsonb_build_object('saved', p.user_id is not null, 'timeZone', p.time_zone,
    'chosen', coalesce(p.zone_chosen, false), 'seenTimeZone', s.zone)
  from (select u as id) me
  left join public.user_preferences p on p.user_id = me.id and p.deleted_at is null
  left join public.zone_seen s on s.user_id = me.id
$$;
revoke execute on function public.clock_zone(uuid) from public, anon, authenticated;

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
        'timeZone', coalesce(z.zone, 'UTC'),
        'zoneKnown', z.zone is not null
      ) order by n), '[]')) into reply
    from jsonb_array_elements(reply->'work') with ordinality as work(item, n)
    cross join lateral (
      select case when (c->>'chosen')::boolean then c->>'timeZone' else c->>'seenTimeZone' end as zone
      from public.clock_zone((item->>'owner')::uuid) c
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
  incoming text := a->>'timeZone';
  known boolean;
begin
  if u is null then raise insufficient_privilege; end if;
  -- The zero id is the server itself, not a person: the base function refuses these two for it.
  if op in ('seen', 'zone') and u <> '00000000-0000-0000-0000-000000000000' then
    if op = 'zone' then return public.clock_zone(u); end if;
    known := incoming is not null
      and incoming !~ '^[+-]'
      and incoming !~* '^(UTC|GMT)[+-]'
      and exists (select from pg_catalog.pg_timezone_names where name = incoming);
    if known then
      insert into public.zone_seen as s (user_id, zone, seen_at) values (u, incoming, public.reach_ms(clock_timestamp()))
        on conflict (user_id) do update set zone = excluded.zone, seen_at = excluded.seen_at;
    end if;
    return public.clock_zone(u) || jsonb_build_object('accepted', known);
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
