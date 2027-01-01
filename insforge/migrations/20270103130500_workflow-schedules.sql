-- Undo with insforge/undo/workflow_schedules.sql. The same owner and permissions
-- as the saved steps. A null due time means off, including after Stop all.
alter table public.workflows
  add column if not exists schedule jsonb,
  add column if not exists schedule_due timestamptz,
  add column if not exists schedule_revision int not null default 0,
  add column if not exists schedule_note text,
  add column if not exists schedule_last timestamptz;
create index workflow_due on public.workflows(schedule_due) where schedule_due is not null;

-- Saving new steps (including a changed price) needs fresh consent.
create function public.workflow_unschedule() returns trigger
language plpgsql set search_path=pg_catalog,pg_temp as $$
begin
  new.schedule_due:=null;
  new.schedule_note:=null;
  new.schedule_revision:=old.schedule_revision+1;
  return new;
end $$;
revoke all on function public.workflow_unschedule() from public,anon,authenticated;
create trigger workflow_unschedule before update of version on public.workflows
  for each row execute function public.workflow_unschedule();

-- Convert each calendar date separately. Postgres moves a missing hour forward
-- and selects just one instant for a repeated hour.
create function public.workflow_next(spec jsonb, after_at timestamptz) returns timestamptz
language sql stable set search_path=pg_catalog,pg_temp as $$
  with days as (
    select (after_at at time zone (spec->>'zone'))::date + i as d from generate_series(0,7) i
  ), times as (
    select (d + (spec->>'time')::time) at time zone (spec->>'zone') as instant from days
    where spec->'days' @> to_jsonb(extract(isodow from d)::int)
    union all
    select ((spec->>'date')::date + (spec->>'time')::time) at time zone (spec->>'zone')
  )
  select min(instant) from times where instant>after_at
$$;

-- Server only. The clock never accepts a timestamp or a decision from a client.
create function public.workflow_clock(u uuid, op text, a jsonb) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare
  w public.workflows; result jsonb; spec jsonb; zone text; due timestamptz;
  stamp timestamptz; note text; started boolean;
begin
  if op='due' then
    return jsonb_build_object('people',array(
      select user_id from public.workflows where schedule_due<=now() and deleted_at is null
        and public.connect_allowed(user_id) and not public.access_is_agent(user_id)
      group by user_id order by min(schedule_due) limit 50));
  end if;
  perform from public.account_gate where user_id=u for share;
  if not public.connect_allowed(u) or public.access_is_agent(u) then return '{"error":"approval"}'; end if;
  if op in ('schedule','tick') then
    -- Lock in the same order as a manual start and Stop all. Re-read due times
    -- after acquiring the lock, so concurrent ticks cannot consume the same slot.
    if public.crew(u,null,'list','{}') ? 'status' then return '{"error":"approval"}'; end if;
  end if;
  if op='tick' then
    stamp:=clock_timestamp();
    for w in select * from public.workflows where user_id=u and deleted_at is null and schedule_due<=stamp
      order by schedule_due,id for update loop
      started:=false;
      note:=null;
      due:=date_trunc('minute',stamp);
      -- Even if the last tick was days ago, only this minute is eligible.
      if w.schedule_due<due then note:='missed'; end if;
      if public.workflow_next(w.schedule,due-interval '1 second')=due
          and (w.schedule_last is null or w.schedule_last<=stamp-interval '1 hour') then
        result:=public.part_workflows(u,'start',jsonb_build_object('id',w.id,'version',w.version,'tap',gen_random_uuid()));
        started:=not result ? 'error';
        if not started then note:=case when result->>'error'='limit' then 'limit' else 'missed' end; end if;
      else note:='missed';
      end if;
      update public.workflows set schedule_due=public.workflow_next(w.schedule,stamp),
        schedule_last=case when started then clock_timestamp() else schedule_last end,
        schedule_note=note where user_id=u and id=w.id;
    end loop;
    return '{}';
  end if;

  zone:=coalesce((select timezone from public.outreach_settings where user_id=u),
    (select time_zone from public.user_preferences where user_id=u and deleted_at is null));
  if op='schedule' then
    select * into w from public.workflows where user_id=u and id=(a->>'id')::uuid and deleted_at is null for update;
    if not found then return '{"error":"missing"}'; end if;
    if w.version is distinct from (a->>'version')::int or w.schedule_revision is distinct from (a->>'revision')::int
      then return '{"error":"stale"}'; end if;
    if a->'schedule'<>'null'::jsonb then
      if not public.ways_agent_access(u) then return '{"error":"plan"}'; end if;
      spec:=a->'schedule';
      if (zone is not null and zone<>spec->>'zone') or not exists(select from pg_timezone_names where name=spec->>'zone')
        then return '{"error":"stale"}'; end if;
      due:=public.workflow_next(spec,clock_timestamp());
      if due is null then return '{"error":"past"}'; end if;
    end if;
    update public.workflows set schedule=coalesce(spec,schedule),schedule_due=due,
      schedule_revision=schedule_revision+1,schedule_note=null where user_id=u and id=w.id;
    op:='list';
  end if;
  result:=public.part_workflows(u,op,a);
  if not result ? 'workflows' then return result; end if;
  return result||jsonb_build_object('zone',zone,'schedules',(
    select jsonb_object_agg(id,jsonb_build_object('revision',schedule_revision,'spec',schedule,
      'due',schedule_due,'note',schedule_note)) from public.workflows where user_id=u and deleted_at is null));
end $$;
revoke all on function public.workflow_clock(uuid,text,jsonb),public.workflow_next(jsonb,timestamptz)
  from public,anon,authenticated;

-- Keep the existing Stop all transaction and invalidate pending schedule forms.
create or replace function public.crew(u uuid, h text, op text, a jsonb) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare reply jsonb:=public.crew_before_workflows(u,h,op,a);
begin
  if h is null and op='stopAll' and not reply ? 'status' then
    update public.workflows set schedule_due=null,schedule_revision=schedule_revision+1 where user_id=u and deleted_at is null;
    update public.workflow_steps s set state='done',answer=t.answer from public.crew_tasks t
      where s.user_id=u and s.state in ('working','yes') and t.uid=u and t.id=s.task and t.answer is not null;
    update public.workflow_steps s set state='stopped' from public.workflow_runs r
      where s.user_id=u and r.user_id=u and r.id=s.run and r.state='working' and s.state in ('waiting','working','yes');
    update public.workflow_runs r set hold=null,ended_at=clock_timestamp(),state=case when exists(
      select from public.workflow_steps s where s.user_id=u and s.run=r.id and s.state<>'done') then 'stopped' else 'done' end
      where r.user_id=u and r.state='working';
  end if;
  return reply;
end $$;
revoke all on function public.crew(uuid,text,text,jsonb) from public,anon,authenticated;
