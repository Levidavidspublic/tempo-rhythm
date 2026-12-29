-- Null preserves the existing owner grant. A disconnected recipient stays
-- pinned by ID, so a new connection with the same name cannot inherit it.
alter table public.crew_agents add column recipient uuid;

-- Keep the existing state machine private. Check the recipient under the same
-- account lock as approval, revocation and the transition to waiting.
create schema crew_internal;
revoke all on schema crew_internal from public,anon,authenticated;
alter function public.crew(uuid,text,text,jsonb) set schema crew_internal;

create function public.crew(u uuid,h text,op text,a jsonb) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare gate jsonb;
begin
  if h is not null and op='offer' then
    gate := crew_internal.crew(null,h,'inbox','{}');
    if gate ? 'status' then return gate; end if;
    if not exists(select 1 from public.crew_agents where digest=h and delegate
      and (recipient is null or recipient=(a->>'to')::uuid)) then
      return '{"status":403}';
    end if;
  end if;
  return crew_internal.crew(u,h,op,a);
end $$;
revoke all on function public.crew(uuid,text,text,jsonb) from public,anon,authenticated;

create function public.crew_limit(u uuid, sender_id uuid, destination uuid, previous_id uuid)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare gate jsonb;
begin
  gate := public.crew(u,null,'list','{}');
  if gate ? 'status' then return gate; end if;
  if destination=sender_id or not exists(select 1 from public.crew_agents
    where uid=u and id=destination and digest is not null) then return '{"status":404}'; end if;
  update public.crew_agents set recipient=destination
    where uid=u and id=sender_id and digest is not null and delegate
      and recipient is not distinct from previous_id;
  if not found then return '{"status":409}'; end if;
  insert into public.crew_events(uid,action,detail)
    values(u,'limit',jsonb_build_object('agent',sender_id,'recipient',destination));
  return '{"limited":true}';
end $$;
revoke all on function public.crew_limit(uuid,uuid,uuid,uuid) from public,anon,authenticated;

-- Resolve the project for child jobs in the owner's view only. Never copy
-- parent materials or even the project name into an outgoing brief.
create function public.crew_search(u uuid, before_id uuid, project_name text, phase text)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare
  board jsonb;
  boundary timestamptz;
  ids uuid[];
  matches bigint;
  names text[];
  progress jsonb;
begin
  board := public.crew(u,null,'list','{}');
  if board ? 'status' then return board; end if;
  if before_id is not null then
    select created into boundary from public.crew_tasks where uid=u and id=before_id;
    if not found then return '{"status":404}'; end if;
  end if;
  with recursive tree as (
    select id,created,state,brief->>'project' as project from public.crew_tasks
      where uid=u and parent is null
    union all
    select t.id,t.created,t.state,p.project from public.crew_tasks t
      join tree p on p.id=t.parent where t.uid=u
  ), filtered as (
    select * from tree where (project_name is null or project=project_name)
      and (phase is null or state=phase)
  )
  select array(select id from filtered
      where before_id is null or (created,id)<(boundary,before_id)
      order by created desc,id desc limit 26),
    (select count(*) from filtered),
    array(select distinct project from tree where project is not null order by project),
    (select jsonb_build_object(
        'total',count(*),
        'accepted',count(*) filter (where state='completed'),
        'review',count(*) filter (where state in ('review','return')),
        'closed',count(*) filter (where state in ('failed','canceled')))
      from tree where project=project_name)
    into ids,matches,names,progress;

  return jsonb_build_object(
    'agents',board->'agents','projects',names,'matches',matches,'progress',progress,
    'before',case when cardinality(ids)>25 then ids[25] end,
    'tasks',array(select jsonb_build_object(
        'id',t.id,'sender',t.sender,'worker',t.worker,'state',t.state,'answer',t.answer,
        'brief',t.brief-'messageId'-'contextId','created',t.created,'due',t.due,
        'parentTitle',p.brief->>'deliverable','path',t.path)
      from public.crew_tasks t left join public.crew_tasks p on p.uid=u and p.id=t.parent
      where t.uid=u and t.id=any(ids[1:25]) order by t.created desc,t.id desc),
    'events',array(select to_jsonb(e)-'uid'-'detail' from public.crew_events e
      where e.uid=u and e.task=any(ids[1:25]) order by e.seq desc),
    'permissions',array(select jsonb_build_object('seq',seq,'at',at,'action',action,
        'agent',detail->>'agent','recipient',detail->>'recipient')
      from public.crew_events where uid=u and action in ('limit','restrict') order by seq desc limit 10));
end $$;
revoke all on function public.crew_search(uuid,uuid,text,text) from public,anon,authenticated;
