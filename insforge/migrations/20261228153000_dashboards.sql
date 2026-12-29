-- Undo in insforge/undo/dashboards.sql. Only the server can call this function.
create table public.saved_dashboards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  request_id uuid,
  unique (user_id,request_id),
  definition jsonb not null check (jsonb_typeof(definition)='object'
    and octet_length(definition::text)<=10000 and definition::text !~ '[<>]'
    and definition ?& array['name','purpose','layout','blocks']
    and jsonb_array_length(definition->'blocks') between 1 and 12),
  previous jsonb,
  version int not null default 1,
  created_at bigint not null,
  updated_at bigint not null,
  deleted_at bigint
);
create index saved_dashboards_owner on public.saved_dashboards(user_id,deleted_at,updated_at desc);
alter table public.saved_dashboards enable row level security;
revoke all on public.saved_dashboards from public,anon,authenticated;

create function public.flow_dashboards(u uuid, op text, a jsonb) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare
  d public.saved_dashboards;
  p public.flow_proposals;
  stamp bigint := public.access_ms();
  k uuid := (a->>'id')::uuid;
  v int := (a->>'version')::int;
  def jsonb := a->'definition';
  pending jsonb;
  request uuid := case when op='save' then (a->>'requestId')::uuid end;
begin
  perform 1 from public.account_gate g join auth.users person on person.id=g.user_id
    where g.user_id=u and g.approval_status='approved' and g.is_active is not false
      and g.deleted_at is null and person.email_verified for share of g;
  if not found then return '{"error":"approval"}'; end if;

  if op in ('list','pending') then
    select coalesce(jsonb_agg(jsonb_build_object('id',id,'definition',payload->'dashboard',
      'origin',from_area,'agent',payload->'agent','target',payload->'target') order by created_at),'[]')
      into pending from public.flow_proposals where user_id=u and from_id='dashboard' and status='pending';
    if op='pending' then return jsonb_build_object('pending',pending); end if;
    return jsonb_build_object('boards',coalesce((select jsonb_agg(jsonb_build_object(
      'id',b.id,'version',b.version,'definition',b.definition,
      'undoable',exists(select from public.flow_proposals f where f.user_id=u and f.from_id='dashboard'
        and f.saved_id=b.id and f.status='accepted' and f.undo_until>=stamp
        and f.payload->>'savedVersion'=b.version::text)) order by b.updated_at desc,b.id)
      from public.saved_dashboards b where b.user_id=u and b.deleted_at is null),'[]'),
      'pending',pending,
      'artifacts',coalesce((select jsonb_agg(x.artifact order by x.created_at desc) from (
        select m.artifact,m.created_at from public.messages m join public.conversations c on c.id=m.conversation_id
        where m.user_id=u and c.user_id=u and c.deleted_at is null and m.deleted_at is null
          and m.role='assistant' and m.artifact is not null order by m.created_at desc limit 12) x),'[]'));
  end if;
  -- Dashboard proposals are a structured page subtype. The generic page writer rejects
  -- these fields. Only the person's explicit dashboard decision can materialise them.
  if op='suggest' then
    if (select count(*) from public.flow_proposals where user_id=u and from_id='dashboard'
      and status='pending')>=50 then return '{"error":"rate-limit"}'; end if;
    if k is not null and not exists(select from public.saved_dashboards where user_id=u and id=k
      and version=v and deleted_at is null) then return '{"error":"missing"}'; end if;
    insert into public.flow_proposals(user_id,kind,title,payload,confidence,from_area,from_id,created_at,updated_at)
      values(u,'page',def->>'name',jsonb_build_object('dashboard',def,'target',k,'version',v),
        1,a->>'origin','dashboard',stamp,stamp) returning * into p;
    return jsonb_build_object('id',p.id);
  end if;
  if op in ('accept','reject') then
    select * into p from public.flow_proposals where id=(a->>'proposal')::uuid and user_id=u
      and from_id='dashboard' and status='pending' for update;
    if not found then return '{"error":"missing"}'; end if;
    if op='reject' then return public.flow_proposal(u,'reject',jsonb_build_object('id',p.id)); end if;
    k := (p.payload->>'target')::uuid;
    v := (p.payload->>'version')::int;
  end if;
  if op in ('save','accept') and k is null then
    insert into public.saved_dashboards(user_id,request_id,definition,created_at,updated_at)
      values(u,request,def,stamp,stamp)
      on conflict (user_id,request_id) do nothing returning * into d;
    if not found then
      select * into d from public.saved_dashboards
        where user_id=u and request_id=request and version=1 and deleted_at is null and definition=def
        for share;
      if not found then return '{"error":"stale"}'; end if;
    end if;
  elsif op in ('save','accept','delete','restore','undo') then
    update public.saved_dashboards set
      previous=case when op in ('save','accept') then definition when op='undo' then null else previous end,
      definition=case when op in ('save','accept') then def when op='undo' then previous else definition end,
      deleted_at=case when op='delete' then stamp else null end,version=version+1,updated_at=greatest(stamp,updated_at+1)
      where user_id=u and id=k and version=v and (deleted_at is not null)=(op='restore')
        and (op<>'undo' or previous is not null) returning * into d;
    if not found then return '{"error":"stale"}'; end if;
  else return '{"error":"validation"}'; end if;
  if op='accept' then
    update public.flow_proposals set status='accepted',saved_id=d.id,undo_until=stamp+300000,
      updated_at=stamp,payload=payload||jsonb_build_object('savedVersion',d.version,'dashboard',def)
      where id=p.id and user_id=u;
  elsif op in ('undo','delete') then
    update public.flow_proposals set status='undone',updated_at=stamp
      where user_id=u and saved_id=d.id and from_id='dashboard' and status='accepted'
        and payload->>'savedVersion'=v::text;
  end if;
  return jsonb_build_object('id',d.id,'version',d.version,'definition',d.definition,'undoable',op='accept');
end $$;
revoke all on function public.flow_dashboards(uuid,text,jsonb) from public,anon,authenticated;

-- Only the account session may issue/revoke. The credential is hashed with
-- a separate domain so it cannot be used as an MCP planner credential.
create function public.dashboard_access(u uuid, op text, a jsonb) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare
  label text := 'A2A:'||(a->>'agent')||':'||(a->>'board');
  result jsonb;
begin
  perform from public.account_gate where user_id=u for update;
  if not public.connect_allowed(u) or public.access_is_agent(u) then return '{"error":"approval"}'; end if;
  if op='issue' then
    perform from public.room_agents ra join public.rooms r on r.id=ra.room_id and r.user_id=u
      join public.saved_dashboards d on d.user_id=u and d.id=(a->>'board')::uuid and d.deleted_at is null
      where ra.user_id=u and ra.id=(a->>'agent')::uuid and ra.deleted_at is null and r.archived_at is null for share;
    if not found then return '{"error":"missing"}'; end if;
    if exists(select from public.mcp_tokens where user_id=u and name=label and revoked_at is null and deleted_at is null)
      then return '{"error":"conflict"}'; end if;
    result:=public.connect_tokens(u,'create',a||jsonb_build_object('name',label));
    if result ? 'full' then return '{"error":"rate-limit"}'; end if;
  elsif op='revoke' then
    if not exists(select from public.mcp_tokens where user_id=u and name like 'A2A:%' and id=(a->>'id')::uuid)
      then return '{"error":"missing"}'; end if;
    perform public.connect_tokens(u,'revoke',a);
  elsif op<>'access' then return '{"error":"validation"}'; end if;
  return jsonb_build_object('agents',coalesce((select jsonb_agg(jsonb_build_object('id',ra.id,
      'name',ra.display_name||' · '||r.title) order by ra.display_name)
    from public.room_agents ra join public.rooms r on r.id=ra.room_id and r.user_id=u
    where ra.user_id=u and ra.deleted_at is null and r.archived_at is null),'[]'),
    'grants',coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'agent',split_part(t.name,':',2),
      'board',split_part(t.name,':',3),'lastUsed',t.last_used_at))
    from public.mcp_tokens t where t.user_id=u and t.name like 'A2A:%' and t.deleted_at is null and t.revoked_at is null),'[]'));
end $$;
revoke all on function public.dashboard_access(uuid,text,jsonb) from public,anon,authenticated;

-- The bearer has no save or decision operation. Lock the same row as revocation.
create function public.dashboard_message(h text, op text, a jsonb) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare
  t public.mcp_tokens;
  d public.saved_dashboards;
  agent_name text;
  stamp bigint:=public.access_ms();
  result jsonb;
  duplicate_id uuid;
begin
  select * into t from public.mcp_tokens where token_hash=h and name like 'A2A:%'
    and deleted_at is null and revoked_at is null for update;
  if not found or not public.connect_allowed(t.user_id) or public.access_is_agent(t.user_id)
    then return '{"status":401}'; end if;
  if t.window_start_ms is null or stamp-t.window_start_ms>=60000 then
    t.window_count:=0; t.window_start_ms:=stamp;
  elsif t.window_count>=20 then return '{"status":429}'; end if;
  update public.mcp_tokens set window_count=t.window_count+1,window_start_ms=t.window_start_ms,
    last_used_at=stamp,updated_at=stamp where id=t.id;
  select ra.display_name into agent_name from public.room_agents ra
    join public.rooms r on r.id=ra.room_id and r.user_id=t.user_id
    where ra.user_id=t.user_id and ra.id::text=split_part(t.name,':',2) and ra.deleted_at is null
      and r.archived_at is null for share;
  if not found then return '{"status":403}'; end if;
  select * into d from public.saved_dashboards where user_id=t.user_id and deleted_at is null
    and id::text=split_part(t.name,':',3) for share;
  if not found then return '{"status":403}'; end if;
  if op='read' then return jsonb_build_object('definition',d.definition,'version',d.version); end if;
  if op not in ('propose','change') or op is null then return '{"status":400}'; end if;
  select id into duplicate_id from public.flow_proposals where user_id=t.user_id and from_id='dashboard'
    and payload->>'tokenId'=t.id::text and payload->>'messageId'=a->>'messageId' limit 1;
  if found then return jsonb_build_object('id',duplicate_id); end if;
  if op='change' and (a->>'version')::int is distinct from d.version then return '{"status":409}'; end if;
  if (select count(*) from public.flow_proposals where user_id=t.user_id and from_id='dashboard'
    and status='pending')>=50 then return '{"status":429}'; end if;
  result:=public.flow_dashboards(t.user_id,'suggest',jsonb_build_object('origin','rooms',
    'definition',a->'definition','id',case when op='change' then d.id end,
    'version',case when op='change' then d.version end));
  if result ? 'error' then return '{"status":403}'; end if;
  update public.flow_proposals set payload=payload||jsonb_build_object('agent',agent_name,
    'tokenId',t.id,'messageId',a->>'messageId') where user_id=t.user_id and id=(result->>'id')::uuid;
  return result;
end $$;
revoke all on function public.dashboard_message(text,text,jsonb) from public,anon,authenticated;
