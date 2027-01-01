-- Undo with insforge/undo/workflow_events.sql. A choice is armed only for
-- the schedule revision at which the person confirmed the cost.
alter table public.workflows
  add column if not exists event_kind text check (event_kind in ('task','page','goal')),
  add column if not exists event_revision int,
  add column if not exists event_last jsonb;

-- Keep only unfinished counts and pending starts. No page contents or names.
create table public.workflow_events (
  user_id uuid not null,
  workflow uuid not null,
  item uuid not null,
  moves int not null default 0,
  due timestamptz,
  primary key(user_id,workflow,item),
  foreign key(user_id,workflow) references public.workflows(user_id,id) on delete cascade
);
alter table public.workflow_events enable row level security;
revoke all on public.workflow_events from public,anon,authenticated;
create index workflow_events_due on public.workflow_events(due) where due is not null;

-- Stop all, edits, changing schedules and turning off already bump this revision.
create function public.workflow_clear_events() returns trigger
language plpgsql set search_path=pg_catalog,pg_temp as $$
begin
  delete from public.workflow_events where user_id=new.user_id and workflow=new.id;
  return new;
end $$;
create trigger workflow_clear_events after update on public.workflows for each row
  when (old.schedule_revision<>new.schedule_revision) execute function public.workflow_clear_events();

-- Only the owner's signed-in writes count. Server jobs and connected agents
-- acting for an owner have no matching user session. A server change can
-- cancel an obsolete goal timer but cannot set one.
create function public.workflow_observe() returns trigger
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare
  person boolean:=auth.uid() is not distinct from new.user_id and not public.access_is_agent(new.user_id);
  kind text:=tg_argv[0];
  w record;
begin
  if kind='page' then
    if not person or new.ai_generated is true or new.deleted_at is not null then return new; end if;
  elsif kind='task' then
    if not person or new.status not in ('todo','in_progress') or new.deleted_at is not null
      or (new.do_on>old.do_on or new.due_at>old.due_at or new.due_on>old.due_on) is not true then return new; end if;
  elsif tg_op='UPDATE' then
    if (new.progress_percent,new.status,new.deleted_at) is not distinct from
       (old.progress_percent,old.status,old.deleted_at) then return new; end if;
  end if;
  for w in select id from public.workflows where user_id=new.user_id and deleted_at is null
    and event_kind=kind and event_revision=schedule_revision order by id for update loop
    if kind='task' then
      insert into public.workflow_events as e(user_id,workflow,item,moves) values(new.user_id,w.id,new.id,1)
        on conflict(user_id,workflow,item) do update set moves=e.moves+1,
          due=case when e.moves=2 then clock_timestamp() else e.due end;
    elsif kind='page' then
      insert into public.workflow_events(user_id,workflow,item,due) values(new.user_id,w.id,new.id,clock_timestamp());
    else
      delete from public.workflow_events where user_id=new.user_id and workflow=w.id and item=new.id;
      if person and new.status='active' and new.deleted_at is null and new.progress_percent<100 then
        insert into public.workflow_events(user_id,workflow,item,due)
          values(new.user_id,w.id,new.id,clock_timestamp()+interval '168 hours');
      end if;
    end if;
  end loop;
  return new;
end $$;
create trigger workflow_observe after insert on public.notes for each row execute function public.workflow_observe('page');
create trigger workflow_observe after update of do_on,due_at,due_on on public.tasks for each row execute function public.workflow_observe('task');
create trigger workflow_observe after insert or update on public.goals for each row execute function public.workflow_observe('goal');
revoke all on function public.workflow_observe(),public.workflow_clear_events() from public,anon,authenticated;

-- Extend the minute clock. It takes the owner and crew locks before we
-- consume anything, and keeps them until the run and its reason commit.
create function public.workflow_when(u uuid, op text, a jsonb) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare
  result jsonb; w public.workflows; item_id uuid; stamp timestamptz; reply jsonb;
begin
  if op='event' then
    if (a->>'event' in ('task','page','goal')) is not true then return '{"error":"validation"}'; end if;
    -- The ordinary schedule command checks the owner, version and revision.
    result:=public.workflow_clock(u,'schedule',a||'{"schedule":null}');
    if result ? 'error' then return result; end if;
    if not public.ways_agent_access(u) then raise insufficient_privilege; end if;
    update public.workflows set event_kind=a->>'event',event_revision=schedule_revision
      where user_id=u and id=(a->>'id')::uuid returning * into strict w;
    if w.event_kind='goal' then
      -- Existing goals get a full week from now, never credit for earlier time.
      insert into public.workflow_events(user_id,workflow,item,due)
        select u,w.id,id,clock_timestamp()+interval '168 hours' from public.goals
        where user_id=u and status='active' and progress_percent<100 and deleted_at is null;
    end if;
  else
    result:=public.workflow_clock(u,op,a);
  end if;
  if op='due' then
    stamp:=clock_timestamp();
    return jsonb_build_object('people',array(
      select jsonb_array_elements_text(result->'people')::uuid
      union
      (select user_id from public.workflow_events where due<=stamp and public.connect_allowed(user_id)
        and not public.access_is_agent(user_id) group by user_id order by min(due) limit 50)));
  end if;
  if result ? 'error' then return result; end if;
  if op='tick' then
    stamp:=clock_timestamp();
    for w in select * from public.workflows where user_id=u and deleted_at is null
      and event_revision=schedule_revision order by id for update loop
      -- Like the clock, skip starts that fall together or inside the hour.
      with taken as (delete from public.workflow_events where user_id=u and workflow=w.id and due<=stamp
        returning item,due)
        select item into item_id from taken order by due,item limit 1;
      if not found or w.schedule_last>stamp-interval '1 hour' then continue; end if;
      reply:=public.part_workflows(u,'start',jsonb_build_object('id',w.id,'version',w.version,'tap',gen_random_uuid()));
      if reply ? 'error' then
        update public.workflows set schedule_note=case when reply->>'error'='limit' then 'limit' else 'missed' end
          where user_id=u and id=w.id;
      else
        update public.workflows set schedule_last=clock_timestamp(),schedule_note=null,
          event_last=jsonb_build_object('kind',w.event_kind,'item',item_id,'at',clock_timestamp())
          where user_id=u and id=w.id;
      end if;
    end loop;
  elsif result ? 'workflows' then
    result:=result||jsonb_build_object('events',coalesce((
      select jsonb_object_agg(f.id,jsonb_build_object('choice',f.event_kind,
        'on',coalesce(f.event_revision=f.schedule_revision,false),'last',f.event_last,'title',t.title))
      from public.workflows f left join public.tasks t on t.user_id=f.user_id and t.deleted_at is null
        and f.event_last->>'kind'='task' and t.id=(f.event_last->>'item')::uuid
      where f.user_id=u and f.deleted_at is null),'{}'::jsonb));
  end if;
  return result;
end $$;
revoke all on function public.workflow_when(uuid,text,jsonb) from public,anon,authenticated;
