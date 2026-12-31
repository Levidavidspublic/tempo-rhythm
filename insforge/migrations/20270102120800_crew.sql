-- Only the server can call these operations. No bearer or model has an owner session.
create table public.crew_people(
  uid uuid primary key references auth.users on delete cascade,
  cap int not null default 0, reserved int not null default 0, day date
);
create table public.crew_agents(
  uid uuid references public.crew_people on delete cascade not null,
  id uuid primary key default gen_random_uuid(), name text not null, kind text not null,
  digest text unique, delegate boolean not null
);
create unique index crew_connected_name on public.crew_agents(uid,name) where digest is not null;
create table public.crew_tasks(
  uid uuid references public.crew_people on delete cascade not null,
  id uuid primary key default gen_random_uuid(), parent uuid, sender uuid, worker uuid not null,
  path uuid[] not null, brief jsonb not null, state text not null default 'review',
  shared boolean not null default false, answer text, due timestamptz not null, created timestamptz default clock_timestamp(),
  nonce text, unique(sender,nonce)
);
create index crew_by_person on public.crew_tasks(uid,created);
create table public.crew_events(
  uid uuid references public.crew_people on delete cascade not null,
  seq bigint generated always as identity, at timestamptz default clock_timestamp(),
  actor uuid, action text, task uuid, detail jsonb
);
create index crew_agent_activity on public.crew_events(actor,at) where actor is not null;
create table public.crew_projects(
  uid uuid references public.crew_people on delete cascade not null,
  id uuid primary key default gen_random_uuid(), worker uuid, brief jsonb, next_run timestamptz
);
create unique index crew_project_name on public.crew_projects(uid,(brief->>'project'));
alter table public.crew_people enable row level security;
alter table public.crew_agents enable row level security;
alter table public.crew_tasks enable row level security;
alter table public.crew_events enable row level security;
alter table public.crew_projects enable row level security;
revoke all on public.crew_people,public.crew_agents,public.crew_tasks,public.crew_events,public.crew_projects from public,anon,authenticated;

create function public.crew(u uuid,h text,op text,a jsonb) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare
  me public.crew_agents; target public.crew_agents; t public.crew_tasks;
  p public.crew_people; project public.crew_projects;
  k uuid := (a->>'id')::uuid; dest uuid := (a->>'to')::uuid;
  chain uuid[]:='{}'; deadline timestamptz; today date;
  price int; result text; info jsonb:=a-'digest'; now_at timestamptz;
begin
  if h is not null then
    select uid into u from public.crew_agents where digest=h;
    if not found or op not in ('offer','finish','get','cancel','inbox') then return '{"status":403}'; end if;
  end if;
  perform 1 from public.account_gate g join auth.users person on person.id=g.user_id
    where g.user_id=u and g.approval_status='approved' and g.is_active is not false
    and g.deleted_at is null and person.email_verified and coalesce(g.legacy_convex_id,'') not like 'agent:%' for share of g;
  if not found then return '{"status":403}'; end if;
  insert into public.crew_people(uid) values(u) on conflict do nothing;
  select * into p from public.crew_people where uid=u for update;
  if h is not null then
    select * into me from public.crew_agents where uid=u and digest=h;
    if not found then return '{"status":403}'; end if;
  end if;
  now_at:=clock_timestamp();
  -- The owner lock serializes writes. Reads and owner controls remain available.
  if h is not null and op in ('offer','finish','cancel') and exists (
    select from public.crew_events where actor=me.id and at>now_at-interval '1 minute' offset 19
  ) then return '{"status":429}'; end if;
  today:=(now_at at time zone 'UTC')::date;
  if p.day is distinct from today then
    update public.crew_people set day=today,reserved=0 where uid=u returning * into p;
  end if;
  -- A child cannot outlive its parent. Expire the entire waiting chain together.
  with recursive expired as (
    select id,parent from public.crew_tasks where uid=u and due<=now_at and state in ('review','working','waiting','return')
    union select x.id,x.parent from public.crew_tasks x join expired e on e.parent=x.id where x.uid=u
  ), changes as (
    update public.crew_tasks set state='failed' where uid=u and id in (select id from expired) returning id
  ) insert into public.crew_events(uid,task,action) select u,id,'expired' from changes;

  if op='list' then
    return jsonb_build_object('cap',p.cap,'reserved',p.reserved,
      'agents',array(select to_jsonb(x)-'digest'-'uid' from public.crew_agents x where uid=u and digest is not null order by name),
      'projects',array(select to_jsonb(x)-'uid' from public.crew_projects x where uid=u),
      'tasks',array(select to_jsonb(x)-'uid'-'nonce' from public.crew_tasks x where uid=u order by state in ('review','working','waiting','return') desc,created desc limit 100),
      'events',array(select to_jsonb(x)-'uid'-'detail' from public.crew_events x where uid=u order by seq desc limit 50));
  elsif op='register' then
    insert into public.crew_agents(uid,name,kind,digest,delegate)
      values(u,a->>'name',a->>'kind',a->>'digest',(a->>'delegate')::boolean) returning id into k;
  elsif op='cap' then
    update public.crew_people set cap=(a->>'cap')::int where uid=u;
  elsif op='stopRepeat' then
    update public.crew_projects set next_run=null where uid=u and id=k and next_run is not null;
    if not found then return '{"status":404}'; end if;
  elsif op='stopAll' then
    update public.crew_tasks set state='canceled' where uid=u and state in ('review','waiting','working','return');
    update public.crew_projects set next_run=null where uid=u;
  elsif op='revoke' then
    update public.crew_agents set digest=null where uid=u and id=k and digest is not null;
    if not found then return '{"status":404}'; end if;
    update public.crew_projects set next_run=null where uid=u and worker=k;
    with recursive affected as (
      select id,parent from public.crew_tasks where uid=u and k=any(path) and state in ('review','waiting','working','return')
      union select x.id,x.parent from public.crew_tasks x join affected f on x.id=f.parent where x.uid=u
    ) update public.crew_tasks set state='canceled' where uid=u and id in (select id from affected);
  elsif op='inbox' then
    return jsonb_build_object('ids',array(select id from public.crew_tasks where uid=u and worker=me.id and state='working'));
  elsif op='repeat' then
    for project in update public.crew_projects set next_run=now_at+interval '24 hours'
      where uid=u and next_run<=now_at returning * loop
      insert into public.crew_tasks(uid,worker,path,brief,due)
        values(u,project.worker,array[project.worker],project.brief,now_at+make_interval(mins=>(project.brief->>'minutes')::int)) returning id into k;
      insert into public.crew_events(uid,action,task) values(u,'scheduled',k);
    end loop;
    return '{}';
  else
    select * into t from public.crew_tasks where uid=u and id=k;
    if k is not null and (t.id is null or (h is not null and
      (me.id is distinct from t.sender and (me.id<>t.worker or not t.shared)))) then return '{"status":404}'; end if;
    if op='offer' then
      if h is not null then
        if not me.delegate then return '{"status":403}'; end if;
        select id into dest from public.crew_tasks where uid=u and sender=me.id and nonce=a->>'messageId';
        if found then return public.crew(null,h,'get',jsonb_build_object('id',dest)); end if;
        dest:=(a->>'to')::uuid;
        chain:=array[me.id];
        if k is not null then
          if t.worker<>me.id or t.state<>'working' then return '{"status":409}'; end if;
          chain:=t.path;
        end if;
      elsif k is not null then return '{"status":400}';
      end if;
      select * into target from public.crew_agents where uid=u and id=dest and digest is not null;
      if not found then return '{"status":404}'; end if;
      if (select count(*) from public.crew_tasks where uid=u and state in ('review','working','waiting','return'))>=100 then return '{"status":429}'; end if;
      if dest=any(chain) or cardinality(chain)>=5 then return '{"status":409}'; end if;
      deadline:=least(t.due,now_at+make_interval(mins=>(a->>'minutes')::int));
      if k is not null then update public.crew_tasks set state='waiting' where uid=u and id=k; end if;
      if h is null and a ? 'project' then
        insert into public.crew_projects as saved(uid,worker,brief,next_run) values(u,dest,a,
          case when (a->>'daily')::boolean then now_at+interval '24 hours' end)
        on conflict (uid,(brief->>'project')) do update
          set worker=excluded.worker, brief=excluded.brief, next_run=excluded.next_run
          -- A one-off job must not replace the scheduled job.
          where saved.next_run is null or excluded.next_run is not null;
      end if;
      insert into public.crew_tasks(uid,parent,sender,worker,path,brief,due,nonce)
        values(u,k,me.id,dest,chain||dest,a,deadline,a->>'messageId') returning * into t;
      k:=t.id;
    elsif t.id is null then return '{"status":404}';
    elsif op='approve' and t.state='review' then
      price:=(t.brief->>'cents')::int;
      if price>p.cap-p.reserved then return '{"status":409}'; end if;
      update public.crew_people set reserved=reserved+price where uid=u;
      select * into target from public.crew_agents where uid=u and id=t.worker and digest is not null;
      if not found then raise exception 'inactive'; end if;
      -- Built-in workers only draft. No interpretation of the text as commands.
      if target.kind<>'outside' then
        result:=target.kind||' draft · '||(t.brief->>'deliverable')||E'\n'||(t.brief->>'goal')||E'\n'||coalesce(t.brief->>'file','');
      end if;
      update public.crew_tasks set shared=true,state=case when result is null then 'working' else 'return' end,answer=result where uid=u and id=k;
    elsif op='finish' and me.id=t.worker and t.state='working' then
      update public.crew_tasks set state='return',answer=a->>'result' where uid=u and id=k;
    elsif op='release' and t.state='return' then
      update public.crew_tasks set state='completed' where uid=u and id=k;
      update public.crew_tasks set state='working' where uid=u and id=t.parent and state='waiting';
    elsif op='cancel' and t.state in ('review','waiting','working','return') then
      with recursive family as (
        select id,parent from public.crew_tasks where uid=u and id=k
        union select x.id,x.parent from public.crew_tasks x join family f on x.id=f.parent or x.parent=f.id where x.uid=u and x.state in ('review','working','waiting','return')
      ) update public.crew_tasks set state='canceled' where uid=u and id in (select id from family);
    elsif op<>'get' then return '{"status":409}';
    end if;
    if op<>'get' then insert into public.crew_events(uid,actor,action,task,detail) values(u,me.id,op,k,info); end if;
    select * into t from public.crew_tasks where uid=u and id=k;
    return jsonb_build_object('id',k,'state',t.state,'brief',t.brief,'due',t.due,'contextId',t.brief->>'contextId',
      'answer',case when t.state='completed' then t.answer end);
  end if;
  insert into public.crew_events(uid,actor,action,task,detail) values(u,me.id,op,k,info);
  return jsonb_build_object('id',k);
end $$;
revoke all on function public.crew(uuid,text,text,jsonb) from public,anon,authenticated;

create function public.crew_tick() returns jsonb language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare person uuid;
begin
  for person in select distinct uid from public.crew_projects p
    join public.account_gate g on g.user_id=p.uid join auth.users owner_row on owner_row.id=p.uid
    where next_run<=now() and g.approval_status='approved' and g.is_active is not false
      and g.deleted_at is null and owner_row.email_verified and coalesce(g.legacy_convex_id,'') not like 'agent:%'
    order by uid limit 50 loop
    perform public.crew(person,null,'repeat','{}');
  end loop;
  return '{}';
end $$;
revoke all on function public.crew_tick() from public,anon,authenticated;
