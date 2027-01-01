drop function public.flow_jobs(uuid,text,jsonb);
alter function public.jobs_limits(uuid,text,jsonb) rename to flow_jobs;
drop trigger jobs_validate_step on public.harness_steps;
drop function public.jobs_validate_step();
drop trigger jobs_validate_plan on public.harness_runs;
drop function public.jobs_validate_plan();
-- Preserve instructions and their order for the previous worker.
update public.harness_runs r set plan=(
  select jsonb_agg(step->'text' order by n)
  from jsonb_array_elements(r.plan) with ordinality p(step,n)
) where jsonb_typeof(plan->0)='object'
  -- Stopped teams resume with their original actions. Older schemas lack both columns.
  and to_jsonb(r)->>'team_key' is null and to_jsonb(r)->>'parent' is null;
alter table public.harness_steps drop column action_id;
