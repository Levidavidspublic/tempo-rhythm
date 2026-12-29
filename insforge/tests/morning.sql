\set ON_ERROR_STOP on
begin;
select set_config('test.a', :'owner_id', true), set_config('test.b', :'other_id', true) \gset
update auth.users set email_verified=true where id in (:'owner_id',:'other_id');
update public.account_gate set approval_status='approved',is_active=true where user_id in (:'owner_id',:'other_id');
set local role project_admin;
do $$
declare a uuid:=current_setting('test.a')::uuid; b uuid:=current_setting('test.b')::uuid;
  root uuid; worker uuid; task uuid; job uuid;
begin
  worker:=(public.crew(a,null,'register','{"name":"Sketch","digest":"fixture-sketch","kind":"jobs","delegate":false}')->>'id')::uuid;
  task:=(public.crew(a,null,'offer',jsonb_build_object('to',worker,'goal','Sketch a garden','deliverable','Outline','minutes',20,'cents',0))->>'id')::uuid;
  if public.crew(a,null,'approve',jsonb_build_object('id',task))->>'state' is distinct from 'working'
    or public.crew(a,null,'approve',jsonb_build_object('id',task))->>'status' is distinct from '409'
    then raise exception 'approval did not queue once'; end if;
  select run_id into strict job from public.crew_tasks where id=task and answer is null;
  if not exists(select from public.harness_runs where id=job and status='running') then raise exception 'no job'; end if;
  root:=(public.crew(a,null,'morning','{"zone":"UTC"}')->>'id')::uuid;
  if root is null or public.crew(b,null,'get',jsonb_build_object('id',root))->>'status' is distinct from '404'
    then raise exception 'isolation'; end if;
  perform public.crew(a,null,'schedule','{"zone":"UTC","time":"07:30"}');
  perform public.crew(a,null,'stopAll','{}');
  if exists(select from public.harness_runs where user_id=a and status='running')
    or exists(select from public.crew_people where uid=a and next_morning is not null) then raise exception 'stop'; end if;
end $$;
reset role;
update public.account_gate set is_active=false where user_id=:'owner_id';
do $$
begin
  if public.crew(current_setting('test.a')::uuid,null,'morning','{"zone":"UTC"}')->>'status' is distinct from '403'
    then raise exception 'inactive'; end if;
end $$;
delete from auth.users where id=:'owner_id';
do $$
begin
  if exists(select from public.crew_tasks where uid=current_setting('test.a')::uuid)
    or exists(select from public.harness_runs where user_id=current_setting('test.a')::uuid) then raise exception 'orphan'; end if;
end $$;
rollback;
