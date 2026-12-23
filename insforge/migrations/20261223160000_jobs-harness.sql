-- Undo: insforge/undo/jobs_harness.sql. Only the server can enter flow_jobs.
create table public.harness_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  goal text not null check (length(goal) between 1 and 500 and goal ~ '[^[:space:]]'),
  done_when text check (length(done_when) <= 1000),
  plan jsonb not null check (jsonb_typeof(plan)='array' and jsonb_array_length(plan) between 1 and 5),
  status text not null default 'waiting' check (status in ('waiting','running','stopped','paused','done')),
  completed integer not null default 0 check (completed between 0 and jsonb_array_length(plan)),
  version integer not null default 1,
  last_tick bigint not null default 0,
  lease uuid,
  lease_until timestamptz,
  created_at bigint not null,
  updated_at bigint not null,
  unique(user_id,id)
);
create index jobs_queue on public.harness_runs(last_tick,id) where status='running';
create index jobs_owner on public.harness_runs(user_id,created_at desc);
create table public.harness_steps (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  run_id uuid not null,
  position integer not null check (position between 1 and 5),
  instruction text not null check (length(instruction) between 1 and 300 and instruction ~ '[^[:space:]]'),
  result text,
  finished_at bigint,
  unique(user_id,run_id,position),
  foreign key(user_id,run_id) references public.harness_runs(user_id,id) on delete cascade
);
alter table public.harness_runs enable row level security;
alter table public.harness_steps enable row level security;
revoke all on public.harness_runs, public.harness_steps from public, anon, authenticated;

create function public.jobs_json(r public.harness_runs) returns jsonb
language sql stable set search_path=pg_catalog,pg_temp as $$
 select jsonb_build_object('id',r.id,'goal',r.goal,'doneWhen',r.done_when,'plan',r.plan,
   'status',r.status,'completed',r.completed,'version',r.version,'createdAt',r.created_at,'updatedAt',r.updated_at)
$$;
revoke execute on function public.jobs_json(public.harness_runs) from public, anon, authenticated;

create or replace function public.flow_jobs(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare
 r public.harness_runs;
 stamp bigint := floor(extract(epoch from clock_timestamp())*1000);
 moment bigint;
 work jsonb := '[]';
 next_status text;
 proposal jsonb;
begin
 if u is null then raise insufficient_privilege; end if;
 -- The scheduler takes short row locks, then works outside the transaction.
 -- Lease expiry uses wall time, independently of the scheduler's supplied clock.
 if op='_claim' then
   if u <> '00000000-0000-0000-0000-000000000000'::uuid then raise insufficient_privilege; end if;
   moment := public.flow_proposal_int(a,'now');
   if moment is null or moment <= 0 then raise invalid_parameter_value; end if;
   for r in
     update public.harness_runs set last_tick=moment, lease=gen_random_uuid(),
       lease_until=clock_timestamp()+interval '10 minutes'
     where id in (
       select id from public.harness_runs where status='running' and last_tick < moment
         and (lease_until is null or lease_until <= clock_timestamp()) and public.connect_allowed(user_id)
       order by last_tick,id limit 4 for update skip locked
     ) returning *
   loop
     work := work || jsonb_build_object('owner',r.user_id,'lease',r.lease,'id',r.id,'goal',r.goal,
       'doneWhen',r.done_when,'plan',r.plan,'results',coalesce((
         select jsonb_agg(result order by position) from public.harness_steps
         where user_id=r.user_id and run_id=r.id and result is not null),'[]'));
   end loop;
   return jsonb_build_object('work',work);
 end if;
 if op='start' then
   if jsonb_typeof(a->'plan') is distinct from 'array' or exists(
     select from jsonb_array_elements(a->'plan') x where jsonb_typeof(x)<>'string'
   ) then raise invalid_parameter_value; end if;
   insert into public.harness_runs(user_id,goal,done_when,plan,created_at,updated_at)
     values(u,btrim(public.flow_proposal_text(a,'goal',500,true)),
       public.flow_proposal_text(a,'doneWhen',1000),a->'plan',stamp,stamp) returning * into r;
   insert into public.harness_steps(user_id,run_id,position,instruction)
     select u,r.id,n,value from jsonb_array_elements_text(r.plan) with ordinality p(value,n);
   return jsonb_build_object('run',public.jobs_json(r));
 elsif op='list' then
   return jsonb_build_object('runs',coalesce((select jsonb_agg(public.jobs_json(j) order by created_at desc,id)
     from public.harness_runs j where user_id=u),'[]'));
 elsif op not in ('get','approve','stop','resume','_save','_pause') or a->>'id' is null then
   raise invalid_parameter_value;
 end if;

 select * into r from public.harness_runs where user_id=u and id=(a->>'id')::uuid for update;
 if not found then return '{"error":"missing"}'; end if;
 if op='get' then
   return jsonb_build_object('run',public.jobs_json(r),'steps',(
     select jsonb_agg(jsonb_build_object('id',id,'instruction',instruction,'result',result,
       'finishedAt',finished_at) order by position) from public.harness_steps where user_id=u and run_id=r.id));
 end if;

 if op in ('_save','_pause') then
   if r.status<>'running' or r.lease is null or r.lease::text is distinct from a->>'lease'
     or not public.connect_allowed(u) then return '{"error":"stale"}'; end if;
   next_status := 'paused';
   if op='_save' then
     r.completed := r.completed+1;
     next_status := 'running';
     -- Merge and checkpoint commit together. A stopped or retried worker cannot propose twice.
     if r.completed=jsonb_array_length(r.plan) then
       proposal := public.flow_proposal(u,'propose',jsonb_build_object(
         'from',jsonb_build_object('area','jobs','id',r.id),
         'items',jsonb_build_array(jsonb_build_object('kind','page','title',r.goal,
           'payload',jsonb_build_object('title',r.goal,'body',public.flow_proposal_text(a,'body',12000,true)),
           'confidence',0.7,'why','Here is a draft from your job.'))));
       if proposal ? 'error' then return proposal; end if;
       next_status := 'done';
     end if;
     update public.harness_steps set result=public.flow_proposal_text(a,'result',6000,true),finished_at=stamp
       where user_id=u and run_id=r.id and position=r.completed and result is null;
     if not found then raise invalid_parameter_value; end if;
   end if;
 else
   if public.flow_proposal_int(a,'version') is null then raise invalid_parameter_value; end if;
   if (a->>'version')::bigint <> r.version then return '{"error":"stale"}'; end if;
   next_status := case
     when op='approve' and r.status='waiting' then 'running'
     when op='stop' and r.status='running' then 'stopped'
     when op='resume' and r.status in ('stopped','paused') then 'running' end;
   if next_status is null then return '{"error":"conflict"}'; end if;
 end if;
 update public.harness_runs set status=next_status,completed=r.completed,version=version+1,
   updated_at=stamp,lease=null,lease_until=null where user_id=u and id=r.id returning * into r;
 return jsonb_build_object('run',public.jobs_json(r));
exception when data_exception or check_violation or not_null_violation then
 return '{"error":"validation"}';
end $$;
