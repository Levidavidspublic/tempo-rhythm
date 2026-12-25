-- Undo with insforge/undo/jobs_team.sql. One goal for two agents (docs/specs/tempo-wave/agents-b.md).
-- A team is three jobs: a parent for the goal and one child for each agent of a room. They are ordinary rows,
-- so the scheduler, the leases, the saved steps, the versions, the draft and the updates are the ones of every job.
-- The undo keeps the columns and the teams, and "undone" says where each one was. This file puts them back there.
drop trigger if exists jobs_team_guard on public.harness_runs;
drop function if exists public.jobs_team_guard();
alter table public.harness_runs
  add column if not exists parent uuid,
  -- The agent as it was at the start: n (1 or 2), handle, name, role, instructions. "short" has the labels of the
  -- updates: who, part and team. The server cuts them between whole characters, which SQL cannot see.
  add column if not exists agent jsonb,
  -- Only a parent has it. The browser makes one for each start, so a repeated start finds the same team.
  add column if not exists team_key text,
  -- Only while this file is undone: where the job was.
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
    and (team_key is null or (length(team_key) between 1 and 100
      and plan = '[{"action":"join","text":"Put both parts together"}]')));
create unique index if not exists jobs_team_once on public.harness_runs(user_id,team_key);
create unique index if not exists jobs_team_agent on public.harness_runs(parent,(agent->>'n')) where parent is not null;

-- Who is planning a start now. One start is planned, and paid for, once. A server that died loses its place in time.
create table public.jobs_team_plans (
  user_id uuid not null references auth.users(id) on delete cascade,
  key text not null,
  lease uuid not null,
  until timestamptz not null,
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
      jsonb_agg(jsonb_build_object('handle',x.handle,'name',x.display_name,'role',k.role,'instructions',x.instructions)
        order by x.created_at,x.id) as agents
    from public.room_agents x
    -- Every white space of Unicode, and the marks that take no place, are one space inside and none at the ends.
    cross join lateral (select btrim(regexp_replace(x.role,
      '[\s\u0085\u00a0\u1680\u180e\u2000-\u200b\u200e\u200f\u2028\u2029\u202f\u205f\u2060\u3000\ufeff]+',' ','g')) as role) k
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
  place record;
  who jsonb;
  part jsonb;
begin
  insert into public.harness_runs(user_id,goal,plan,team_key,created_at,updated_at)
    values(u,btrim(public.flow_proposal_text(a,'goal',500,true)),'[{"action":"join","text":"Put both parts together"}]',
      public.flow_proposal_text(a,'key',100,true),stamp,stamp)
    on conflict (user_id,team_key) do nothing returning * into p;
  delete from public.jobs_team_plans where user_id=u and key=a->>'key';
  if p.id is null then
    select * into strict p from public.harness_runs where user_id=u and team_key=a->>'key';
    return jsonb_build_object('run',public.jobs_json(p));
  end if;
  select * into place from public.jobs_team_rooms(u) where id=(a->>'room')::uuid;
  -- The room changed while the plan was made. The error takes the parent back too.
  if not found or not place.ready then raise serialization_failure; end if;
  insert into public.harness_steps(user_id,run_id,position,action_id,instruction)
    values(u,p.id,1,'join','Put both parts together');
  for i in 1..2 loop
    who := place.agents->(i-1);
    select x into strict part from jsonb_array_elements(a->'parts') x where x->>'handle'=who->>'handle';
    insert into public.harness_runs(user_id,goal,plan,limitation,parent,agent,created_at,updated_at)
      values(u,btrim(public.flow_proposal_text(part,'goal',500,true)),part->'plan',part->>'limitation',p.id,
        who||jsonb_build_object('n',i,'short',part->'short'),stamp,stamp) returning * into c;
    insert into public.harness_steps(user_id,run_id,position,action_id,instruction)
      select u,c.id,n,step->>'action',step->>'text' from jsonb_array_elements(c.plan) with ordinality s(step,n);
  end loop;
  -- Always exactly one step waits for a yes: one that writes a message, or else the second agent's last step.
  update public.harness_steps set asks=true where id=(
    select s.id from public.harness_steps s join public.harness_runs r on r.user_id=u and r.id=s.run_id
    where r.parent=p.id order by s.action_id='message' desc,r.agent->>'n' desc,s.position desc limit 1);
  return jsonb_build_object('run',public.jobs_json(p));
exception
  when serialization_failure then return '{"error":"conflict"}';
  when no_data_found or too_many_rows then return '{"error":"validation"}';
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

  if op='team_rooms' then
    return jsonb_build_object('rooms',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'title',title,'ready',ready,
      'agents',(select coalesce(jsonb_agg(x-'instructions'),'[]') from jsonb_array_elements(agents) x)) order by changed desc,id),'[]')
      from public.jobs_team_rooms(u) where agents is not null));
  elsif op='_team' then
    -- What the planner may know, for the first who asks with this key. Who comes beside it waits, and never plans.
    if not a ? 'wait' then
      delete from public.jobs_team_plans where user_id=u and until<clock_timestamp();
      insert into public.jobs_team_plans values(u,public.flow_proposal_text(a,'key',100,true),gen_random_uuid(),
        clock_timestamp()+interval '15 minutes') on conflict do nothing returning lease into mine;
    end if;
    -- First the plan, then the team: a start that is saved between the two is seen.
    busy := exists(select from public.jobs_team_plans where user_id=u and key=a->>'key' and until>=clock_timestamp());
    select * into p from public.harness_runs where user_id=u and team_key=a->>'key';
    if found then reply := jsonb_build_object('run',public.jobs_json(p));
    elsif mine is null then reply := case when busy then '{"busy":true}' else '{"error":"unavailable"}' end;
    else
      select * into place from public.jobs_team_rooms(u) where id=(a->>'room')::uuid;
      if found and place.ready then return jsonb_build_object('agents',place.agents,'lease',mine); end if;
      reply := case when found then '{"error":"conflict"}' else '{"error":"missing"}' end;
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

-- The updates are written as for every job. A team only says who it is, and leaves out what is said elsewhere.
create function public.jobs_team_update() returns trigger
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare
  j public.harness_runs;
  p public.harness_runs;
  short jsonb;
  goal text;
  asking integer;
begin
  select * into j from public.harness_runs where user_id=new.user_id and id=new.who_id;
  if j.parent is null and j.team_key is null then return new; end if;
  select c.agent->'short' into strict short from public.harness_runs c
    where c.user_id=j.user_id and c.parent is not null and j.id in (c.id,c.parent) order by c.agent->>'n' limit 1;
  goal := short->>case when j.parent is null then 'team' else 'part' end;
  new.body := replace(new.body,public.updates_clip(j.goal,80),goal);
  goal := '“'||goal||'”';
  if j.parent is not null then
    select * into p from public.harness_runs where user_id=j.user_id and id=j.parent;
    if p.status='waiting' or p.deferred then return null; end if;
    asking := case when j.status='paused' then public.jobs_team_asks(j) end;
    new.name := short->>'who';
    new.handle := j.agent->>'handle';
    new.body := case when asking is null then new.name||': '||new.body
      else new.name||' needs your yes for step '||asking||' of '||jsonb_array_length(j.plan)||' of '||goal||': '||(j.plan->(asking-1)->>'text')||'.' end;
  elsif new.kind='working' then return null;
  elsif new.kind='start' then
    new.body := case when j.lease_until='infinity' then (select string_agg(c.agent#>>'{short,name}',' and ' order by c.agent->>'n')
        from public.harness_runs c where c.user_id=j.user_id and c.parent=j.id)||' started on '||goal||'.'
      else 'I am putting both parts of '||goal||' together.' end;
  elsif new.kind='needs_yes' and j.status='paused' then
    new.body := 'I could not put both parts of '||goal||' together yet. I need your yes to try again.';
  elsif new.kind='done' and j.status='stopped' and not j.deferred then
    new.body := 'Both agents on '||goal||' are stopped, so there is no draft. What they finished is saved.';
  end if;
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
      or (new.kind='done' and j.team_key is not null and not j.deferred and new.run not like '%-undone'))) then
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
  return jsonb_build_object('agents',(select coalesce(jsonb_agg(case when j.parent is null then item
      else jsonb_set(item,'{who}',(item->'who')||jsonb_build_object('name',j.agent#>'{short,who}','handle',j.agent->'handle')) end order by n),'[]')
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
  public.jobs_team_update(),
  public.jobs_team_tell(),
  public.jobs_team_over(),
  public.flow_updates(uuid,text,jsonb)
  from public, anon, authenticated;

-- After an undo every team goes on from where it was. One with nothing left open is joined.
update public.harness_runs set status=undone,undone=null where undone is not null;
select public.jobs_team_settle(user_id,id,0) from public.harness_runs where team_key is not null and status='running';
