-- A task with only a day (20261228100000_tasks-due-day.sql). The scale is 26/27 October 2026, when Berlin
-- and Jerusalem change their clocks around it, and 1 November, when Los Angeles does.
begin;
do $$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  t public.tasks%rowtype;
  k uuid;
  d date;
  z text;
  berlin bigint;
  la bigint;
  day jsonb;
  card jsonb;
  hash text := repeat('d',64);
begin
  insert into auth.users(id,email) values(a,a::text||'@example.invalid'),(b,b::text||'@example.invalid');
  update public.account_gate set approval_status='approved',is_active=true where user_id in (a,b);
  update auth.users set email_verified=true where id in (a,b);
  update public.profiles set onboarded_at=1 where user_id in (a,b);

  -- Saved in Berlin, read elsewhere, on both sides of the clock changes.
  foreach d in array array['2026-10-24','2026-10-25','2026-10-26','2026-11-01','2026-11-02','2027-03-28']::date[] loop
    berlin := public.task_due_at(null,d,'Europe/Berlin');
    insert into public.tasks(user_id,title,status,priority,due_at,due_on,created_at,updated_at)
      values(a,'Day '||d,'todo','medium',berlin,d,1,1) returning id into k;
    foreach z in array array['Asia/Jerusalem','America/Los_Angeles','UTC','Europe/Berlin','Pacific/Kiritimati'] loop
      day := public.flow_today(a,'open_day',jsonb_build_object('date',d,'browserZone',z));
      assert day->'tasks' @> jsonb_build_array(jsonb_build_object('id',k,'dueOn',d)), z||' today '||d;
      day := public.flow_today(a,'open_day',jsonb_build_object('date',d-1,'browserZone',z));
      assert not day->'tasks' @> jsonb_build_array(jsonb_build_object('id',k))
        and not day->'later' @> jsonb_build_array(jsonb_build_object('id',k)), z||' the day before '||d;
      day := public.flow_today(a,'open_day',jsonb_build_object('date',d+1,'browserZone',z));
      assert day->'later' @> jsonb_build_array(jsonb_build_object('id',k)), z||' the day after '||d;
      assert public.reach_morning(a,d,z,0) like '%Day '||d||'%', z||' morning '||d;
    end loop;
    update public.tasks set deleted_at=1 where id=k;
  end loop;

  -- A forgotten writer: due_at moves or goes, and the day goes with it.
  d := '2026-12-29';
  berlin := public.task_due_at(null,d,'Europe/Berlin');
  la := public.task_due_at(null,d,'America/Los_Angeles');
  insert into public.tasks(user_id,title,status,priority,due_at,due_on,created_at,updated_at)
    values(a,'Guard','todo','medium',berlin,d,1,1) returning * into t;
  update public.tasks set title='Guard two' where id=t.id;
  update public.tasks set due_at=berlin where id=t.id;
  assert (select due_on=d from public.tasks where id=t.id), 'nothing moved';
  update public.tasks set due_at=berlin+36000000 where id=t.id;
  assert (select due_on is null and due_at=berlin+36000000 from public.tasks where id=t.id), 'an hour';
  update public.tasks set due_at=berlin,due_on=d where id=t.id;
  assert (select due_on=d from public.tasks where id=t.id), 'a day again';
  -- The same day named again from another zone.
  update public.tasks set due_at=la,due_on=d where id=t.id;
  assert (select due_on=d and due_at=la from public.tasks where id=t.id), 'same day, other zone';
  update public.tasks set due_at=null where id=t.id;
  assert (select due_on is null from public.tasks where id=t.id), 'cleared';
  -- An hour that is the start of that very day.
  update public.tasks set due_at=berlin,due_on=d where id=t.id;
  update public.tasks set due_on=null where id=t.id;
  assert (select due_on is null and due_at=berlin from public.tasks where id=t.id), 'hour at midnight';
  -- Pairs that do not fit are refused.
  foreach d in array array['2026-12-28','2026-12-30','infinity']::date[] loop
    begin
      insert into public.tasks(user_id,title,status,priority,due_at,due_on,created_at,updated_at)
        values(a,'Wrong','todo','medium',berlin,d,1,1);
      assert false, 'took '||d;
    exception when check_violation then null; end;
  end loop;
  begin
    update public.tasks set due_at=null,due_on='2026-12-29' where id=t.id;
    assert false, 'took a day without a moment';
  exception when check_violation then null; end;
  update public.tasks set due_on='infinity' where id=t.id;
  assert (select due_on is null from public.tasks where id=t.id), 'the mark is never stored';

  -- A card, a page and a connected assistant.
  d := '2026-12-29';
  card := jsonb_build_object('title','Card','dueAt',berlin,'dueOn',d);
  perform public.flow_proposal_task(a,'check',gen_random_uuid(),card);
  k := public.flow_proposal_task(a,'save',gen_random_uuid(),card);
  assert (select due_on=d and due_at=berlin from public.tasks where id=k), 'card';
  begin
    perform public.flow_proposal_task(a,'check',gen_random_uuid(),card-'dueAt');
    assert false, 'took a card with a day and no moment';
  exception when invalid_parameter_value then null; end;
  assert (select jsonb_agg(x) @> jsonb_build_array(jsonb_build_object('title','Card','dueOn',d))
    from jsonb_array_elements(public.flow_capture(a,'split','{}')->'openTasks') x), 'capture reads the day';

  insert into public.notes(user_id,title,body,created_at,updated_at) values(a,'Page','',1,1) returning id into k;
  perform public.flow_pages(a,'save_tasks',jsonb_build_object('noteId',k,'title','Page','body','x','dueAt',berlin,'dueOn',d,
    'tasks',jsonb_build_array(
      jsonb_build_object('source','x','start',1,'existing',false,'block',
        jsonb_build_object('id','one','data',jsonb_build_object('title','No time','status','todo'))),
      jsonb_build_object('source','x','start',1,'existing',false,'block',
        jsonb_build_object('id','two','data',jsonb_build_object('title','A time','status','todo','scheduledAt','2026-12-29T00:00:00Z'))))),'');
  assert (select due_on=d from public.tasks where user_id=a and title='No time'), 'page day';
  assert (select due_on is null and due_at=1798502400000 from public.tasks where user_id=a and title='A time'), 'page hour';

  insert into public.mcp_tokens(user_id,name,token_hash,prefix,created_at,updated_at) values(a,'Local',hash,'tmcp_ddd',1,1);
  insert into public.user_preferences(user_id,time_zone,created_at,updated_at) values(a,'America/Los_Angeles',1,1);
  day := public.connect_mcp(hash,'tasks_list',jsonb_build_object('dueFrom',la,'dueTo',la+1))->'tasks';
  assert day @> jsonb_build_array(jsonb_build_object('title','Card','dueOn',d,'dueAtMs',null))
    and not day @> '[{"title":"A time"}]', day::text;
  day := public.connect_mcp(hash,'today_plan_get',jsonb_build_object('date',d,'timezone','America/Los_Angeles',
    'startMs',la,'endMs',la+86400000))->'tasksDue';
  assert day @> '[{"title":"Card"},{"title":"No time"}]' and not day @> '[{"title":"A time"}]', day::text;
  perform public.connect_mcp(hash,'task_update',jsonb_build_object('taskId',(select id from public.tasks where user_id=a and title='Card'),'dueAtMs',la+3600000));
  assert (select due_on is null and due_at=la+3600000 from public.tasks where user_id=a and title='Card'), 'an assistant writes an hour';

  -- The two functions the browser calls itself, as the person.
  perform set_config('request.jwt.claim.sub',a::text,true),set_config('request.jwt.claim.role','authenticated',true),
    set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated')::text,true);
  set local role authenticated;
  k := gen_random_uuid();
  card := jsonb_build_array(jsonb_build_object('id',k,'title','Planned','due_at',berlin,'due_on',d));
  perform public.flow_add_plan(card);
  perform public.flow_add_plan(card);
  assert (select due_on=d from public.tasks where id=k), 'plan';
  perform public.flow_add_plan(jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'title','Old app','due_at',berlin)));
  assert (select due_on is null from public.tasks where title='Old app'), 'plan of older app code';
  perform public.flow_save_linked('tasks',k,true,'{"project_id":"local","title":"Linked"}');
  assert (select due_on=d from public.tasks where id=k), 'an unrelated edit keeps the day';
  perform public.flow_save_linked('tasks',k,true,jsonb_build_object('project_id','local','due_at',la,'due_on',d));
  assert (select due_on=d and due_at=la from public.tasks where id=k), 'linked, same day, other zone';
  perform public.flow_save_linked('tasks',k,true,jsonb_build_object('project_id','local','due_at',la+3600000));
  assert (select due_on is null from public.tasks where id=k), 'linked, an hour from older app code';
  perform public.flow_save_linked('tasks',k,true,jsonb_build_object('due_at',berlin,'due_on',d));

  -- Another account sees and changes nothing, and has no way to the new functions.
  perform set_config('request.jwt.claim.sub',b::text,true),
    set_config('request.jwt.claims',jsonb_build_object('sub',b,'role','authenticated')::text,true);
  assert not exists(select from public.tasks where id=k), 'another account reads the day';
  update public.tasks set due_on=null,due_at=null where id=k;
  assert not found, 'another account changes the day';
  begin
    perform public.task_due_at(1,null,'UTC');
    assert false, 'a browser can call task_due_at';
  exception when insufficient_privilege then null; end;
  reset role;
  assert (select due_on=d from public.tasks where id=k), 'the day is untouched';
end $$;
rollback;
