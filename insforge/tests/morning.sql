\set ON_ERROR_STOP on
begin;
select set_config('test.a', :'owner_id', true), set_config('test.b', :'other_id', true) \gset
update auth.users set email_verified=true where id in (:'owner_id',:'other_id');
update public.account_gate set approval_status='approved',is_active=true where user_id in (:'owner_id',:'other_id');
set local role project_admin;
do $$
declare a uuid:=current_setting('test.a')::uuid; b uuid:=current_setting('test.b')::uuid;
  root uuid; worker uuid; task uuid; job uuid; work jsonb; helper uuid; reader uuid; auth jsonb;
begin
  if to_regprocedure('public.queue(public.crew_tasks,boolean)') is null
    or to_regprocedure('public.stop_run()') is null
    then raise exception 'morning helpers must be in public'; end if;
  if exists(select from unnest(array['anon','authenticated']) r
    where has_function_privilege(r,'public.queue(public.crew_tasks,boolean)','execute')
       or has_function_privilege(r,'public.stop_run()','execute'))
    then raise exception 'client may execute morning helper'; end if;
  worker:=(public.crew(a,null,'register','{"name":"Sketch","digest":"fixture-sketch","kind":"jobs","delegate":false}')->>'id')::uuid;
  task:=(public.crew(a,null,'offer',jsonb_build_object('to',worker,'goal','Sketch a garden','deliverable','Outline','minutes',20,'cents',0))->>'id')::uuid;
  if public.crew(a,null,'approve',jsonb_build_object('id',task))->>'state' is distinct from 'working'
    or public.crew(a,null,'approve',jsonb_build_object('id',task))->>'status' is distinct from '409'
    then raise exception 'approval did not queue once'; end if;
  select run_id into strict job from public.crew_tasks where id=task and answer is null;
  if not exists(select from public.harness_runs where id=job and status='running') then raise exception 'no job'; end if;
  work:=public.flow_jobs('00000000-0000-0000-0000-000000000000','_claim','{"now":1}')#>'{work,0}';
  if work->>'id' is distinct from job::text or not work ? 'crewBrief' then raise exception 'missing work'; end if;
  auth:=jsonb_build_object('id',job,'lease',work->>'lease');
  if public.flow_jobs(a,'_save',auth||'{"result":"Garden plan"}') ? 'error'
    then raise exception 'save rejected'; end if;
  if public.flow_jobs(a,'_finish',auth||'{"body":"Garden plan"}') ? 'error'
    then raise exception 'finish rejected'; end if;
  if not exists(select from public.crew_tasks where id=task and state='return' and answer='Garden plan')
    then raise exception 'review requires a saved draft'; end if;
  helper:=(public.crew(a,null,'register','{"name":"Fern","digest":"fixture-fern","kind":"outside","delegate":true}')->>'id')::uuid;
  root:=(public.crew(a,null,'morning','{"zone":"UTC"}')->>'id')::uuid;
  if root is null or public.crew(b,null,'get',jsonb_build_object('id',root))->>'status' is distinct from '404'
    then raise exception 'isolation'; end if;
  select id into strict reader from public.crew_tasks x where x.reading_for=root and x.worker=helper;
  if public.crew(null,'fixture-fern','get',jsonb_build_object('id',root))->>'status' is distinct from '404'
    or public.crew(null,'fixture-fern','offer',jsonb_build_object('id',reader,'to',worker))->>'status' is distinct from '403'
    or public.crew(null,'fixture-fern','finish',jsonb_build_object('id',reader,'result','Water?'))->>'state' is distinct from 'return'
    then raise exception 'reader scope'; end if;
  work:=public.flow_jobs('00000000-0000-0000-0000-000000000000','_claim','{"now":2}')#>'{work,0}';
  if work#>>'{outside,0,text}' is distinct from 'Water?' then raise exception 'no outside report'; end if;
  auth:=jsonb_build_object('id',work->>'id','lease',work->>'lease');
  if public.flow_jobs(a,'_read',auth||'{"source":"Tasks"}')->'items' is distinct from '[]'::jsonb
    or public.flow_jobs(b,'_read',auth||'{"source":"Calendar"}')->>'error' is distinct from 'missing'
    then raise exception 'source access'; end if;
  perform public.crew(a,null,'cancel',jsonb_build_object('id',root));
  if public.flow_jobs(a,'_save',auth||'{"result":"[]"}')->>'error' is distinct from 'stale'
    then raise exception 'stale save'; end if;
  perform public.crew(a,null,'schedule','{"zone":"UTC","time":"07:30"}');
  update public.crew_people set next_morning=now() where uid=a;
  perform public.crew_tick();
  perform public.crew_tick();
  if (select count(*) from public.crew_tasks where uid=a and brief ? 'morning' and state='working')<>1
    then raise exception 'repeat not unique'; end if;
  select id,run_id into strict root,job from public.crew_tasks where uid=a and brief ? 'morning' and state='working';
  select id into strict reader from public.crew_tasks where reading_for=root;
  perform public.crew(null,'fixture-fern','finish',jsonb_build_object('id',reader,'result','Water?'));
  for i in 1..3 loop
    work:=public.flow_jobs('00000000-0000-0000-0000-000000000000','_claim',jsonb_build_object('now',i+2))#>'{work,0}';
    auth:=jsonb_build_object('id',job,'lease',work->>'lease');
    if public.flow_jobs(a,'_save',auth||'{"result":"[]"}') ? 'error' then raise exception 'scheduled step'; end if;
  end loop;
  if public.flow_jobs(a,'_finish',auth||'{"body":"Water plants"}') ? 'error' then raise exception 'scheduled finish'; end if;
  update public.crew_tasks set due=due-interval '6 hours' where uid=a;
  perform public.crew(a,null,'list','{}');
  foreach task in array array[root,reader,task] loop
    if public.crew(a,null,'release',jsonb_build_object('id',task))->>'state' is distinct from 'completed'
      then raise exception 'finished answer expired before review'; end if;
  end loop;
  perform public.crew(a,null,'morning','{"zone":"UTC"}');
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
