-- Rehearse a partial rollback while the job tables remain in place.
begin;
set local role project_admin;
insert into auth.users(email) values('team-plan@example.invalid');
insert into public.harness_runs(user_id,goal,plan,team_key,created_at,updated_at)
  select id,'Join work','[{"action":"join","text":"Put both parts together"}]',gen_random_uuid(),1,1
    from auth.users where email='team-plan@example.invalid';
insert into public.harness_runs(user_id,goal,plan,parent,agent,created_at,updated_at)
  select user_id,'Read','[{"action":"lookup","text":"Look for useful details in your chats and sources"}]',id,'{"n":1}',1,1
    from public.harness_runs where goal='Join work';
\ir ../../undo/jobs_team.sql
\ir ../../undo/clock_zone.sql
\ir ../../undo/jobs_actions.sql
\ir ../../migrations/20261224160100_jobs-actions.sql
\ir ../../migrations/20261225180000_clock-zone.sql
\ir ../../migrations/20261227110000_jobs-team.sql
do $$ begin
  assert exists(select from public.harness_runs where goal='Join work' and plan#>>'{0,action}'='join');
  assert exists(select from public.harness_runs where goal='Read' and plan#>>'{0,action}'='lookup');
end $$;
rollback;
