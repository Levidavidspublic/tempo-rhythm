create table public.table_talks (
  person uuid not null references auth.users(id) on delete cascade,
  id uuid not null,
  revision bigint not null default 1,
  body jsonb not null,
  started timestamptz not null default now(),
  primary key(person,id),
  check ((body->>'id')::uuid=id and jsonb_array_length(body->'members') between 2 and 6
    and (body->>'turns')::int between 2 and 24
    and (body->>'count')::int between 0 and (body->>'turns')::int
    and (body->>'cents')::int between 1 and 25
    and (body->>'used')::int between 0 and (body->>'cents')::int*10000)
);
alter table public.table_talks enable row level security;
revoke all on public.table_talks from public,anon,authenticated;

create function public.table_talk(u uuid, a jsonb) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare
  k uuid := (a->>'id')::uuid;
  expected bigint := (a->>'revision')::bigint;
  b jsonb := a->'talk';
  r public.table_talks;
  views jsonb := '{}';
  changed boolean := false;
  seat jsonb;
  m public.room_agents;
  source text := 'tabletalk:'||k;
  result jsonb;
begin
  perform 1 from public.account_gate g join auth.users h on h.id=g.user_id
    where g.user_id=u and g.approval_status='approved' and g.is_active is not false
      and g.deleted_at is null and h.email_verified and coalesce(g.legacy_convex_id,'') not like 'agent:%'
    for share of g;
  if not found then return '{"missing":true}'; end if;
  if a ? 'grantId' then
    perform 1 from public.mcp_tokens g where g.user_id=u and g.id=(a->>'grantId')::uuid
      and g.name='TT:'||(a->>'member')||':'||k::text and g.deleted_at is null and g.revoked_at is null for share;
    if not found then return '{"missing":true}'; end if;
  end if;
  if k is null then
    return jsonb_build_object('rooms',coalesce((select jsonb_agg(jsonb_build_object(
      'id',d.id,'title',d.title,'members',coalesce((select jsonb_agg(jsonb_build_object(
        'id',x.id,'name',x.display_name,'handle',x.handle,'external',x.kind<>'builtin','version',x.version)
        order by x.handle) from public.room_agents x where x.room_id=d.id and x.user_id=u
        and x.deleted_at is null),'[]'))) from public.rooms d where d.user_id=u and d.archived_at is null),'[]'),
      'recent',coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'topic',t.body->>'topic') order by t.started desc)
        from public.table_talks t join public.rooms d on d.id=(t.body->>'room')::uuid
        where t.person=u and d.user_id=u and d.archived_at is null),'[]'));
  end if;
  if b is null then
    select * into r from public.table_talks where person=u and id=k;
    if not found then return '{"missing":true}'; end if;
    b:=r.body;
  end if;
  perform 1 from public.rooms where user_id=u and id=(b->>'room')::uuid and archived_at is null for share;
  if not found then return '{"missing":true}'; end if;
  if expected=0 or a->>'action' in ('open','next','outside') or a ? 'grantId' or a->>'proposal' is not null then
    for seat in select value from jsonb_array_elements(b->'members') loop
      select * into m from public.room_agents where user_id=u and room_id=(b->>'room')::uuid
        and id=(seat->>'id')::uuid and deleted_at is null and version=(seat->>'version')::bigint
        and handle=seat->>'handle' and (kind<>'builtin')=(seat->>'external')::boolean for share;
      if not found or views ? m.id::text then return '{"missing":true}'; end if;
      views:=views||jsonb_build_object(m.id::text,m.role);
    end loop;
  elsif b->>'state' is distinct from 'ended' then
    select exists (
      select from jsonb_array_elements(b->'members') s
      where not exists (
        select from public.room_agents x where x.user_id=u and x.room_id=(b->>'room')::uuid
          and x.id=(s->>'id')::uuid and x.deleted_at is null and x.version=(s->>'version')::bigint
          and x.handle=s->>'handle' and (x.kind<>'builtin')=(s->>'external')::boolean
      )
    ) into changed;
  end if;
  if a ? 'talk' then
    if expected=0 then
      insert into public.table_talks(person,id,body) values(u,k,b)
        on conflict do nothing returning * into r;
    else
      update public.table_talks set body=b,revision=revision+1
        where person=u and id=k and revision=expected and body->>'room'=b->>'room'
        and body->'members'=b->'members' returning * into r;
    end if;
    if not found then return '{"conflict":true}'; end if;
    if a->>'proposal' is not null then
      result:=public.flow_proposal(u,'propose',jsonb_build_object(
        'from',jsonb_build_object('area','rooms','id',source),
        'items',jsonb_build_array(jsonb_build_object('kind','page','title','Table talk',
          'payload',jsonb_build_object('title','Table talk','body',a->>'proposal'),'confidence',0.5))));
      if result ? 'error' then raise exception 'unavailable'; end if;
    end if;
  end if;
  return jsonb_build_object('talk',r.body,'revision',r.revision,'views',views,'membersChanged',changed,
    'cards',coalesce((select jsonb_agg(public.flow_proposal_json(p) order by p.created_at)
      from public.flow_proposals p where p.user_id=u and p.from_id=source and p.kind='page'),'[]'));
end $$;
revoke execute on function public.table_talk(uuid,jsonb) from public,anon,authenticated;

-- Only a dedicated A2A grant for this exact talk and outside member.
create function public.table_talk_guest(h text,k uuid) returns jsonb
language sql security invoker set search_path=pg_catalog,pg_temp as $$
  select coalesce((select jsonb_build_object('person',g.user_id,'room',m.room_id,
    'member',m.id,'grantId',g.id)
    from public.mcp_tokens g join public.room_agents m on m.user_id=g.user_id
      and g.name='TT:'||m.id::text||':'||k::text
    join public.table_talks t on t.person=g.user_id and t.id=k and t.body->>'room'=m.room_id::text
    where g.token_hash=h and g.deleted_at is null and g.revoked_at is null
      and m.kind<>'builtin' and m.deleted_at is null and t.body->>'state'='open'),'{}'::jsonb)
$$;
revoke execute on function public.table_talk_guest(text,uuid) from public,anon,authenticated;
