create or replace function public.flow_jobs(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if u is null then raise insufficient_privilege; end if;
  return jsonb_build_object('error','validation');
end $$;
drop function public.jobs_json(public.harness_runs);
-- Keep every checkpoint and its parent together.
do $$
declare tag text := to_char(clock_timestamp(),'YYYYMMDDHH24MISSUS');
begin
  execute format('alter table public.harness_steps rename to %I','_to_delete_harness_steps_'||tag);
  execute format('alter table public.harness_runs rename to %I','_to_delete_harness_runs_'||tag);
  execute format('alter index public.jobs_queue rename to %I','_to_delete_jobs_queue_'||tag);
  execute format('alter index public.jobs_owner rename to %I','_to_delete_jobs_owner_'||tag);
  -- The later team migration may never have run.
  execute format('alter index if exists public.jobs_team_once rename to %I','_to_delete_jobs_team_once_'||tag);
  execute format('alter index if exists public.jobs_team_agent rename to %I','_to_delete_jobs_team_agent_'||tag);
end $$;
