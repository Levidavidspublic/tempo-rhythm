-- Undo with insforge/undo/clock_zone.sql.
-- The coach reads this person's saved zone. Inbox start cards learn whether the block still runs.

create function public.flow_clock(u uuid, op text, a jsonb) returns jsonb
language plpgsql stable set search_path = pg_catalog, pg_temp as $$
declare
  z text;
  found boolean := false;
begin
  if u is null then raise insufficient_privilege; end if;
  if op is distinct from 'zone' then return jsonb_build_object('error','validation'); end if;
  select p.time_zone, true into z, found
    from public.user_preferences p
    where p.user_id = u and p.deleted_at is null;
  return jsonb_build_object('saved', found, 'timeZone', z);
end $$;
revoke execute on function public.flow_clock(uuid,text,jsonb) from public, anon, authenticated;

alter function public.flow_jobs(uuid,text,jsonb) rename to jobs_clock_base;
create function public.flow_jobs(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  reply jsonb := public.jobs_clock_base(u, op, a);
begin
  if reply ? 'error' then return reply; end if;
  if op = '_claim' then
    select jsonb_build_object('work', coalesce(jsonb_agg(
      item || jsonb_build_object('timeZone', (
        select p.time_zone from public.user_preferences p
        where p.user_id = (item->>'owner')::uuid and p.deleted_at is null
      )) order by n), '[]')) into reply
    from jsonb_array_elements(reply->'work') with ordinality as work(item, n);
  end if;
  return reply;
end $$;
revoke execute on function public.flow_jobs(uuid,text,jsonb) from public, anon, authenticated;

alter function public.flow_reach(uuid,text,jsonb) rename to reach_clock_base;
create function public.flow_reach(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  reply jsonb := public.reach_clock_base(u, op, a);
  items jsonb := '[]';
  item jsonb;
  extra jsonb;
  bid uuid;
  due bigint;
begin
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
