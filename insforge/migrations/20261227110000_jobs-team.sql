-- The app and its scheduler are stopped while this runs (docs/contracts/tempo-run.md, database changes).
-- Undo with insforge/undo/jobs_team.sql. One goal for two agents (docs/specs/tempo-wave/agents-b.md).
-- A team is three jobs: a parent for the goal and one child for each agent of a room. They are ordinary rows,
-- so the scheduler, the leases, the saved steps, the versions, the draft and the updates are the ones of every job.
-- The undo keeps the columns and the teams, and "undone" says where each one was. This file puts them back there.
-- The order of the locks, here, in the undo and in every function: the jobs, the settings of the updates, the plans,
-- the updates. The tick of the updates goes this way.
lock table public.harness_runs, public.update_settings, public.agent_updates in access exclusive mode;
-- The guard of the undo. After older undos it can also sit on a table that was put aside.
do $$
declare t record;
begin
  for t in select tgrelid::regclass as kept from pg_trigger where tgname='jobs_team_guard' and not tgisinternal loop
    execute format('drop trigger jobs_team_guard on %s',t.kept);
  end loop;
end $$;
drop function if exists public.jobs_team_guard();
-- The agent as the planner saw it: n (1 or 2), id, handle, name, role, instructions. "short" has the labels of the
-- updates: name, who, part and team. The server cuts them between whole characters, which SQL cannot see.
-- Only a parent has it. The browser makes one for each start, so a repeated start finds the same team.
-- Only while this file is undone: where the job was.
alter table public.harness_runs
  add column if not exists parent uuid,
  
  
  add column if not exists agent jsonb,
  
  add column if not exists team_key uuid,
  
  add column if not exists undone text;
alter table public.harness_steps
  add column if not exists asks boolean not null default false,
  add column if not exists allowed_at bigint;
alter table public.harness_runs
  drop constraint if exists harness_runs_parent,
  drop constraint if exists harness_runs_team;
alter table public.harness_runs
  add constraint harness_runs_parent foreign key (user_id,parent) references public.harness_runs(user_id,id) on delete cascade,
  add constraint harness_runs_team check (
    (parent is null) = (agent is null) and (parent is null or team_key is null)
    and (team_key is null or plan = '[{"action":"join","text":"Put both parts together"}]'));
create unique index if not exists jobs_team_once on public.harness_runs(user_id,team_key);
create unique index if not exists jobs_team_agent on public.harness_runs(parent,(agent->>'n')) where parent is not null;

-- Who is planning a start now. One start is planned, and paid for, once. A server that died loses its place in time.
-- It holds no words of a person, and goes with the person: by the row of the settings, because a key to auth.users
-- would make the undo lock every account.
create table public.jobs_team_plans (
  user_id uuid not null references public.update_settings(user_id) on delete cascade,
  key uuid not null,
  lease uuid not null default gen_random_uuid(),
  until timestamptz not null default clock_timestamp()+interval '15 minutes',
  primary key (user_id,key)
);
alter table public.jobs_team_plans enable row level security;
revoke all on public.jobs_team_plans from public, anon, authenticated;

-- The one step of a parent is ours and fixed by the check above. Every other plan is checked as before.
drop trigger jobs_validate_plan on public.harness_runs;
create trigger jobs_validate_plan before insert or update of plan on public.harness_runs
  for each row when (new.team_key is null) execute function public.jobs_validate_plan();

-- The number of the step that needs a yes now. Null when the next step needs none, or has it.
create function public.jobs_team_asks(r public.harness_runs) returns integer
language sql stable set search_path=pg_catalog,pg_temp as $$
  select position from public.harness_steps where user_id=r.user_id and run_id=r.id
    and position=r.completed+1 and asks and allowed_at is null
$$;

create or replace function public.jobs_json(r public.harness_runs) returns jsonb
language sql stable set search_path=pg_catalog,pg_temp as $$
 select jsonb_build_object('id',r.id,'goal',r.goal,'doneWhen',r.done_when,'plan',r.plan,
   'status',r.status,'completed',r.completed,'version',r.version,'createdAt',r.created_at,'updatedAt',r.updated_at,
   'pauseReason',r.pause_reason,'deferred',r.deferred,'limitation',r.limitation)
   || case when r.team_key is not null then '{"team":true}' when r.parent is null then '{}'
     else jsonb_build_object('parent',r.parent,'agent',r.agent-'{instructions,short}'::text[],
       'asks',(select position from public.harness_steps where user_id=r.user_id and run_id=r.id and asks),
       'asking',r.status='paused' and public.jobs_team_asks(r) is not null) end
$$;

-- What the parent does follows from its children. The caller holds the parent's lock.
-- Parked: it is running and its lease never ends, so the scheduler passes it by.
create function public.jobs_team_settle(u uuid, team uuid, stamp bigint) returns void
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare
  open boolean;
  made boolean;
  next text;
begin
  select bool_or(status not in ('done','stopped')),bool_or(status='done') into open,made
    from public.harness_runs where user_id=u and parent=team;
  next := case when open or made then 'running' else 'stopped' end;
  -- A lease that was out for the join is over: an agent went on, so that draft would be too early.
  update public.harness_runs p set status=next,lease=null,
      lease_until=case when open then 'infinity'::timestamptz end,
      version=version+case when p.status=next then 0 else 1 end,
      updated_at=case when p.status=next then p.updated_at else stamp end,
      pause_reason=case when next='stopped' then 'Both agents are stopped, so there is no draft. What they finished is saved.' end
    where user_id=u and id=team;
end $$;

-- The two built-in agents of each room, for the choice on the screen and for the start.
create function public.jobs_team_rooms(u uuid) returns table(id uuid,title text,changed timestamptz,agents jsonb,ready boolean)
language sql stable set search_path=pg_catalog,pg_temp as $$
  select r.id,r.title,r.updated_at,g.agents,g.n=2 and g.roles=2
  from public.rooms r cross join lateral (
    select count(*) as n,count(distinct nullif(lower(k.role),'')) as roles,
      jsonb_agg(jsonb_build_object('id',x.id,'handle',x.handle,'name',x.display_name,'role',x.role,'instructions',x.instructions)
        order by x.created_at,x.id) as agents
    from public.room_agents x
    -- Only for the comparison: without the format characters (Unicode Cf, all of them), and with white space made one.
    cross join lateral (select btrim(regexp_replace(regexp_replace(x.role,
      '[\u00ad\u0600-\u0605\u061c\u06dd\u070f\u0890-\u0891\u08e2\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u206f\ufeff\ufff9-\ufffb\U000110bd\U000110cd\U00013430-\U0001343f\U0001bca0-\U0001bca3\U0001d173-\U0001d17a\U000e0001\U000e0020-\U000e007f]+','','g'),
      '[\s\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+',' ','g')) as role) k
    where x.user_id=u and x.room_id=r.id and x.deleted_at is null
      and x.kind='builtin' and nullif(x.connection_ref,'') is null) g
  where r.user_id=u and r.archived_at is null
$$;

create function public.jobs_team_start(u uuid, a jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare
  p public.harness_runs;
  c public.harness_runs;
  stamp bigint := floor(extract(epoch from clock_timestamp())*1000);
  part jsonb;
begin
  -- Only who holds the place now may save. Who comes too late hears what became of this start.
  delete from public.jobs_team_plans where user_id=u and lease=(a->>'lease')::uuid and until>=clock_timestamp();
  if not found then return public.flow_jobs(u,'_team',a||'{"wait":true}'); end if;
  -- The team is made of the agents that the plan was made with. They must still be there.
  if (select count(*) from public.rooms r join public.room_agents x on x.user_id=u and x.room_id=r.id and x.deleted_at is null
      where r.user_id=u and r.id=(a->>'room')::uuid and r.archived_at is null
        and x.id in ((a#>>'{parts,0,agent,id}')::uuid,(a#>>'{parts,1,agent,id}')::uuid))<>2 then
    return '{"error":"conflict"}';
  end if;
  insert into public.harness_runs(user_id,goal,plan,team_key,created_at,updated_at)
    values(u,btrim(public.flow_proposal_text(a,'goal',500,true)),'[{"action":"join","text":"Put both parts together"}]',
      (a->>'key')::uuid,stamp,stamp) returning * into p;
  insert into public.harness_steps(user_id,run_id,position,action_id,instruction)
    values(u,p.id,1,'join','Put both parts together');
  for i in 1..2 loop
    part := a->'parts'->(i-1);
    insert into public.harness_runs(user_id,goal,plan,limitation,parent,agent,created_at,updated_at)
      values(u,btrim(public.flow_proposal_text(part,'goal',500,true)),part->'plan',part->>'limitation',p.id,
        (part->'agent')||jsonb_build_object('n',i),stamp,stamp) returning * into c;
    insert into public.harness_steps(user_id,run_id,position,action_id,instruction)
      select u,c.id,n,step->>'action',step->>'text' from jsonb_array_elements(c.plan) with ordinality s(step,n);
  end loop;
  -- Always exactly one step waits for a yes: one that writes a message, or else the second agent's last step.
  update public.harness_steps set asks=true where id=(
    select s.id from public.harness_steps s join public.harness_runs r on r.user_id=u and r.id=s.run_id
    where r.parent=p.id order by s.action_id='message' desc,r.agent->>'n' desc,s.position desc limit 1);
  return jsonb_build_object('run',public.jobs_json(p));
end $$;

alter function public.flow_jobs(uuid,text,jsonb) rename to jobs_team_base;
create function public.flow_jobs(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare
  p public.harness_runs;
  r public.harness_runs;
  reply jsonb;
  stamp bigint := floor(extract(epoch from clock_timestamp())*1000);
  asking integer;
  step integer;
  next text;
  place record;
  mine uuid;
  busy boolean;
begin
  if u is null then raise insufficient_privilege; end if;
  -- The jobs before the plans, as in the undo.
  if op like '\_team%' then lock table public.harness_runs in access share mode; end if;

  if op='team_rooms' then
    return jsonb_build_object('rooms',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'title',title,'ready',ready,
      'agents',(select coalesce(jsonb_agg(x-'instructions'),'[]') from jsonb_array_elements(agents) x)) order by changed desc,id),'[]')
      from public.jobs_team_rooms(u) where agents is not null));
  elsif op='_team' then
    -- What the planner may know, for the first who asks with this key. Who comes beside it waits, and never plans.
    if not a ? 'wait' then
      insert into public.update_settings(user_id,created_at,updated_at) values(u,stamp,stamp) on conflict do nothing;
      delete from public.jobs_team_plans where user_id=u and until<clock_timestamp();
      insert into public.jobs_team_plans(user_id,key) values(u,(a->>'key')::uuid) on conflict do nothing returning lease into mine;
    end if;
    -- First the plan, then the team: a start that is saved between the two is seen.
    busy := exists(select from public.jobs_team_plans where user_id=u and key=(a->>'key')::uuid and until>=clock_timestamp());
    select * into p from public.harness_runs where user_id=u and team_key=(a->>'key')::uuid;
    if found then reply := jsonb_build_object('run',public.jobs_json(p));
    elsif busy and mine is null then reply := '{"busy":true}';
    elsif a ? 'wait' then reply := '{"error":"unavailable"}';
    else
      select * into place from public.jobs_team_rooms(u) where id=(a->>'room')::uuid;
      if place.ready and mine is not null then return jsonb_build_object('agents',place.agents,'lease',mine); end if;
      reply := jsonb_build_object('error',case when place.id is null then 'missing' when place.ready then 'unavailable' else 'conflict' end);
    end if;
    delete from public.jobs_team_plans where user_id=u and lease=mine;
    return reply;
  elsif op='_team_free' then
    delete from public.jobs_team_plans where user_id=u and lease=(a->>'lease')::uuid;
    return '{}';
  elsif op='_team_start' then
    return public.jobs_team_start(u,a);
  elsif op='_claim' then
    reply := public.jobs_team_base(u,op,a);
    if reply ? 'error' then return reply; end if;
    select jsonb_build_object('work',coalesce(jsonb_agg(item || case
      when x.parent is not null then jsonb_build_object('agent',x.agent-'short',
        'teamGoal',(select t.goal from public.harness_runs t where t.user_id=x.user_id and t.id=x.parent))
      when x.team_key is not null then jsonb_build_object('parts',(
        select jsonb_agg(jsonb_build_object('name',c.agent->>'name','role',c.agent->>'role','goal',c.goal,'status',c.status,'reason',c.pause_reason,
          'steps',(select jsonb_agg(jsonb_build_object('text',s.instruction,'result',s.result) order by s.position)
            from public.harness_steps s where s.user_id=c.user_id and s.run_id=c.id)) order by c.agent->>'n')
        from public.harness_runs c where c.user_id=x.user_id and c.parent=x.id))
      else '{}' end order by n),'[]')) into reply
    from jsonb_array_elements(reply->'work') with ordinality as work(item,n)
    join public.harness_runs x on x.id=(item->>'id')::uuid and x.user_id=(item->>'owner')::uuid;
    return reply;
  end if;

  if op in ('approve','stop','resume','_save','_pause','_finish') and a->>'id' is not null then
    select * into r from public.harness_runs where user_id=u and id=(a->>'id')::uuid;
  end if;
  -- Every single job goes where it always went.
  if r.id is null or (r.parent is null and r.team_key is null) then return public.jobs_team_base(u,op,a); end if;

  -- The parent first, always, so that two agents of one team never wait for each other.
  select * into p from public.harness_runs where user_id=u and id=coalesce(r.parent,r.id) for update;
  select * into r from public.harness_runs where user_id=u and id=r.id for update;
  if p.id is null or r.id is null then return '{"error":"missing"}'; end if;

  if op in ('approve','stop','resume') then
    if public.flow_proposal_int(a,'version') is null then return '{"error":"validation"}'; end if;
    if (a->>'version')::bigint <> r.version then return '{"error":"stale"}'; end if;
  end if;

  if r.id=p.id then
    -- The model's page, a failed join and the next try are those of every job.
    if op in ('_save','_pause','_finish') or (op='resume' and p.status='paused' and not a ? 'step') then
      return public.jobs_team_base(u,op,a);
    end if;
    next := case when op='approve' and p.status='waiting' then 'running'
      when op='stop' and p.status='waiting' then 'stopped'
      when op='resume' and p.status='stopped' and p.deferred and not a ? 'step' then 'waiting' end;
    if next is null then return '{"error":"conflict"}'; end if;
    update public.harness_runs c set status=case when next='running' and public.jobs_team_asks(c) is not null then 'paused' else next end,
      deferred=next='stopped',version=version+1,updated_at=stamp where user_id=u and (id=p.id or parent=p.id);
    update public.harness_runs set status=next,lease_until=case when next='running' then 'infinity'::timestamptz end
      where user_id=u and id=p.id returning * into p;
    return jsonb_build_object('run',public.jobs_json(p));
  end if;

  asking := public.jobs_team_asks(r);
  if op='_save' then
    if asking is not null then return '{"error":"stale"}'; end if;
    reply := public.jobs_team_base(u,op,a);
    if reply ? 'error' then return reply; end if;
    select * into r from public.harness_runs where user_id=u and id=r.id;
    -- A child makes no draft of its own. Its last step ends it.
    update public.harness_runs set status=case when r.completed=jsonb_array_length(r.plan) then 'done'
        when public.jobs_team_asks(r) is not null then 'paused' else 'running' end,lease=null,lease_until=null
      where user_id=u and id=r.id returning * into r;
  elsif op='_pause' then
    reply := public.jobs_team_base(u,op,a);
    if reply ? 'error' then return reply; end if;
    select * into r from public.harness_runs where user_id=u and id=r.id;
  else
    -- Before the first yes the plan is one, and after the join the result is.
    if op not in ('stop','resume') or p.status in ('waiting','done') or p.deferred then return '{"error":"conflict"}'; end if;
    if op='stop' and r.status in ('running','paused') and not a ? 'step' then next := 'stopped';
    elsif op='resume' and a ? 'step' then
      -- The yes: for this job, this version and this step.
      step := public.flow_proposal_int(a,'step');
      if step is null then return '{"error":"validation"}'; end if;
      if r.status<>'paused' or step is distinct from asking then return '{"error":"stale"}'; end if;
      update public.harness_steps set allowed_at=stamp where user_id=u and run_id=r.id and position=step;
      next := 'running';
    elsif op='resume' and asking is null and r.status in ('stopped','paused') then next := 'running';
    -- Going on is not the yes. It asks again.
    elsif op='resume' and r.status='stopped' then next := 'paused';
    else return '{"error":"conflict"}'; end if;
    update public.harness_runs set status=next,version=version+1,updated_at=stamp,lease=null,lease_until=null,
        -- The draft says that it had failed before the person stopped it.
        pause_reason=case when next='stopped' then pause_reason end
      where user_id=u and id=r.id returning * into r;
  end if;
  -- A yes is over when its step stops or fails before it is finished.
  if r.status in ('stopped','paused') then
    update public.harness_steps set allowed_at=null where user_id=u and run_id=r.id and result is null and allowed_at is not null;
  end if;
  perform public.jobs_team_settle(u,p.id,stamp);
  return jsonb_build_object('run',public.jobs_json(r));
exception when data_exception or check_violation or not_null_violation then
  return '{"error":"validation"}';
end $$;

-- A label of a team: its goal, or who it is. A row without labels has its goal, its name, or Tempo.
create function public.jobs_team_label(j public.harness_runs, what text) returns text
language sql stable set search_path=pg_catalog,pg_temp as $$
  select coalesce((select c.agent#>>array['short',what] from public.harness_runs c
      where c.user_id=j.user_id and c.parent is not null and j.id in (c.id,c.parent) order by c.agent->>'n' limit 1),
    case when what='who' then public.updates_clip(j.agent->>'name',28) else public.updates_clip(j.goal,80) end,'Tempo')
$$;
-- The words of every job, with the goal cut between whole characters.
create function public.jobs_team_words(j public.harness_runs, words text) returns text
language sql stable set search_path=pg_catalog,pg_temp as $$
  select replace(words,public.updates_clip(j.goal,80),public.jobs_team_label(j,case when j.parent is null then 'team' else 'part' end))
$$;

-- What a running team does now, for the page of agents only: who works, and when nobody does, who waits for a yes.
create function public.jobs_team_goes(j public.harness_runs) returns text
language sql stable set search_path=pg_catalog,pg_temp as $$
  select case when j.lease_until is distinct from 'infinity' then 'I am putting both parts of '||g.goal||' together.' else (
    select string_agg(coalesce(c.agent#>>'{short,name}','Tempo'),' and ' order by c.agent->>'n')
      ||case when c.status='running' then ' work' else ' wait' end||case when count(*)=1 then 's' else '' end
      ||case when c.status='running' then ' on ' else ' for your yes for ' end||g.goal||'.'
    from public.harness_runs c where c.user_id=j.user_id and c.parent=j.id and c.status in ('running','paused')
    group by c.status order by c.status='running' desc limit 1) end
  from (select '“'||public.jobs_team_label(j,'team')||'”' as goal) g
$$;

-- The updates are written as for every job. A team only says who it is, and leaves out what is said elsewhere.
-- A saved line of the team itself says what happened. It names no agent and nothing that can change later.
create function public.jobs_team_update() returns trigger
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare
  j public.harness_runs;
  p public.harness_runs;
  goal text;
  words text;
  asking integer;
begin
  select * into j from public.harness_runs where user_id=new.user_id and id=new.who_id;
  if j.parent is null and j.team_key is null then return new; end if;
  goal := public.jobs_team_words(j,'“'||public.updates_clip(j.goal,80)||'”');
  words := public.jobs_team_words(j,new.body);
  if j.parent is not null then
    select * into p from public.harness_runs where user_id=j.user_id and id=j.parent;
    if p.status='waiting' or p.deferred then return null; end if;
    asking := case when j.status='paused' then public.jobs_team_asks(j) end;
    new.name := public.jobs_team_label(j,'who');
    new.handle := j.agent->>'handle';
    words := case when asking is null then new.name||': '||words
      else new.name||' needs your yes for step '||asking||' of '||jsonb_array_length(j.plan)||' of '||goal||': '||(j.plan->(asking-1)->>'text')||'.' end;
  elsif new.kind='working' then return null;
  elsif new.kind='start' then
    words := 'Work on '||goal||case when exists(select from public.agent_updates o where o.user_id=j.user_id and o.who_key=new.who_key
      and o.kind='start') then ' went on.' else ' started.' end;
  elsif new.kind='needs_yes' and j.status='paused' then
    words := 'Putting both parts of '||goal||' together did not work. Open the job to try again.';
  elsif new.kind='done' and j.status='stopped' and not j.deferred then
    words := 'Work on '||goal||' stopped, without a draft. What was finished is saved.';
  end if;
  -- One odd row never stops the updates of the others: it keeps the words of every job.
  if length(words) between 1 and 280 then new.body := words; end if;
  return new;
end $$;
create trigger jobs_team_update before insert on public.agent_updates
  for each row when (new.who_kind='job') execute function public.jobs_team_update();

-- A needed yes and the end also go to the coach's messages, with all the limits those have. The plan's own yes does not:
-- the person is looking at it. A draft that was taken back is no second end.
create function public.jobs_team_tell() returns trigger
language plpgsql set search_path=pg_catalog,pg_temp as $$
begin
  -- Every yes and every stop holds the parent. So a message is never queued beside the answer to it.
  perform from public.harness_runs p where p.user_id=new.user_id and p.id=(select coalesce(j.parent,j.id)
    from public.harness_runs j where j.user_id=new.user_id and j.id=new.who_id) for key share;
  if exists(select from public.harness_runs j where j.user_id=new.user_id and j.id=new.who_id
    and ((new.kind='needs_yes' and j.status='paused' and (j.parent is not null or j.team_key is not null))
      or (new.kind='done' and j.team_key is not null and not j.deferred
        and j.status in ('stopped','done') and new.run=(j.version-j.completed)::text))) then
    perform public.flow_reach('00000000-0000-0000-0000-000000000000'::uuid,'job',jsonb_build_object(
      'userId',new.user_id,'key',new.once_key,'body',new.body,'targetId',new.who_id));
  end if;
  return null;
end $$;
create trigger jobs_team_tell after insert on public.agent_updates
  for each row when (new.who_kind='job' and new.kind in ('needs_yes','done')) execute function public.jobs_team_tell();

-- What a message asked or told is over when that job goes on, stops or ends. One that waits goes, one that was sent is closed.
create function public.jobs_team_over() returns trigger
language plpgsql set search_path=pg_catalog,pg_temp as $$
begin
  delete from public.coach_outreach where user_id=new.user_id and kind='job' and target_id=new.id and state='waiting';
  update public.coach_outreach set state='opened',updated_at=floor(extract(epoch from clock_timestamp())*1000)
    where user_id=new.user_id and kind='job' and target_id=new.id and state in ('sent','snoozed');
  return null;
end $$;
create trigger jobs_team_over after update of status on public.harness_runs for each row
  when (old.status<>new.status and (new.parent is not null or new.team_key is not null)) execute function public.jobs_team_over();

alter function public.flow_updates(uuid,text,jsonb) rename to updates_team_base;
create function public.flow_updates(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare reply jsonb := public.updates_team_base(u,op,a);
begin
  if op is distinct from 'map' or reply ? 'error' then return reply; end if;
  return jsonb_build_object('agents',(select coalesce(jsonb_agg(item
      || case when j.parent is null then '{}' else jsonb_build_object('who',(item->'who')
        ||jsonb_build_object('name',public.jobs_team_label(j,'who'),'handle',j.agent->'handle')) end
      || case when item#>>'{last,body}' is null or (j.parent is null and j.team_key is null) then '{}' else jsonb_build_object('last',(item->'last')
        ||jsonb_build_object('body',coalesce(
          case when j.team_key is not null and j.status='running' then public.jobs_team_goes(j) end,
          public.jobs_team_words(j,item#>>'{last,body}')))) end order by n),'[]')
    from jsonb_array_elements(reply->'agents') with ordinality x(item,n)
    left join public.harness_runs j on item#>>'{who,kind}'='job' and j.user_id=u and j.id=(item#>>'{who,id}')::uuid
    left join public.harness_runs p on p.user_id=u and p.id=j.parent
    -- Until the plan has its yes there is one thing to answer, not three.
    where p.id is null or not (p.status='waiting' or p.deferred)));
end $$;

revoke execute on function
  public.jobs_team_asks(public.harness_runs),
  public.jobs_team_settle(uuid,uuid,bigint),
  public.jobs_team_rooms(uuid),
  public.jobs_team_start(uuid,jsonb),
  public.flow_jobs(uuid,text,jsonb),
  public.jobs_team_label(public.harness_runs,text),
  public.jobs_team_words(public.harness_runs,text),
  public.jobs_team_goes(public.harness_runs),
  public.jobs_team_update(),
  public.jobs_team_tell(),
  public.jobs_team_over(),
  public.flow_updates(uuid,text,jsonb)
  from public, anon, authenticated;

-- After an undo every team goes on from where it was. One with nothing left open is joined. What the older tick said
-- meanwhile, that it is stopped, is not true any more. The new version makes an old request of a browser stale.
update public.agent_updates o set deleted_at=o.at from public.harness_runs r where r.undone is not null
  and o.user_id=r.user_id and o.who_id=r.id and o.kind='done' and o.run=(r.version-r.completed)::text;
update public.harness_runs set status=undone,undone=null,version=version+1 where undone is not null;
select public.jobs_team_settle(user_id,id,0) from public.harness_runs where team_key is not null and status='running';
