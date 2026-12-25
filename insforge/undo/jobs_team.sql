-- Undo for 20261227110000_jobs-team.sql. The columns and every saved step stay, so the migration can run again.
-- The older code knows no team and no step that waits. So every team that is not over stops here, with what it finished,
-- and "undone" keeps where it was. The messages that wait for an answer go with it.
update public.harness_runs set undone=status,status='stopped',lease=null,lease_until=null
  where coalesce(parent,id) in (select id from public.harness_runs where team_key is not null and status<>'done');
-- The older code would let a stopped job go on, past its yes. This guard refuses it, until the migration runs again.
create function public.jobs_team_guard() returns trigger language plpgsql set search_path=pg_catalog,pg_temp as $$
begin
  raise check_violation using message='A job of a team cannot go on without its team.';
end $$;
revoke execute on function public.jobs_team_guard() from public, anon, authenticated;
create trigger jobs_team_guard before update of status on public.harness_runs for each row
  when (old.parent is not null or old.team_key is not null) execute function public.jobs_team_guard();
-- An older undo may write the plans again.
alter table public.harness_runs drop constraint harness_runs_team;
drop trigger jobs_team_over on public.harness_runs;
drop function public.jobs_team_over();
drop table public.jobs_team_plans;

drop function public.flow_updates(uuid,text,jsonb);
alter function public.updates_team_base(uuid,text,jsonb) rename to flow_updates;
drop trigger jobs_team_tell on public.agent_updates;
drop function public.jobs_team_tell();
drop trigger jobs_team_update on public.agent_updates;
drop function public.jobs_team_update();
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
