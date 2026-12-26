-- Keep checkpoint data. The earlier worker cannot merge a fully answered run.
drop function public.flow_jobs(uuid,text,jsonb);
alter function public.jobs_base(uuid,text,jsonb) rename to flow_jobs;
create or replace function public.jobs_json(r public.harness_runs) returns jsonb
language sql stable set search_path=pg_catalog,pg_temp as $$
 select jsonb_build_object('id',r.id,'goal',r.goal,'doneWhen',r.done_when,'plan',r.plan,
   'status',r.status,'completed',r.completed,'version',r.version,'createdAt',r.created_at,'updatedAt',r.updated_at)
$$;

-- No old worker can finish a merge. Preserve all answers and release
-- the lease so the run can be resumed once checkpoints are available.
update public.harness_runs
  set status='paused',pause_reason='Waiting for checkpoint support',lease=null,lease_until=null,
    version=version+1,updated_at=greatest(updated_at+1,floor(extract(epoch from clock_timestamp())*1000)::bigint)
  where status='running' and completed=jsonb_array_length(plan);
