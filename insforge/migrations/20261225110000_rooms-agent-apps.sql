-- Keep setup on the membership. Versions also change when a handle is reused.
create sequence public.room_setup_version maxvalue 9007199254740991;
alter table public.room_agents
  add column role text not null default '' check (length(role)<=200 and role !~ '[[:cntrl:]]'),
  add column instructions text not null default '' check (length(instructions)<=4000),
  add column apps jsonb not null default '[]',
  add column rights_version bigint not null default 1,
  add column version bigint not null default nextval('public.room_setup_version');

-- A change is an existing room card, never a separately runnable connect job.
-- room('decide') only sets status/decided_at. It cannot consume this card.
create function public.room_guard_change() returns trigger
language plpgsql set search_path=pg_catalog,pg_temp as $$
begin
  if old.payload ? 'change' and new.status<>old.status and
     (old.status<>'pending' or new.payload->>'answered' is distinct from old.payload#>>'{change,digest}'
       or new.payload->>'answered' is null) then return null; end if;
  return new;
end $$;
revoke execute on function public.room_guard_change() from public,anon,authenticated;
create trigger room_guard_change before update on public.room_approvals
  for each row execute function public.room_guard_change();
create unique index room_one_request on public.room_approvals(user_id,message_id,(payload->>'agentId'))
  where payload ? 'change';

-- reviewed is supplied only by the service, from the operator configuration.
create or replace function public.flow_rooms(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare
  g public.room_agents;
  p public.room_approvals;
  reviewed jsonb := coalesce(a->'reviewed','[]');
  tool jsonb;
  grant_row jsonb;
  card jsonb;
  args jsonb;
  rid uuid;
  mid uuid;
  decision text;
  requested text;
  stamp text;
begin
  if u is null or not public.connect_allowed(u) or public.access_is_agent(u) then
    return '{"error":"forbidden"}';
  end if;
  if op is null or op not in ('agent','agent_save','apps','agent_rooms','change','answer_change','_request','_receipt')
     or jsonb_typeof(a) is distinct from 'object' or a ?| array['user','userId','user_id','owner','u']
     or jsonb_typeof(reviewed)<>'array' then return '{"error":"validation"}'; end if;

  if op='apps' then
    return jsonb_build_object('apps',coalesce((select jsonb_agg(jsonb_build_object(
      'path',x->>'path','name',replace(substr(x->>'path',7),'.',' '),
      'canRead',true,'canWrite',x->'read'='false')) from jsonb_array_elements(reviewed) x),'[]'));
  end if;

  if op in ('change','answer_change','_receipt') then
    select * into p from public.room_approvals where user_id=u and id=(a->>'id')::uuid
      and payload ? 'change' and connect_job_id is null for update;
    if not found then return '{"error":"missing"}'; end if;
    card := p.payload->'change';
    if op='change' then return jsonb_build_object('change',card); end if;
    if op='_receipt' then
      if p.status='approved' and not p.payload ? 'receipt' then
        update public.room_approvals set payload=payload||'{"receipt":true}'
          where user_id=u and id=p.id;
        insert into public.room_messages(user_id,room_id,sender_kind,body,artifact)
          values(u,p.room_id,'system',case when a->'ok'='true' then 'The app confirmed the change.'
            else 'No confirmation. Check the app before trying again.' end,jsonb_build_object('changeId',p.id));
      end if;
      return '{}';
    end if;
    if jsonb_typeof(a->'yes') is distinct from 'boolean' then return '{"error":"validation"}'; end if;
    requested := 'tools.'||(card->>'app')||'.'||(card->>'action');
    args := (card->>'after')::jsonb;
    stamp := encode(sha256(convert_to(jsonb_build_array(requested,args)::text,'UTF8')),'hex');
    if a->>'digest' is distinct from stamp or card->>'digest' is distinct from stamp then
      return '{"error":"stale"}';
    end if;
    if p.status<>'pending' then return jsonb_build_object('change',card,'run',false); end if;
    decision := case when a->'yes'='true' then 'approved' else 'declined' end;
    if decision='approved' then
      select * into g from public.room_agents where user_id=u and room_id=p.room_id
        and id=(p.payload->>'agentId')::uuid and deleted_at is null for update;
      if not found or p.payload->'rightsVersion' is distinct from to_jsonb(g.rights_version)
         or not exists(select from public.rooms where id=p.room_id and user_id=u and archived_at is null)
         or not g.apps @> jsonb_build_array(jsonb_build_object('path',requested,'read',true,'write',true))
         or not exists(select from jsonb_array_elements(reviewed) x where x->>'path'=requested
           and x->'read'='false' and args ? (x->>'field')) then return '{"error":"stale"}'; end if;
    end if;
    card := card||jsonb_build_object('status',decision);
    update public.room_approvals set status=decision,decided_at=clock_timestamp(),
      payload=payload||jsonb_build_object('answered',stamp,'change',card)
      where user_id=u and id=p.id and status='pending';
    if not found then return '{"error":"stale"}'; end if;
    insert into public.room_messages(user_id,room_id,sender_kind,body,artifact)
      values(u,p.room_id,'system',case decision when 'approved' then 'Approved' else 'Declined' end
        ||' · @'||(card->>'handle')||' · '||(card->>'app')||' '||(card->>'action')||E'\n'||(card->>'after'),
        jsonb_build_object('changeId',p.id));
    return jsonb_build_object('change',card,'run',decision='approved');
  end if;

  rid := (a->>'roomId')::uuid;
  select * into g from public.room_agents where user_id=u and room_id=rid and handle=a->>'handle'
    and deleted_at is null for update;
  if not found then return '{"error":"missing"}'; end if;
  if op='agent_rooms' then
    return jsonb_build_object('rooms',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'title',r.title)
      order by r.title,r.id) from public.rooms r where r.user_id=u and r.archived_at is null
      and exists(select from public.room_agents x where x.user_id=u and x.room_id=r.id and x.deleted_at is null
        and x.kind=g.kind and nullif(x.connection_ref,'') is not distinct from nullif(g.connection_ref,'')
        and (nullif(g.connection_ref,'') is not null or x.handle=g.handle))),'[]'));
  end if;
  if op in ('agent_save','_request') and (a->'version' is distinct from to_jsonb(g.version)
    or not exists(select from public.rooms where user_id=u and id=rid and archived_at is null))
    then return '{"error":"stale"}'; end if;

  if op='_request' then
    mid := (a->>'messageId')::uuid;
    requested := a->>'path';
    select x into tool from jsonb_array_elements(reviewed) x where x->>'path'=requested;
    if tool is null or jsonb_typeof(tool->'read') is distinct from 'boolean'
       or not exists(select from public.room_messages where id=mid and room_id=rid and user_id=u)
       or not exists(select from jsonb_array_elements(g.apps) x where x->>'path'=requested
         and x->'read'='true' and (tool->'read'='true' or x->'write'='true'))
       or (g.kind='executor' and g.connection_ref is distinct from requested)
       then return '{"error":"forbidden"}'; end if;
    if jsonb_typeof(a->'value') is distinct from 'string' or length(a->>'value') not between 1 and 4000
       then return '{"error":"validation"}'; end if;
    if tool->'read'='true' then return '{"allowed":true}'; end if;
    select * into p from public.room_approvals where user_id=u and message_id=mid
      and payload ? 'change' and payload->>'agentId'=g.id::text;
    if found then return jsonb_build_object('change',p.payload->'change'); end if;
    args := jsonb_build_object(tool->>'field',a->>'value');
    stamp := encode(sha256(convert_to(jsonb_build_array(requested,args)::text,'UTF8')),'hex');
    card := jsonb_build_object('id',gen_random_uuid(),'roomId',rid,'handle',g.handle,
      'app',split_part(requested,'.',2),'action',substr(requested,8+length(split_part(requested,'.',2))),
      'before',null,'after',args::text,'digest',stamp,'status','waiting',
      'createdAt',floor(extract(epoch from clock_timestamp())*1000));
    insert into public.room_approvals(id,user_id,room_id,message_id,reason,payload)
      values((card->>'id')::uuid,u,rid,mid,'send',jsonb_build_object('from',g.handle,
        'agentId',g.id,'rightsVersion',g.rights_version,'change',card));
    return jsonb_build_object('change',card);
  end if;

  if op='agent_save' then
    if not a ?| array['role','instructions','apps']
      or (a ? 'role' and (jsonb_typeof(a->'role')<>'string' or a->>'role' ~ U&'[[:cntrl:]]|[\2028\2029]'))
      or (a ? 'instructions' and jsonb_typeof(a->'instructions')<>'string')
      or (a ? 'apps' and jsonb_typeof(a->'apps')<>'array') then return '{"error":"validation"}'; end if;
    if a ? 'apps' then
      if jsonb_array_length(a->'apps')<>(select count(distinct x->>'path') from jsonb_array_elements(a->'apps') x)
        then return '{"error":"validation"}'; end if;
      for grant_row in select * from jsonb_array_elements(a->'apps') loop
        if jsonb_typeof(grant_row)<>'object' or grant_row-array['path','read','write']<>'{}'::jsonb
          or jsonb_typeof(grant_row->'read') is distinct from 'boolean'
          or jsonb_typeof(grant_row->'write') is distinct from 'boolean'
          or not exists(select from jsonb_array_elements(reviewed) x where x->'path'=grant_row->'path'
            and (grant_row->'write'='false' or (grant_row->'read'='true' and x->'read'='false')))
          then return '{"error":"validation"}'; end if;
      end loop;
    end if;
    update public.room_agents set role=coalesce(a->>'role',role), instructions=coalesce(a->>'instructions',instructions),
      rights_version=case when a ? 'apps' and not (apps @> (a->'apps') and apps <@ (a->'apps'))
        then rights_version+1 else rights_version end,
      apps=coalesce(a->'apps',apps),version=nextval('public.room_setup_version'),updated_at=clock_timestamp()
      where user_id=u and id=g.id returning * into g;
  end if;
  return jsonb_build_object('agent',jsonb_build_object('handle',g.handle,'name',g.display_name,
    'version',g.version,'role',g.role,'instructions',g.instructions,'apps',g.apps));
exception when data_exception or check_violation then return '{"error":"validation"}';
end $$;
