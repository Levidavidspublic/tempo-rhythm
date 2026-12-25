-- Undo for 20261227110000_jobs-team.sql. The columns and every saved step stay, so the migration can run again.
-- The older code knows no team and no step that waits. So a team that is not over stops here, and nothing passes its yes.
update public.harness_steps s set allowed_at=null from public.harness_runs r
  where r.user_id=s.user_id and r.id=s.run_id and r.parent is not null and s.result is null;
update public.harness_runs set deferred=status='waiting',status='stopped',version=version+1,lease=null,lease_until=null
  where (parent is not null or team_key is not null) and status in ('waiting','running','paused');

drop function public.flow_updates(uuid,text,jsonb);
alter function public.updates_team_base(uuid,text,jsonb) rename to flow_updates;
drop trigger jobs_team_tell on public.agent_updates;
drop function public.jobs_team_tell();
drop trigger jobs_team_update on public.agent_updates;
drop function public.jobs_team_update();
drop function public.jobs_team_name(public.harness_runs);
drop function public.flow_jobs(uuid,text,jsonb);
alter function public.jobs_team_base(uuid,text,jsonb) rename to flow_jobs;
drop function public.jobs_team_start(uuid,jsonb);
drop function public.jobs_team_rooms(uuid);
drop function public.jobs_team_settle(uuid,uuid,bigint);
create or replace function public.jobs_json(r public.harness_runs) returns jsonb
language sql stable set search_path=pg_catalog,pg_temp as $$
 select jsonb_build_object('id',r.id,'goal',r.goal,'doneWhen',r.done_when,'plan',r.plan,
   'status',r.status,'completed',r.completed,'version',r.version,'createdAt',r.created_at,'updatedAt',r.updated_at,
   'pauseReason',r.pause_reason,'deferred',r.deferred,'limitation',r.limitation)
$$;
drop function public.jobs_team_asks(public.harness_runs);
drop trigger jobs_validate_plan on public.harness_runs;
create trigger jobs_validate_plan before insert or update of plan on public.harness_runs
  for each row execute function public.jobs_validate_plan();
