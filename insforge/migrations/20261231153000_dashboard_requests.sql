-- Undo in insforge/undo/dashboard_requests.sql. Existing boards have no request ID.
alter table public.saved_dashboards
  add column request_id uuid,
  add constraint saved_dashboards_owner_request unique (user_id,request_id);

create or replace function public.flow_dashboards(u uuid, op text, a jsonb) returns jsonb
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
