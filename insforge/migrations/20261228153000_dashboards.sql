-- Undo in insforge/undo/dashboards.sql. Only the server can call this function.
create table public.saved_dashboards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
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
begin
  perform 1 from public.account_gate g join auth.users person on person.id=g.user_id
    where g.user_id=u and g.approval_status='approved' and g.is_active is not false
      and g.deleted_at is null and person.email_verified for share of g;
  if not found then return '{"error":"approval"}'; end if;

  if op='list' then
    return jsonb_build_object('boards',coalesce((select jsonb_agg(jsonb_build_object(
      'id',id,'version',version,'definition',definition) order by updated_at desc,id)
      from public.saved_dashboards where user_id=u and deleted_at is null),'[]'),
      'pending',coalesce((select jsonb_agg(jsonb_build_object('id',id,'definition',payload->'dashboard',
        'origin',from_area,'target',payload->'target') order by created_at)
        from public.flow_proposals where user_id=u and from_id='dashboard' and status='pending'),'[]'),
      'artifacts',coalesce((select jsonb_agg(x.artifact order by x.created_at desc) from (
        select m.artifact,m.created_at from public.messages m join public.conversations c on c.id=m.conversation_id
        where m.user_id=u and c.user_id=u and c.deleted_at is null and m.deleted_at is null
          and m.role='assistant' and m.artifact is not null order by m.created_at desc limit 12) x),'[]'));
  end if;
  -- Dashboard proposals are a structured page subtype. The generic page writer rejects
  -- these fields. Only the person's explicit dashboard decision can materialise them.
  if op='suggest' then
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
    insert into public.saved_dashboards(user_id,definition,created_at,updated_at)
      values(u,def,stamp,stamp) returning * into d;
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
  return jsonb_build_object('id',d.id,'version',d.version,'definition',d.definition);
end $$;
revoke all on function public.flow_dashboards(uuid,text,jsonb) from public,anon,authenticated;
