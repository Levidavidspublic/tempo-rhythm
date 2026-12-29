-- Keep the original pin and null (unrestricted) semantics. Additional IDs
-- never grant delegation and never match by display name.
alter table public.crew_agents
  add column additional uuid[] not null default '{}',
  add column revision uuid not null default gen_random_uuid(),
  add constraint crew_pin_required check (recipient is not null or additional='{}');

create or replace function public.crew(u uuid,h text,op text,a jsonb) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare gate jsonb;
begin
  if h is not null and op='offer' then
    gate := crew_internal.crew(null,h,'inbox','{}');
    if gate ? 'status' then return gate; end if;
    if not exists(select 1 from public.crew_agents where digest=h and delegate
      and (recipient is null or (a->>'to')::uuid=any(array_prepend(recipient,additional)))) then
      return '{"status":403}';
    end if;
  end if;
  return crew_internal.crew(u,h,op,a);
end $$;

-- A single pin can still be replaced by older clients. Never silently
-- discard another tab's extra recipients.
alter function public.crew_limit(uuid,uuid,uuid,uuid) set schema crew_internal;
create function public.crew_limit(u uuid, sender_id uuid, destination uuid, previous_id uuid)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare gate jsonb;
begin
  gate := public.crew(u,null,'list','{}');
  if gate ? 'status' then return gate; end if;
  if exists(select from public.crew_agents where uid=u and id=sender_id and additional<>'{}')
    then return '{"status":409}'; end if;
  gate := crew_internal.crew_limit(u,sender_id,destination,previous_id);
  if gate ? 'limited' then
    update public.crew_agents set revision=gen_random_uuid() where uid=u and id=sender_id;
  end if;
  return gate;
end $$;
revoke all on function public.crew_limit(uuid,uuid,uuid,uuid) from public,anon,authenticated;

create function public.crew_member(u uuid, sender_id uuid, destination uuid, expected uuid, adding boolean)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare gate jsonb; pins uuid[];
begin
  gate := public.crew(u,null,'list','{}');
  if gate ? 'status' then return gate; end if;
  select array_prepend(recipient,additional) into pins from public.crew_agents
    where uid=u and id=sender_id and digest is not null and delegate
      and revision=expected and recipient is not null;
  if not found or adding is null or destination is null then return '{"status":409}'; end if;
  if adding then
    if destination=sender_id or not exists(select from public.crew_agents
      where uid=u and id=destination and digest is not null) then return '{"status":404}'; end if;
    if destination=any(pins) then return '{"status":409}'; end if;
    pins := array_append(pins,destination);
  else
    -- Removing the last pin would restore unrestricted access.
    if cardinality(pins)=1 or not destination=any(pins) then return '{"status":409}'; end if;
    pins := array_remove(pins,destination);
  end if;
  update public.crew_agents set recipient=pins[1],additional=pins[2:],revision=gen_random_uuid()
    where uid=u and id=sender_id;
  insert into public.crew_events(uid,action,detail)
    values(u,case when adding then 'allow' else 'remove' end,
      jsonb_build_object('agent',sender_id,'recipient',destination));
  return '{"limited":true}';
end $$;
revoke all on function public.crew_member(uuid,uuid,uuid,uuid,boolean) from public,anon,authenticated;

create index crew_children on public.crew_tasks(uid,parent);
create function public.crew_journal(u uuid,before_id uuid,project_name text,phase text,permission_before bigint)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare board jsonb; changes jsonb;
begin
  board := public.crew_search(u,before_id,project_name,phase);
  if board ? 'status' then return board; end if;
  select coalesce(jsonb_agg(row_data order by seq desc),'[]') into changes from (
    select seq,jsonb_build_object('seq',seq::text,'at',at,'action',action,
      'agent',detail->>'agent','recipient',detail->>'recipient') row_data
    from public.crew_events where uid=u and action in ('limit','restrict','allow','remove')
      and (permission_before is null or seq<permission_before)
    order by seq desc limit 11
  ) recent;
  -- Summarize direct child jobs even if a filter or page hides them.
  return board || jsonb_build_object('permissions',changes-10,
    'permissionBefore',case when jsonb_array_length(changes)>10 then changes->9->>'seq' end,
    'children',array(select jsonb_build_object('parent',parent,'total',count(*),
        'accepted',count(*) filter(where state='completed'),
        'review',count(*) filter(where state in ('review','return')))
      from public.crew_tasks where uid=u and parent in (
        select (job->>'id')::uuid from jsonb_array_elements(board->'tasks') job)
      group by parent));
end $$;
revoke all on function public.crew_journal(uuid,uuid,text,text,bigint) from public,anon,authenticated;
