-- Undo: insforge/undo/jobs_checkpoint.sql. Preserve existing runs and their leases.
alter table public.harness_runs
  add column if not exists pause_reason text,
  add column if not exists deferred boolean not null default false;

create or replace function public.jobs_json(r public.harness_runs) returns jsonb
language sql stable set search_path=pg_catalog,pg_temp as $$
 select jsonb_build_object('id',r.id,'goal',r.goal,'doneWhen',r.done_when,'plan',r.plan,
   'status',r.status,'completed',r.completed,'version',r.version,'createdAt',r.created_at,'updatedAt',r.updated_at,
   'pauseReason',r.pause_reason,'deferred',r.deferred)
$$;

-- Reuse the existing owner-scoped reads, plan creation and scheduler claim.
alter function public.flow_jobs(uuid,text,jsonb) rename to jobs_base;
create function public.flow_jobs(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare
 r public.harness_runs;
 stamp bigint := floor(extract(epoch from clock_timestamp())*1000);
 next_status text;
 proposal jsonb;
 checking boolean := false;
begin
 if u is null then raise insufficient_privilege; end if;
 if op in ('start','list','get','_claim') then return public.jobs_base(u,op,a); end if;
 if op is null or op not in ('approve','stop','resume','_save','_pause','_finish')
   or a->>'id' is null then raise invalid_parameter_value; end if;
 select * into r from public.harness_runs where user_id=u and id=(a->>'id')::uuid for update;
 if not found then return '{"error":"missing"}'; end if;

 if op in ('_save','_pause','_finish') then
   if r.status<>'running' or r.lease is null or r.lease::text is distinct from a->>'lease'
     or not public.connect_allowed(u) then return '{"error":"stale"}'; end if;
   if op='_save' then
     r.completed := r.completed+1;
     update public.harness_steps set result=public.flow_proposal_text(a,'result',6000,true),finished_at=stamp
       where user_id=u and run_id=r.id and position=r.completed and result is null;
     if not found then return '{"error":"stale"}'; end if;
     -- Keep the lease through review. A replacement worker gets all the answers after expiry.
     checking := r.completed=jsonb_array_length(r.plan);
     next_status := 'running';
   elsif op='_finish' then
     if r.completed<>jsonb_array_length(r.plan) then return '{"error":"conflict"}'; end if;
     proposal := public.flow_proposal(u,'propose',jsonb_build_object(
       'from',jsonb_build_object('area','jobs','id',r.id),
       'items',jsonb_build_array(jsonb_build_object('kind','page','title',r.goal,
         'payload',jsonb_build_object('title',r.goal,'body',public.flow_proposal_text(a,'body',12000,true)),
         'confidence',0.7,'why','Here is a draft from your job.'))));
     if proposal ? 'error' then return proposal; end if;
     next_status := 'done';
   else
     next_status := 'paused';
   end if;
 else
   if public.flow_proposal_int(a,'version') is null then raise invalid_parameter_value; end if;
   if (a->>'version')::bigint <> r.version then return '{"error":"stale"}'; end if;
   next_status := case
     when op='approve' and r.status='waiting' then 'running'
     when op='stop' and r.status in ('waiting','running') then 'stopped'
     when op='resume' and r.status='stopped' and r.deferred then 'waiting'
     when op='resume' and r.status in ('stopped','paused') then 'running' end;
   if next_status is null then return '{"error":"conflict"}'; end if;
 end if;
 update public.harness_runs set status=next_status,completed=r.completed,version=version+1,
   deferred=(op='stop' and r.status='waiting'),
   pause_reason=case when op='_pause' then public.flow_proposal_text(a,'reason',300) end,
   updated_at=stamp,lease=case when checking then r.lease end,
   lease_until=case when checking then r.lease_until end
   where user_id=u and id=r.id returning * into r;
 return jsonb_build_object('run',public.jobs_json(r));
exception when data_exception or check_violation or not_null_violation then
 return '{"error":"validation"}';
end $$;
revoke execute on function public.flow_jobs(uuid,text,jsonb) from public, anon, authenticated;
