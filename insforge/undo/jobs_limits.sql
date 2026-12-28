-- Restore the checkpoint interface after undoing jobs_actions.
drop function public.flow_jobs(uuid,text,jsonb);
alter function public.jobs_checkpoint(uuid,text,jsonb) rename to flow_jobs;
create or replace function public.jobs_json(r public.harness_runs) returns jsonb
language sql stable set search_path=pg_catalog,pg_temp as $$
 select jsonb_build_object('id',r.id,'goal',r.goal,'doneWhen',r.done_when,'plan',r.plan,
   'status',r.status,'completed',r.completed,'version',r.version,'createdAt',r.created_at,'updatedAt',r.updated_at,
   'pauseReason',r.pause_reason,'deferred',r.deferred)
$$;
alter table public.harness_runs drop column limitation;
