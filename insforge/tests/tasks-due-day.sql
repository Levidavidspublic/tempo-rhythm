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
  other bigint;
  day jsonb;
  card jsonb;
  hash text := repeat('d',64);
begin
  insert into auth.users(id,email) values(a,a::text||'@example.invalid'),(b,b::text||'@example.invalid');
  update public.account_gate set approval_status='approved',is_active=true where user_id in (a,b);
  update auth.users set email_verified=true where id in (a,b);
  update public.profiles set onboarded_at=1 where user_id in (a,b);

  insert into public.user_preferences(user_id,time_zone,created_at,updated_at) values(a,'Europe/Berlin',1,1);

  -- Saved in Berlin, read elsewhere, on both sides of the clock changes.
  foreach d in array array['2026-10-24','2026-10-25','2026-10-26','2026-11-01','2026-11-02','2027-03-28']::date[] loop
    update public.user_preferences set time_zone='Europe/Berlin' where user_id=a;
    insert into public.tasks(user_id,title,status,priority,due_on,created_at,updated_at)
      values(a,'Day '||d,'todo','medium',d,1,1) returning id into k;
    assert (select due_at=public.task_due_at(null,d,'Europe/Berlin') from public.tasks where id=k), 'the start of the day in Berlin';
    foreach z in array array['Asia/Jerusalem','America/Los_Angeles','UTC','Europe/Berlin','Pacific/Kiritimati'] loop
      update public.user_preferences set time_zone=z where user_id=a;
      day := public.flow_today(a,'open_day',jsonb_build_object('date',d));
      assert day->'tasks' @> jsonb_build_array(jsonb_build_object('id',k,'dueOn',d)), z||' today '||d;
      day := public.flow_today(a,'open_day',jsonb_build_object('date',d-1));
      assert not day->'tasks' @> jsonb_build_array(jsonb_build_object('id',k))
        and not day->'later' @> jsonb_build_array(jsonb_build_object('id',k)), z||' the day before '||d;
      day := public.flow_today(a,'open_day',jsonb_build_object('date',d+1));
      assert day->'later' @> jsonb_build_array(jsonb_build_object('id',k)), z||' the day after '||d;
      assert public.reach_morning(a,d,z,0) like '%Day '||d||'%', z||' morning '||d;
    end loop;
    update public.tasks set deleted_at=1 where id=k;
  end loop;

  -- The moment is the first one of that day in every zone there is, also where a clock change skips midnight
  -- (Beirut, 28 March 2027) or repeats it (Havana, 1 November 2026).
  assert not exists(
    select from pg_timezone_names n cross join unnest(array['2026-10-25','2026-11-01','2026-12-29','2027-03-28','2027-04-04']::date[]) x(on_day)
      cross join lateral (select to_timestamp(public.task_due_at(null,on_day,n.name)/1000.0) as at) m
      where (m.at at time zone n.name)::date <> on_day
        or ((m.at - interval '1 second') at time zone n.name)::date >= on_day), 'not the first moment of the day';

  update public.user_preferences set time_zone='Europe/Berlin' where user_id=a;
  d := '2026-12-29';
  berlin := public.task_due_at(null,d,'Europe/Berlin');
  la := public.task_due_at(null,d,'America/Los_Angeles');
  -- Whatever moment comes with a day, the day decides. Nothing can be stored that does not belong to it.
  foreach other in array array[null,berlin,berlin+1,berlin-1,la,extract(epoch from timestamptz '2026-12-29T09:37Z')*1000,1]::bigint[] loop
    insert into public.tasks(user_id,title,status,priority,due_at,due_on,created_at,updated_at)
      values(a,'Pair','todo','medium',other,d,1,1) returning * into t;
    assert t.due_on=d and t.due_at=berlin, 'insert '||coalesce(other::text,'null');
    update public.tasks set due_at=1,due_on=null where id=t.id;
    update public.tasks set due_at=other,due_on=d where id=t.id returning * into t;
    assert t.due_on=d and t.due_at=berlin, 'update '||coalesce(other::text,'null');
    update public.tasks set due_at=other,due_on=d where id=t.id returning * into t;
    assert t.due_on=d and t.due_at=berlin, 'the same day again '||coalesce(other::text,'null');
    update public.tasks set deleted_at=1 where id=t.id;
  end loop;
  begin
    insert into public.tasks(user_id,title,status,priority,due_on,created_at,updated_at) values(a,'Wrong','todo','medium','infinity',1,1);
    assert false, 'took infinity';
  exception when check_violation then null; end;

  -- A moment without a day has been chosen, also when it is the same moment.
  insert into public.tasks(user_id,title,status,priority,due_on,created_at,updated_at)
    values(a,'Guard','todo','medium',d,1,1) returning * into t;
  update public.tasks set title='Guard two' where id=t.id;
  update public.tasks set due_on=d where id=t.id;
  assert (select due_on=d and due_at=berlin from public.tasks where id=t.id), 'nothing about the date';
  foreach other in array array[berlin,berlin+36000000,null]::bigint[] loop
    update public.tasks set due_at=other where id=t.id;
    assert (select due_on is null and due_at is not distinct from other from public.tasks where id=t.id), 'a moment '||coalesce(other::text,'null');
    update public.tasks set due_on=d where id=t.id;
    assert (select due_on=d and due_at=berlin from public.tasks where id=t.id), 'a day again';
  end loop;
  update public.tasks set due_on=null where id=t.id;
  assert (select due_on is null and due_at=berlin from public.tasks where id=t.id), 'an hour at midnight';
  update public.tasks set due_on='infinity' where id=t.id;
  assert (select due_on is null from public.tasks where id=t.id), 'the mark is never stored';
  -- Named again from another zone, the day stays the day.
  update public.tasks set due_on=d where id=t.id;
  update public.user_preferences set time_zone='America/Los_Angeles' where user_id=a;
  update public.tasks set due_at=la,due_on=d where id=t.id;
  assert (select due_on=d and due_at=la from public.tasks where id=t.id), 'the same day, another zone';
  update public.user_preferences set time_zone='Europe/Berlin' where user_id=a;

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
  begin
    perform public.flow_proposal_task(a,'check',gen_random_uuid(),card||'{"dueOn":"soon"}');
    assert false, 'took a card with a day that is none';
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
  update public.user_preferences set time_zone='America/Los_Angeles' where user_id=a;
  day := public.connect_mcp(hash,'tasks_list',jsonb_build_object('dueFrom',la,'dueTo',la+1))->'tasks';
  assert day @> jsonb_build_array(jsonb_build_object('title','Card','dueOn',d,'dueAtMs',null))
    and not day @> '[{"title":"A time"}]', day::text;
  day := public.connect_mcp(hash,'today_plan_get',jsonb_build_object('date',d,'timezone','America/Los_Angeles',
    'startMs',la,'endMs',la+86400000))->'tasksDue';
  assert day @> '[{"title":"Card"},{"title":"No time"}]' and not day @> '[{"title":"A time"}]', day::text;
  -- What the assistant reads after its own write: a new title keeps the day, a moment is a moment, also the same one.
  k := (select id from public.tasks where user_id=a and title='Card');
  day := public.connect_mcp(hash,'task_update',jsonb_build_object('taskId',k,'title','Card two'))->'task';
  assert day @> jsonb_build_object('title','Card two','dueOn',d,'dueAtMs',null), day::text;
  foreach other in array array[berlin,la,la+3600000]::bigint[] loop
    update public.tasks set due_on=d where id=k;
    day := public.connect_mcp(hash,'task_update',jsonb_build_object('taskId',k,'dueAtMs',other))->'task';
    assert day @> jsonb_build_object('dueOn',null,'dueAtMs',other), day::text;
    day := public.connect_mcp(hash,'tasks_list',jsonb_build_object('dueFrom',other,'dueTo',other+1))->'tasks';
    assert day @> jsonb_build_array(jsonb_build_object('id',k,'dueOn',null,'dueAtMs',other)), day::text;
  end loop;
  update public.tasks set due_on=d where id=k;
  day := public.connect_mcp(hash,'task_update',jsonb_build_object('taskId',k,'dueAtMs',null))->'task';
  assert day @> '{"dueOn":null,"dueAtMs":null}', day::text;
  update public.user_preferences set time_zone='Europe/Berlin' where user_id=a;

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
  perform public.flow_save_linked('tasks',k,true,jsonb_build_object('project_id',null,'due_at',berlin+40620000,'due_on',d));
  assert (select due_on=d and due_at=berlin from public.tasks where id=k), 'linked, a moment that is not of this day';
  foreach other in array array[berlin,berlin+3600000,null]::bigint[] loop
    perform public.flow_save_linked('tasks',k,true,jsonb_build_object('project_id','local','due_at',other));
    assert (select due_on is null and due_at is not distinct from other from public.tasks where id=k), 'linked, a moment';
    perform public.flow_save_linked('tasks',k,true,jsonb_build_object('due_at',other,'due_on',d));
    assert (select due_on=d and due_at=berlin from public.tasks where id=k), 'linked, a day again';
  end loop;
  -- As the browser writes it, without a function in between.
  update public.tasks set due_at=berlin+1,due_on=d where id=k;
  assert (select due_on=d and due_at=berlin from public.tasks where id=k), 'direct write';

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
