-- Stop all, the way back, the daily job, the full chain and the lines between two people.
-- The race with the minute's updates needs two connections: insforge/tests/stop-all.sh.
\set ON_ERROR_STOP on
begin;
select set_config('test.a', :'owner_id', true), set_config('test.b', :'other_id', true) \gset
update auth.users set email_verified=true where id in (:'owner_id',:'other_id');
update public.account_gate set approval_status='approved',is_active=true,deleted_at=null,legacy_convex_id=null
  where user_id in (:'owner_id',:'other_id');
create function pg_temp.ok(yes boolean, what text) returns void language plpgsql as $$
begin if yes is not true then raise exception 'stop all: %',what; end if; end $$;
create function pg_temp.job(u uuid, state text) returns uuid language plpgsql as $$
declare k uuid;
begin
  k:=(public.flow_jobs(u,'start','{"goal":"Plan the shed","plan":[{"action":"outline","text":"Outline a page for you to review"}]}')#>>'{run,id}')::uuid;
  perform pg_temp.ok(k is not null,'a job for the test');
  if state<>'waiting' then perform public.flow_jobs(u,'approve',jsonb_build_object('id',k,'version',1)); end if;
  if state='paused' then update public.harness_runs set status='paused',pause_reason='Kept words' where id=k; end if;
  return k;
end $$;
-- A team as its start saves it: the second agent asks before its last step.
create function pg_temp.team(u uuid) returns uuid language plpgsql as $$
declare p uuid; c uuid;
begin
  insert into public.harness_runs(user_id,goal,plan,team_key,created_at,updated_at)
    values(u,'Plan a market','[{"action":"join","text":"Put both parts together"}]',gen_random_uuid(),1,1) returning id into p;
  insert into public.harness_steps(user_id,run_id,position,action_id,instruction) values(u,p,1,'join','Put both parts together');
  for i in 1..2 loop
    insert into public.harness_runs(user_id,goal,plan,parent,agent,created_at,updated_at)
      values(u,'Part '||i,'[{"action":"order","text":"Put the steps in order"}]',p,
        jsonb_build_object('n',i,'name','Agent '||i,'role','Role '||i,'handle','agent'||i),1,1) returning id into c;
    insert into public.harness_steps(user_id,run_id,position,action_id,instruction,asks) values(u,c,1,'order','Put the steps in order',i=2);
  end loop;
  return p;
end $$;
create function pg_temp.act(u uuid, op text, k uuid, more jsonb default '{}') returns jsonb language sql as $$
  select public.flow_jobs(u,op,jsonb_build_object('id',k,'version',(select version from public.harness_runs where id=k))||more) $$;
create function pg_temp.states(p uuid) returns text language sql as $$
  select string_agg(status,' ' order by parent nulls first,agent->>'n') from public.harness_runs where p in (id,parent) $$;
create function pg_temp.finish(p uuid) returns void language plpgsql as $$
declare r record;
begin
  update public.harness_steps set result='x',finished_at=1 where run_id in (select id from public.harness_runs where parent=p);
  update public.harness_runs set status='done',completed=1 where parent=p;
  for r in select user_id from public.harness_runs where id=p loop perform public.jobs_team_settle(r.user_id,p,1); end loop;
end $$;
set local role project_admin;

do $$
declare
  a uuid:=current_setting('test.a')::uuid; b uuid:=current_setting('test.b')::uuid;
  waits uuid:=pg_temp.job(a,'waiting'); runs uuid:=pg_temp.job(a,'running'); rests uuid:=pg_temp.job(a,'paused');
  other uuid:=pg_temp.job(b,'running'); others uuid:=pg_temp.team(b);
  team uuid:=pg_temp.team(a); two uuid; old jsonb; r jsonb;
begin
  -- Nobody but the server.
  perform pg_temp.ok(not has_function_privilege('anon',f,'execute') and not has_function_privilege('authenticated',f,'execute'),f)
    from unnest(array['public.flow_jobs(uuid,text,jsonb)','public.crew(uuid,text,text,jsonb)','public.flow_proposal(uuid,text,jsonb)',
      'public.jobs_before_stop_all(uuid,text,jsonb)','public.crew_before_stop_all(uuid,text,text,jsonb)',
      'public.proposal_before_stop_all(uuid,text,jsonb)']) f;
  begin
    perform public.flow_jobs(null,'stopAll','{}');
    raise exception 'stop all: nobody could stop';
  exception when insufficient_privilege then null; end;

  -- Before the teams run: the scheduler takes four at a time.
  old:=jsonb_build_object('id',runs,'lease',(select x->>'lease' from jsonb_array_elements(
    public.flow_jobs('00000000-0000-0000-0000-000000000000','_claim','{"now":1800000000000}')->'work') x where x->>'id'=runs::text));
  perform pg_temp.ok(old->>'lease' is not null,'the running job was taken by the scheduler');

  perform pg_temp.act(a,'approve',team);
  perform pg_temp.act(b,'approve',others);
  select id into two from public.harness_runs where parent=team and agent->>'n'='2';
  perform pg_temp.ok(pg_temp.states(team)='running running paused','the second agent waits for a yes');
  perform pg_temp.act(a,'resume',two,'{"step":1}');
  perform pg_temp.ok(pg_temp.states(team)='running running running','the yes was heard');

  r:=public.flow_jobs(a,'stopAll','{}');
  perform pg_temp.ok(r='{"stopped":true,"jobs":3}','a team is one job, a paused one is none: '||r::text);
  perform pg_temp.ok(pg_temp.states(team)='stopped stopped stopped','the whole team stopped');
  perform pg_temp.ok((select status='stopped' and deferred from public.harness_runs where id=waits),'the plan can be reviewed again');
  perform pg_temp.ok((select status='stopped' and not deferred and lease is null from public.harness_runs where id=runs),'the running job stopped');
  perform pg_temp.ok((select status='paused' and pause_reason='Kept words' and version=2 from public.harness_runs where id=rests),'a paused job keeps its words');
  perform pg_temp.ok((select status='running' from public.harness_runs where id=other) and pg_temp.states(others)='running running paused','the other person is untouched');
  -- What the scheduler still had in its hands is refused.
  perform pg_temp.ok(public.flow_jobs(a,'_save',old||'{"result":"late"}') ? 'error','a late result saves nothing');
  perform pg_temp.ok(not exists(select from public.harness_steps where run_id=runs and result is not null),'no half result');
  perform pg_temp.ok(public.flow_jobs(a,'stopAll','{}')->>'jobs'='0','pressed twice');

  -- The yes is over: going on asks again.
  perform pg_temp.ok(not exists(select from public.harness_steps where user_id=a and allowed_at is not null),'no yes is left');
  perform pg_temp.act(a,'resume',two);
  perform pg_temp.ok((select status='paused' from public.harness_runs where id=two)
    and pg_temp.act(a,'resume',two)->>'error'='conflict','the step asks again');

  -- Both parts done, stopped while they are put together, and stopped after that failed.
  for i in 1..2 loop
    team:=pg_temp.team(a);
    perform pg_temp.act(a,'approve',team);
    perform pg_temp.finish(team);
    perform pg_temp.ok(pg_temp.states(team)='running done done','the parts are ready');
    if i=2 then update public.harness_runs set status='paused',pause_reason='It did not work' where id=team; end if;
    perform pg_temp.ok(public.flow_jobs(a,'stopAll','{}')->>'jobs'=case i when 1 then '2' else '0' end,'the team counts once, and a paused one does nothing');
    perform pg_temp.ok((select status||': '||pause_reason=case i when 1 then 'stopped: Both parts are finished and saved, but they are not one draft yet.'
      else 'paused: It did not work' end from public.harness_runs where id=team),'it says what is missing');
    perform pg_temp.ok(pg_temp.act(b,'resume',team)->>'error'='missing','not for another person');
    perform pg_temp.ok(pg_temp.act(a,'resume',team,'{"version":1}')->>'error'='stale','not with an old page');
    perform pg_temp.ok(pg_temp.act(a,'resume',team,'{"version":"x"}')->>'error'='validation','not without a version');
    perform pg_temp.ok(pg_temp.act(a,'resume',team)#>>'{run,status}'='running','the way back');
    perform pg_temp.ok(exists(select from jsonb_array_elements(public.flow_jobs('00000000-0000-0000-0000-000000000000','_claim',
      jsonb_build_object('now',1800000000000+i*60000))->'work') x where x->>'id'=team::text and jsonb_array_length(x->'parts')=2),'the parts are put together');
    update public.harness_runs set status='done' where id=team;
  end loop;
  -- A team with an unfinished agent goes on through that agent, as before.
  team:=pg_temp.team(a);
  perform pg_temp.act(a,'approve',team);
  perform public.flow_jobs(a,'stopAll','{}');
  perform pg_temp.ok(pg_temp.act(a,'resume',team)->>'error'='conflict','no draft of unfinished parts');
end $$;

do $$
declare
  a uuid:=current_setting('test.a')::uuid; b uuid:=current_setting('test.b')::uuid;
  g uuid; h uuid; next_at timestamptz; first uuid; brief jsonb; r jsonb; n int; chain uuid[]:='{}'; k uuid;
begin
  g:=(public.crew(a,null,'register','{"name":"Fern","kind":"outside","delegate":true,"digest":"stop-fern"}')->>'id')::uuid;
  h:=(public.crew(a,null,'register','{"name":"Moss","kind":"outside","delegate":true,"digest":"stop-moss"}')->>'id')::uuid;
  brief:=jsonb_build_object('to',g,'project','My Garden','minutes',30,'goal','Count leaves','deliverable','List','daily',true,'cents',0);
  perform pg_temp.ok(public.crew(a,null,'offer',brief)->>'state'='review','the first daily job starts');
  select id,next_run into first,next_at from public.crew_projects where uid=a;
  -- One project, however the name is written.
  perform pg_temp.ok(public.crew(a,null,'offer',brief||jsonb_build_object('project',x))='{"status":409,"gap":true}','the same again: '||x)
    from unnest(array['My Garden',' My Garden ','my garden','MY   GARDEN',E'My\tGarden']) x;
  perform pg_temp.ok(public.crew(a,null,'offer',brief||jsonb_build_object('project',x))='{"status":400}','a blank name')
    from unnest(array['',' ',E'\t \n']) x;
  -- A correction changes what waits, and starts nothing.
  r:=public.crew(a,null,'offer',brief||jsonb_build_object('project','my  garden','goal','Count trees','to',h));
  perform pg_temp.ok(r=jsonb_build_object('id',first,'corrected',true),'the correction: '||r::text);
  perform pg_temp.ok((select count(*)=1 from public.crew_projects where uid=a) and (select count(*)=1 from public.crew_tasks where uid=a),'nothing new');
  perform pg_temp.ok((select next_run=next_at and worker=h and p.brief->>'goal'='Count trees' and p.brief->>'project'='My Garden'
    from public.crew_projects p where id=first),'only the waiting job changed');
  perform pg_temp.ok(public.crew(a,null,'offer',brief||jsonb_build_object('to',gen_random_uuid()))='{"status":404}','no unknown agent');
  -- Another project, one job for once, and another person are free.
  perform pg_temp.ok(public.crew(a,null,'offer',brief||'{"project":"Pond"}')->>'state'='review','another project');
  perform pg_temp.ok(public.crew(a,null,'offer',brief||'{"project":"MY GARDEN","daily":false}')->>'state'='review','one job for once');
  k:=(public.crew(b,null,'register','{"name":"Fern","kind":"outside","delegate":false,"digest":"stop-other"}')->>'id')::uuid;
  perform pg_temp.ok(public.crew(b,null,'offer',brief||jsonb_build_object('to',k))->>'state'='review','another person');
  -- The time is over.
  update public.crew_projects set next_run=clock_timestamp() where id=first;
  perform pg_temp.ok(public.crew(a,null,'offer',brief)->>'state'='review','after its turn it starts again');
  select count(*) into n from public.crew_tasks where uid=a and state='review';
  r:=public.crew(a,null,'stopAll','{"op":"stopAll"}');
  perform pg_temp.ok(n=4 and r@>'{"jobs":4,"repeats":2,"wake":false}','it counts what it stopped: '||r::text);
  perform pg_temp.ok(not exists(select from public.crew_tasks where uid=a and state<>'canceled')
    and not exists(select from public.crew_projects where uid=a and next_run is not null),'nothing is left');
  perform pg_temp.ok(exists(select from public.crew_tasks where uid=b and state='review')
    and exists(select from public.crew_projects where uid=b and next_run is not null),'the other person keeps theirs');
  -- The morning catch-up is one job, with its readers and its own work.
  perform public.crew(a,null,'schedule','{"zone":"UTC","time":"07:00"}');
  perform public.crew(a,null,'morning','{"zone":"UTC"}');
  r:=public.crew(a,null,'stopAll','{"op":"stopAll"}');
  perform pg_temp.ok(r@>'{"jobs":1,"repeats":0,"wake":true}','the morning: '||r::text);
  perform pg_temp.ok(public.flow_jobs(a,'stopAll','{}')->>'jobs'='0','and it is not counted twice');

  -- The limit of a chain is told to its last agent only.
  for i in 1..4 loop chain:=chain||gen_random_uuid(); end loop;
  insert into public.crew_tasks(uid,worker,path,brief,state,shared,due)
    values(a,g,chain||g,'{}','working',true,now()+interval '1 hour') returning id into k;
  brief:=jsonb_build_object('id',k,'to',h,'goal','Go','deliverable','List','minutes',5);
  perform pg_temp.ok(public.crew(null,'stop-fern','offer',brief)='{"status":409,"depth":true}','the last agent');
  update public.crew_tasks set path=chain[1:3]||h||g where id=k;
  perform pg_temp.ok(public.crew(null,'stop-fern','offer',brief)='{"status":409}','a circle is no full chain');
  update public.crew_tasks set path=chain||g,state='working',sender=h where id=k;
  perform pg_temp.ok(public.crew(null,'stop-moss','offer',brief||jsonb_build_object('to',g))='{"status":409}','a job of someone else');
end $$;
rollback;
