-- Progress updates: a working agent says how it is going without being asked
-- (docs/specs/tempo-wave/wave3.md, updates, U1 to U7). Additive only. Undo: insforge/undo/updates_agents.sql
-- Server only: u is the owner the server read from the session. The all-zero id stands for the server itself.
-- Jobs, rooms and proposals are only read here, without a lock, so a tick never makes the jobs worker wait.
create table public.update_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  -- 0: no updates in between. Start, needs a yes and done still come.
  every_minutes smallint not null default 15 check (every_minutes in (0,15,30,60)),
  version integer not null default 1,
  -- What was already over by then gets no update.
  since bigint not null default 0,
  created_at bigint not null,
  updated_at bigint not null
);

create table public.agent_updates (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  -- The order in which they were written. A tick that comes late can carry an older moment.
  seq bigint generated always as identity,
  user_id uuid not null references auth.users(id) on delete cascade,
  who_kind text not null check (who_kind in ('job','room')),
  -- The job or the room that a tap opens. No foreign key: its lock would make the jobs worker skip a turn.
  who_id uuid not null,
  -- One job, or one agent in one room.
  who_key text not null,
  handle text,
  name text not null,
  kind text not null check (kind in ('start','working','needs_yes','done')),
  run text not null,
  -- The moment that was due. It can be earlier than "at", when Tempo was off.
  moment bigint not null default 0,
  -- Rooms only: how many answers the agent had given, and how it ended.
  turn bigint,
  ended text,
  body text not null check (length(body) between 1 and 280),
  at bigint not null,
  once_key text not null check (length(once_key) between 1 and 200),
  created_at bigint not null,
  updated_at bigint not null,
  deleted_at bigint
);
create unique index agent_updates_once on public.agent_updates(user_id, once_key);
create index agent_updates_newest on public.agent_updates(user_id, at desc, seq desc) where deleted_at is null;
create index agent_updates_who on public.agent_updates(user_id, who_key, seq desc) where deleted_at is null;

alter table public.update_settings enable row level security;
alter table public.agent_updates enable row level security;
revoke all on public.update_settings, public.agent_updates from public, anon, authenticated;

-- People who used jobs or rooms before today do not get news about work that is long over.
insert into public.update_settings(user_id,since,created_at,updated_at)
  select x.user_id,s.stamp,s.stamp,s.stamp
  from (select user_id from public.harness_runs union select user_id from public.room_agents) x
  join auth.users a on a.id=x.user_id
  cross join (select floor(extract(epoch from clock_timestamp())*1000)::bigint as stamp) s;

create function public.updates_ms(t timestamptz) returns bigint
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select floor(extract(epoch from t) * 1000)::bigint
$$;

-- The person's own words on one line, cut when they are long.
create function public.updates_clip(words text, longest integer) returns text
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select case when length(t) > longest then rtrim(left(t,longest-1)) || '…' else t end
  from (select btrim(regexp_replace(words,'[[:space:]]+',' ','g')) t) x
$$;

create function public.updates_json(x public.agent_updates) returns jsonb
language sql stable set search_path = pg_catalog, pg_temp as $$
  select case when x.id is not null then jsonb_build_object('id',x.id,'who',jsonb_build_object('kind',x.who_kind,
    'id',x.who_id,'handle',x.handle,'name',x.name),'kind',x.kind,'body',x.body,'at',x.at) end
$$;

-- U4: what a job can truthfully say, from its saved row. Never the worker's own reason: a model wrote that.
-- "again": an earlier update already said that it started.
create function public.updates_job_says(j public.harness_runs, kind text, undone boolean, again boolean) returns text
language sql stable set search_path = pg_catalog, pg_temp as $$
  select case
    when kind = 'needs_yes' and j.status = 'waiting' then 'The plan for ' || goal || ' is ready. I need your yes before I start.'
    when kind = 'needs_yes' then 'I paused ' || goal || part || '. The job says why, and I need your yes to go on.'
    when kind = 'done' and undone then 'You took back the draft from ' || goal || '. The job is over.'
    when kind = 'done' and j.status = 'done' then 'I finished ' || goal || case when total > 1 then ', all ' || total || ' steps' else '' end
      || '. There is a draft for you to check.'
    when kind = 'done' and j.deferred then 'You said not now to ' || goal || '. I have not started it.'
    when kind = 'done' then goal || ' is stopped' || case when j.completed = 0 then '. No step was finished.'
      else part || '. What I finished is saved.' end
    when kind = 'start' and not again and j.completed = 0 then 'I started ' || goal || '. Step 1 of ' || total || ' is ' || step || '.'
    when j.completed = total and kind = 'start' and again then 'I picked up ' || goal || ' again. The steps are finished, and I am checking the draft.'
    when j.completed = total then case when total = 1 then 'The one step of ' || goal || ' is' else 'All ' || total || ' steps of ' || goal || ' are' end
      || ' finished. I am checking the draft now.'
    when kind = 'start' and again then 'I picked up ' || goal || ' again at step ' || j.completed+1 || ' of ' || total || ', ' || step || '. ' || so_far
    else 'I am on step ' || j.completed+1 || ' of ' || total || ' of ' || goal || ': ' || step || '. ' || so_far
  end
  from (select *,' with ' || j.completed || ' of ' || total || case when total = 1 then ' step' else ' steps' end || ' finished' as part,
      case j.completed when 0 then 'No step is finished yet' when 1 then 'So far 1 step is finished' else 'So far ' || j.completed || ' steps are finished' end
        || ' and ' || total-j.completed || case when total-j.completed = 1 then ' is left.' else ' are left.' end as so_far
    from (select '“' || public.updates_clip(j.goal,80) || '”' as goal, jsonb_array_length(j.plan) as total,
      -- Older plans hold plain text.
      '“' || public.updates_clip(coalesce(j.plan->j.completed->>'text',j.plan->>j.completed),100) || '”' as step) a) b
$$;

-- Every agent of one person's rooms with what its saved rows say now.
create function public.updates_agents(u uuid) returns table(
  agent uuid, room uuid, handle text, name text, title text, gone boolean, turn bigint, card uuid, asks boolean, busy boolean, ended text, changed bigint)
language sql stable set search_path = pg_catalog, pg_temp as $$
  select g.id,g.room_id,g.handle,public.updates_clip(g.display_name,40),r.title,
    g.deleted_at is not null or r.archived_at is not null,
    (select count(*) from public.room_messages m where m.user_id=u and m.room_id=g.room_id
      and m.sender_kind='agent' and m.sender_handle=g.handle),
    c.id, c.id is not null or g.status='waiting', g.status='working' and not l.lost,
    case when l.lost then 'offline' when g.status in ('failed','offline') then g.status else 'idle' end,
    public.updates_ms(g.updated_at)
  from public.room_agents g
  join public.rooms r on r.user_id=u and r.id=g.room_id
  -- A call to an agent ends in time by itself. Past that, "working" was left behind by a server that went down.
  -- A webhook agent may answer much later.
  cross join lateral (select g.status='working' and g.kind <> 'webhook'
    and g.updated_at < clock_timestamp() - make_interval(secs => g.timeout_s + 300) as lost) l
  -- A card is about the agent it goes to, or else about the agent that asks.
  left join lateral (select p.id from public.room_approvals p where p.user_id=u and p.room_id=g.room_id and p.status='pending'
    and coalesce(p.payload->>'to',p.payload->>'from') = g.handle order by p.created_at desc,p.id desc limit 1) c on true
  where g.user_id=u
$$;

-- U2: the last moment that was due, counted from the start. Null before the first one, and with 0 minutes.
create function public.updates_moment(started bigint, every integer, now_ms bigint) returns bigint
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select case when every > 0 and now_ms - started >= every * 60000::bigint
    then now_ms - (now_ms - started) % (every * 60000::bigint) end
$$;

-- U3: writes one update, once. The key is <who>:<run>:<kind>:<moment>. Returns how many it wrote.
create function public.updates_save(u uuid, x public.agent_updates, now_ms bigint) returns integer
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare n integer; due bigint := coalesce(x.moment,0);
begin
  -- A moment that a later update already passed is over.
  if x.kind = 'working' and exists(select from public.agent_updates o where o.user_id=u and o.who_key=x.who_key
    and o.run=x.run and o.kind='working' and o.moment >= due) then return 0; end if;
  insert into public.agent_updates(user_id,who_kind,who_id,who_key,handle,name,kind,run,moment,turn,ended,body,at,once_key,created_at,updated_at)
    values(u,x.who_kind,x.who_id,x.who_key,x.handle,x.name,x.kind,x.run,due,x.turn,x.ended,x.body,now_ms,
      x.who_key||':'||x.run||':'||x.kind||':'||due,now_ms,now_ms)
    on conflict (user_id,once_key) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

create function public.updates_person(u uuid, now_ms bigint) returns integer
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  s public.update_settings;
  j public.harness_runs;
  g record;
  x public.agent_updates;
  blank public.agent_updates;
  last public.agent_updates;
  span public.agent_updates;
  undone boolean;
  wrote integer;
  made integer := 0;
begin
  insert into public.update_settings(user_id,created_at,updated_at) values(u,now_ms,now_ms) on conflict do nothing;
  -- A tick beside this one leaves this person to the first.
  select * into s from public.update_settings where user_id=u for update skip locked;
  if not found then return 0; end if;

  for j in select * from public.harness_runs where user_id=u order by created_at,id loop
    x := blank;
    x.who_kind := 'job';
    x.who_id := j.id;
    x.who_key := 'job:'||j.id;
    x.name := 'Tempo';
    -- Every change of a job adds one to its version, and a finished step adds one to both. So the difference
    -- stays the same for as long as it runs, and is new each time it starts, waits or ends.
    x.run := (j.version - j.completed)::text;
    x.kind := case when j.status in ('waiting','paused') then 'needs_yes' when j.status='running' then 'start' else 'done' end;
    undone := j.status='done' and exists(select from public.flow_proposals p
      where p.user_id=u and p.from_area='jobs' and p.from_id=j.id::text and p.status='undone');
    if undone then x.run := x.run||'-undone'; end if;
    continue when x.kind='done' and j.updated_at < s.since
      and not exists(select from public.agent_updates where user_id=u and who_key=x.who_key);
    x.body := public.updates_job_says(j,x.kind,undone,exists(select from public.agent_updates o
      where o.user_id=u and o.who_key=x.who_key and o.kind='start'));
    wrote := public.updates_save(u,x,now_ms);
    if x.kind='start' and wrote=0 then
      select public.updates_moment(o.at,s.every_minutes,now_ms) into x.moment from public.agent_updates o
        where o.user_id=u and o.who_key=x.who_key and o.run=x.run and o.kind='start';
      if x.moment is not null then
        x.kind := 'working';
        x.body := public.updates_job_says(j,x.kind,false,true);
        wrote := public.updates_save(u,x,now_ms);
      end if;
    end if;
    made := made + wrote;
  end loop;

  for g in select * from public.updates_agents(u) order by changed,agent loop
    x := blank;
    x.who_kind := 'room';
    x.who_id := g.room;
    x.who_key := 'room:'||g.agent;
    x.handle := g.handle;
    x.name := g.name;
    x.turn := g.turn;
    select * into last from public.agent_updates where user_id=u and who_key=x.who_key and deleted_at is null
      order by seq desc limit 1;
    -- The stretch of work it is in: it opens with a start and closes with a done. A yes in the middle keeps it open.
    select * into span from public.agent_updates where user_id=u and who_key=x.who_key and deleted_at is null
      and kind in ('start','done') order by seq desc limit 1;
    x.run := g.turn||'.'||coalesce(last.seq,0);
    if g.gone or not (g.asks or g.busy) then
      -- Over, or resting. An agent that said nothing yet only speaks up when something went wrong.
      x.kind := 'done';
      x.ended := case when g.gone then 'gone' else g.ended end;
      continue when case when last.id is not null and last.kind <> 'done' then false
        when g.gone or g.ended='idle' then true
        when last.id is null then g.changed < s.since
        else last.ended is not distinct from g.ended end;
      if span.kind='start' then x.run := span.run; end if;
      x.body := case
        when g.gone then g.name||' is no longer in “'||public.updates_clip(g.title,60)||'”. Its updates end here.'
        when g.ended='failed' then g.name||' ran into a problem in “'||public.updates_clip(g.title,60)||'”. It is not working now.'
        when g.ended='offline' then g.name||' did not answer in time in “'||public.updates_clip(g.title,60)||'”. It is not working now.'
        when g.turn > last.turn then g.name||' answered in “'||public.updates_clip(g.title,60)||'”. It is resting now.'
        else g.name||' stopped in “'||public.updates_clip(g.title,60)||'” without a new answer. It is resting now.' end;
    elsif g.asks then
      continue when g.card is null and last.kind='needs_yes';
      x.kind := 'needs_yes';
      x.run := coalesce(g.card::text,x.run);
      x.body := g.name||' needs your yes in “'||public.updates_clip(g.title,60)||'”. Until then it waits.';
    elsif span.kind='start' and span.turn=g.turn then
      x.moment := public.updates_moment(span.at,s.every_minutes,now_ms);
      continue when x.moment is null;
      x.kind := 'working';
      x.run := span.run;
      x.body := g.name||' is still working in “'||public.updates_clip(g.title,60)||'”. It started '
        ||(now_ms-span.at)/60000||' minutes ago and has not answered yet.';
    else
      x.kind := 'start';
      x.body := g.name||' started in “'||public.updates_clip(g.title,60)||'”. There is no answer yet.';
    end if;
    made := made + public.updates_save(u,x,now_ms);
  end loop;
  return made;
end $$;

-- Who is doing what: what needs a yes first, then what works, then what rests.
create function public.updates_map(u uuid) returns jsonb
language sql stable set search_path = pg_catalog, pg_temp as $$
  with who as (
    select 'job' as kind,j.id,null::text as handle,'Tempo' as name,'job:'||j.id as who_key,j.goal as doing,j.updated_at as changed,
      case when j.status='running' then 'working' when j.status in ('waiting','paused') or (j.status='done' and exists(
        select from public.flow_proposals p where p.user_id=u and p.from_area='jobs' and p.from_id=j.id::text and p.status='pending'))
        then 'needs_yes' else 'resting' end as state,
      (select o.at from public.agent_updates o where j.status='running' and o.user_id=u and o.who_key='job:'||j.id
        and o.kind='start' and o.run=(j.version-j.completed)::text) as started
    from public.harness_runs j where j.user_id=u
    union all
    select 'room',g.room,g.handle,g.name,'room:'||g.agent,g.title,g.changed,
      case when g.asks then 'needs_yes' when g.busy then 'working' else 'resting' end,
      case when g.busy and not g.asks and o.kind='start' and o.turn=g.turn then o.at end
    from public.updates_agents(u) g left join lateral (select n.kind,n.turn,n.at from public.agent_updates n
      where n.user_id=u and n.who_key='room:'||g.agent and n.deleted_at is null and n.kind in ('start','done') order by n.seq desc limit 1) o on true
    where not g.gone
  ), listed as (
    -- Finished jobs stay on the Jobs screen. Here the newest ten are enough.
    select *,row_number() over (partition by kind,state order by changed desc,who_key) as place from who
  )
  select coalesce(jsonb_agg(jsonb_build_object('who',jsonb_build_object('kind',w.kind,'id',w.id,'handle',w.handle,'name',w.name),
      'state',w.state,'doing',w.doing,'startedAt',w.started,'last',public.updates_json(l))
    order by array_position(array['needs_yes','working','resting'],w.state),w.changed desc,w.who_key),'[]')
  from listed w left join lateral (select o.* from public.agent_updates o where o.user_id=u and o.who_key=w.who_key
    and o.deleted_at is null order by o.seq desc limit 1) l on true
  where w.kind='room' or w.state <> 'resting' or w.place <= 10
$$;

create or replace function public.flow_updates(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  stamp bigint := public.updates_ms(clock_timestamp());
  s public.update_settings;
  mark public.agent_updates;
  who record;
  wanted integer;
  seen bigint;
  most integer;
  made integer := 0;
  failed integer := 0;
begin
  if u is null then raise insufficient_privilege; end if;
  if jsonb_typeof(a) is distinct from 'object' then return jsonb_build_object('error','validation'); end if;

  -- The server's own work. No account has the all-zero id.
  if (u = '00000000-0000-0000-0000-000000000000') <> (op is not distinct from '_tick') then raise insufficient_privilege; end if;
  if op = '_tick' then
    stamp := public.flow_proposal_int(a,'now');
    if stamp is null or stamp <= 0 then raise invalid_parameter_value; end if;
    for who in select g.user_id from public.account_gate g where public.connect_allowed(g.user_id)
        and (exists(select from public.harness_runs j where j.user_id=g.user_id)
          or exists(select from public.room_agents r where r.user_id=g.user_id)) order by g.user_id loop
      begin
        made := made + public.updates_person(who.user_id,stamp);
      exception when others then failed := failed+1; -- One person's trouble never silences the others.
      end;
    end loop;
    return jsonb_build_object('made',made,'failed',failed);
  end if;

  if not public.connect_allowed(u) then return jsonb_build_object('error','approval'); end if;

  if op = 'settings' then
    insert into public.update_settings(user_id,created_at,updated_at) values(u,stamp,stamp) on conflict do nothing;
    select * into s from public.update_settings where user_id=u for update;
    if coalesce(jsonb_typeof(a->'change'),'null') <> 'null' then
      if jsonb_typeof(a->'change') <> 'object' or (a->'change') - 'everyMinutes'::text <> '{}' then raise invalid_parameter_value; end if;
      wanted := public.flow_proposal_int(a->'change','everyMinutes');
      seen := public.flow_proposal_int(a,'version');
      if wanted is null or wanted not in (0,15,30,60) or seen is null then raise invalid_parameter_value; end if;
      -- A second tap asks for what is already there. Nothing changes.
      if wanted <> s.every_minutes then
        if seen <> s.version then return jsonb_build_object('error','stale'); end if;
        update public.update_settings set every_minutes=wanted,version=version+1,updated_at=stamp where user_id=u returning * into s;
      end if;
    end if;
    return jsonb_build_object('settings',jsonb_build_object('everyMinutes',s.every_minutes,'version',s.version));

  elsif op = 'list' then
    most := coalesce(public.flow_proposal_int(a,'limit'),50);
    if most not between 1 and 50 then raise invalid_parameter_value; end if;
    -- "before" is a time, or the id of the last update on the page before. Updates of one tick share their time.
    if jsonb_typeof(a->'before') = 'string' then
      select * into mark from public.agent_updates where user_id=u and id=(a->>'before')::uuid;
      if not found then return jsonb_build_object('error','missing'); end if;
    else
      mark.at := public.flow_proposal_int(a,'before');
      if mark.at <= 0 then raise invalid_parameter_value; end if;
      mark.seq := 0;
    end if;
    return jsonb_build_object('updates',(select coalesce(jsonb_agg(public.updates_json(x) order by x.at desc,x.seq desc),'[]')
      from (select o.* from public.agent_updates o where o.user_id=u and o.deleted_at is null
        and (mark.at is null or (o.at,o.seq) < (mark.at,mark.seq))
        order by o.at desc,o.seq desc limit most) x));

  elsif op = 'map' then
    return jsonb_build_object('agents',public.updates_map(u));
  end if;
  raise invalid_parameter_value;
exception when data_exception or check_violation or not_null_violation then
  return jsonb_build_object('error','validation');
end $$;

revoke execute on function
  public.updates_ms(timestamptz),
  public.updates_clip(text,integer),
  public.updates_json(public.agent_updates),
  public.updates_job_says(public.harness_runs,text,boolean,boolean),
  public.updates_agents(uuid),
  public.updates_moment(bigint,integer,bigint),
  public.updates_save(uuid,public.agent_updates,bigint),
  public.updates_person(uuid,bigint),
  public.updates_map(uuid),
  public.flow_updates(uuid,text,jsonb)
  from public, anon, authenticated;
