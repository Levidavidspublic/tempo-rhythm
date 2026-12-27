-- Undo: insforge/undo/20261230110000_week.sql
-- The latest accepted week only. Drafts never enter this table.
create table public.week_acceptances (
  user_id uuid primary key references auth.users(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  first_day date not null,
  plan jsonb not null,
  stamp bigint not null,
  blocks uuid[] not null,
  events uuid[] not null,
  previous jsonb not null,
  undone_at bigint
);
alter table public.week_acceptances enable row level security;
revoke all on public.week_acceptances from public, anon, authenticated;

create function public.flow_week(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  zone text;
  d date;
  lo bigint;
  hi bigint;
  stamp_ms bigint := floor(extract(epoch from clock_timestamp())*1000);
  snapshot jsonb;
  accepted public.week_acceptances%rowtype;
  item jsonb;
  start_ms bigint;
  end_ms bigint;
  wall timestamp;
  task public.tasks%rowtype;
  prior jsonb := '[]';
  block_ids uuid[] := '{}';
  event_ids uuid[] := '{}';
  new_id uuid;
begin
  if u is null then raise insufficient_privilege; end if;
  if op in ('accept','undo') then
    perform pg_advisory_xact_lock(hashtextextended('week:'||u,0));
  end if;
  select * into accepted from public.week_acceptances where user_id=u and undone_at is null;
  if op='undo' then
    if accepted.id is null or accepted.id is distinct from (a->>'id')::uuid then
      return '{"error":"stale"}';
    end if;
    -- Any intervening edit rolls back the entire undo, including earlier rows.
    update public.time_blocks set deleted_at=stamp_ms,updated_at=stamp_ms
      where user_id=u and id=any(accepted.blocks) and updated_at=accepted.stamp and deleted_at is null;
    if (select count(*) from public.time_blocks where user_id=u and id=any(accepted.blocks)
        and deleted_at=stamp_ms and updated_at=stamp_ms) <> cardinality(accepted.blocks) then raise serialization_failure; end if;
    update public.calendar_events set deleted_at=stamp_ms,updated_at=stamp_ms
      where user_id=u and id=any(accepted.events) and updated_at=accepted.stamp and deleted_at is null;
    if (select count(*) from public.calendar_events where user_id=u and id=any(accepted.events)
        and deleted_at=stamp_ms and updated_at=stamp_ms) <> cardinality(accepted.events) then raise serialization_failure; end if;
    for item in select value from jsonb_array_elements(accepted.previous) loop
      update public.tasks set status=item->>'status',do_on=(item->>'day')::date,updated_at=greatest(stamp_ms,updated_at+1)
        where user_id=u and id=(item->>'id')::uuid and updated_at=(item->>'version')::bigint and deleted_at is null;
      if not found then raise serialization_failure; end if;
    end loop;
    update public.week_acceptances set undone_at=stamp_ms where user_id=u;
    return '{"ok":true}';
  end if;
  select coalesce((select time_zone from public.user_preferences where user_id=u and deleted_at is null),
    (select name from pg_timezone_names where name=a->>'browserZone'),'UTC') into zone;
  d := (now() at time zone zone)::date+1;
  if a->>'first' is not null then
    if (a->>'first')::date not between d-6 and d then return '{"error":"stale"}'; end if;
    d := (a->>'first')::date;
  end if;
  lo := extract(epoch from (d::timestamp at time zone zone))*1000;
  hi := extract(epoch from ((d+7)::timestamp at time zone zone))*1000;
  if op='open' then
    return jsonb_build_object('first',d,'zone',zone,
      'saved',case when accepted.first_day+7>d then jsonb_build_object('id',accepted.id,'plan',accepted.plan) end,
      'lightFrom',(select min(local_date) from public.day_plans where user_id=u and deleted_at is null
        and local_date between d-1 and d+6 and (mode='small' or mood<=2)),
      'busy',coalesce((select jsonb_agg(to_jsonb(b) order by b.start,b.title,b."end") from (
        select title,coalesce(starts_at_ms,(extract(epoch from (start_date::timestamp at time zone zone))*1000)::bigint) as start,
          coalesce(ends_at_ms,starts_at_ms+1800000,(extract(epoch from (end_date::timestamp at time zone zone))*1000)::bigint) as "end",
          false as task from public.calendar_events where user_id=u and deleted_at is null
          and ((start_date<d+7 and end_date>d) or (starts_at_ms<hi and coalesce(ends_at_ms,starts_at_ms+1800000)>lo))
        union all
        select title,starts_at_ms,ends_at_ms,kind='task' or task_id is not null from public.time_blocks
          where user_id=u and deleted_at is null and status<>'skipped' and starts_at_ms<hi and ends_at_ms>lo
      ) b),'[]'),
      'tasks',coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'title',t.title,'minutes',coalesce(t.time_estimate,30),
        'reason',case
          when t.priority='high' then 'You marked this as important.'
          when t.due_on is not null or t.due_at is not null then 'You gave this a deadline.'
          when t.status='in_progress' then 'You already made a start.'
          when length(t.title)>=5 and exists(select from public.memories m where m.user_id=u and m.room_id is null
            and m.deleted_at is null and strpos(lower(m.content),lower(t.title))>0
            and not exists(select from public.self_items i where i.ref=m.id and i.kind='memory' and i.hidden))
            then 'You also mentioned this in a saved memory.'
          else 'You chose this for the week.' end)
        order by t.priority='high' desc,t.due_on,t.due_at,t.status='in_progress' desc,t.created_at,t.id)
        from public.tasks t where t.user_id=u and t.deleted_at is null and t.status in ('todo','in_progress')
          and (t.do_on is null or t.do_on<d+7)
          and not exists(select from public.time_blocks b where b.user_id=u and b.task_id=t.id and b.deleted_at is null
            and b.status<>'skipped' and b.starts_at_ms<hi and b.ends_at_ms>lo)),'[]'));
  end if;
  if op is distinct from 'accept' then return '{"error":"validation"}'; end if;
  perform 1 from public.tasks where user_id=u and deleted_at is null and status in ('todo','in_progress') for update;
  snapshot := public.flow_week(u,'open',jsonb_build_object('browserZone',zone,'first',d));
  if snapshot is distinct from a->'snapshot' or a->'plan' is distinct from a->'shown' then return '{"error":"stale"}'; end if;
  for item in select value from jsonb_array_elements(a->'plan'->'extra') loop
    insert into public.calendar_events(user_id,title,starts_at_ms,ends_at_ms,created_at,updated_at)
      values(u,item->>'title',(item->>'start')::bigint,(item->>'end')::bigint,stamp_ms,stamp_ms) returning id into new_id;
    event_ids := array_append(event_ids,new_id);
  end loop;
  for item in select value from jsonb_array_elements(a->'plan'->'blocks')
    union all select jsonb_build_object('id',value) from jsonb_array_elements_text(a->'drop') loop
    select * into strict task from public.tasks where user_id=u and id=(item->>'id')::uuid
      and deleted_at is null and status in ('todo','in_progress');
    prior := prior || jsonb_build_object('id',task.id,'status',task.status,'day',task.do_on,
      'version',greatest(stamp_ms,task.updated_at+1));
    if item ? 'start' then
      start_ms := (item->>'start')::bigint;
      end_ms := (item->>'end')::bigint;
      wall := to_timestamp(start_ms/1000.0) at time zone zone;
      insert into public.time_blocks(user_id,local_date,title,start_minute,duration_minutes,starts_at_ms,
        ends_at_ms,kind,task_id,status,source,created_at,updated_at)
        values(u,wall::date,task.title,extract(hour from wall)*60+extract(minute from wall),(end_ms-start_ms)/60000,
          start_ms,end_ms,'task',task.id,'planned','coach',stamp_ms,stamp_ms) returning id into new_id;
      block_ids := array_append(block_ids,new_id);
      update public.tasks set do_on=wall::date,updated_at=greatest(stamp_ms,updated_at+1) where user_id=u and id=task.id;
    else
      update public.tasks set status='cancelled',updated_at=greatest(stamp_ms,updated_at+1) where user_id=u and id=task.id;
    end if;
  end loop;
  insert into public.week_acceptances(user_id,first_day,plan,stamp,blocks,events,previous)
    values(u,d,a->'plan',stamp_ms,block_ids,event_ids,prior)
    on conflict(user_id) do update set first_day=d,id=excluded.id,plan=excluded.plan,stamp=stamp_ms,
      blocks=block_ids,events=event_ids,previous=prior,undone_at=null returning * into accepted;
  return jsonb_build_object('id',accepted.id,'plan',accepted.plan);
exception when serialization_failure or no_data_found then return '{"error":"stale"}';
end $$;
revoke execute on function public.flow_week(uuid,text,jsonb) from public,anon,authenticated;
