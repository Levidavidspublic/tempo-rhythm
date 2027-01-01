-- Local only. Use insforge/tests as the scripts/insforge-local/run.sh
-- fixture directory. Nothing in this directory is a migration.
begin;
select set_config('test.owner', :'owner_id',true),set_config('test.other', :'other_id',true);
update public.account_gate set approval_status = 'approved' where user_id in (:'owner_id',:'other_id');
select set_config('request.jwt.claim.sub', :'owner_id',true);

-- Seed a real owner row and an onboarded admin so missing data, onboarding
-- and role checks cannot mask a broken admission check. Isolate each cause.
savepoint admission;
update public.profiles set onboarded_at=1 where user_id=:'owner_id';
update public.account_gate set role='admin' where user_id=:'owner_id';
insert into public.flow_items(id,user_id,kind,title,body,enabled)
  values('89100000-0000-4000-8000-000000000099',:'owner_id','card','Private','Answer',true);
do $$
declare
  owner_id uuid := current_setting('test.owner')::uuid;
  scenario text;
  call_sql text;
  calls constant text[] := array[
    'flow_ensure_profile()',
    $q$flow_add_plan('[{"id":"89100000-0000-4000-8000-000000000009","title":"Denied","due_at":1}]')$q$,
    $q$flow_check_task_links(jsonb_populate_record(null::public.tasks,jsonb_build_object('user_id',auth.uid())))$q$,
    $q$flow_save_linked('tasks',gen_random_uuid(),false,'{"title":"Denied","priority":"low","status":"todo"}')$q$,
    $q$flow_archive('flow_items','89100000-0000-4000-8000-000000000099',false)$q$,
    $q$flow_archive('flow_items','89100000-0000-4000-8000-000000000099',true,1)$q$,
    'flow_connection_status()',
    'flow_approvals()',
    $q$flow_decide_approval(current_setting('test.other')::uuid,'revoked')$q$,
    $q$flow_write_time_block('create',gen_random_uuid(),null,'2026-03-08','Denied',0,5,0,300000,'task')$q$,
    'flow_stamp()',
    -- Wave base: server-only functions. No signed-in or anonymous caller may run them.
    $q$flow_dashboards(gen_random_uuid(),'list','{}')$q$,
    $q$flow_messages(gen_random_uuid(),'list','{}')$q$,
    $q$flow_map(gen_random_uuid(),'list','{}')$q$,
    $q$flow_medtimes(gen_random_uuid(),'list','{}')$q$,
    $q$flow_start(gen_random_uuid(),'list','{}')$q$,
    $q$flow_part_skills(gen_random_uuid(),'list','{}')$q$,
    $q$flow_play(gen_random_uuid(),'list','{}')$q$,
    $q$flow_repeat(gen_random_uuid(),'list','{}')$q$,
    $q$flow_looks(gen_random_uuid(),'list','{}')$q$,
    $q$flow_journal(gen_random_uuid(),'list','{}')$q$,
    $q$flow_offline(gen_random_uuid(),'list','{}')$q$,
    $q$flow_today(gen_random_uuid(),'list','{}')$q$,
    $q$flow_private(gen_random_uuid(),'list','{}')$q$,
    $q$flow_quiet(gen_random_uuid(),'list','{}')$q$,
    $q$flow_capture(gen_random_uuid(),'list','{}')$q$,
    $q$flow_pages(gen_random_uuid(),'list','{}')$q$,
    $q$flow_pages(gen_random_uuid(),'save_tasks','{}',''::text)$q$,
    $q$flow_pages(gen_random_uuid(),'save_tasks','{}',''::text,''::text)$q$,
    $q$flow_pages(gen_random_uuid(),'versions','{}',true)$q$,
    $q$flow_pages(gen_random_uuid(),'create_week','{}','','2026-12-28'::date)$q$,
    $q$flow_pages(gen_random_uuid(),'from_template','{}','',gen_random_uuid())$q$,
    $q$flow_coach(gen_random_uuid(),'list','{}')$q$,
    $q$flow_workshop(gen_random_uuid(),'list','{}')$q$,
    $q$flow_reminders(gen_random_uuid(),'list','{}')$q$,
    $q$flow_reach(gen_random_uuid(),'list','{}')$q$,
    $q$flow_jobs(gen_random_uuid(),'list','{}')$q$,
    $q$flow_rooms(gen_random_uuid(),'list','{}')$q$,
    $q$flow_updates(gen_random_uuid(),'list','{}')$q$,
    $q$flow_keys(gen_random_uuid(),'list','{}')$q$,
    $q$flow_guide(gen_random_uuid(),'list','{}')$q$,
    $q$flow_goals(gen_random_uuid(),'list','{}')$q$,
    $q$flow_habits(gen_random_uuid(),'list','{}')$q$,
    $q$flow_self(gen_random_uuid(),'list','{}')$q$,
    $q$flow_proposal(gen_random_uuid(),'list','{}')$q$,
    $q$flow_access(gen_random_uuid(),'admin_list','{}')$q$,
    $q$flow_proposal_kind('task',gen_random_uuid(),'save',gen_random_uuid(),'{"title":"Denied"}')$q$,
    $q$flow_proposal_task(gen_random_uuid(),'save',gen_random_uuid(),'{}')$q$,
    $q$flow_proposal_goal(gen_random_uuid(),'save',gen_random_uuid(),'{}')$q$,
    $q$flow_proposal_event(gen_random_uuid(),'save',gen_random_uuid(),'{}')$q$,
    $q$flow_proposal_block(gen_random_uuid(),'save',gen_random_uuid(),'{}')$q$,
    $q$flow_proposal_page(gen_random_uuid(),'save',gen_random_uuid(),'{}')$q$,
    $q$flow_proposal_memory(gen_random_uuid(),'save',gen_random_uuid(),'{}')$q$,
    $q$flow_proposal_text('{}','title',1)$q$,
    $q$flow_proposal_int('{}','dueAt')$q$,
    $q$flow_proposal_day('{}','date')$q$,
    'flow_proposal_json(null)'
  ];
begin
  -- Require a denial case for every new overload, including trigger helpers.
  if (select count(*) from pg_proc where pronamespace='public'::regnamespace
      and left(proname,5)='flow_') <> cardinality(calls)+2 then
    raise exception 'update Flow denial coverage';
  end if;
  foreach scenario in array array['unverified','pending','revoked','inactive','signed-out','anon'] loop
    update auth.users set email_verified = scenario <> 'unverified' where id=owner_id;
    update public.account_gate set is_active = scenario <> 'inactive',
      approval_status = case when scenario in ('pending','revoked') then scenario else 'approved' end
      where user_id=owner_id;
    perform set_config('request.jwt.claim.sub',
      case when scenario in ('signed-out','anon') then '' else owner_id::text end,true);
    if scenario = 'anon' then
      set local role anon;
      if has_function_privilege('public.flow_admitted()','EXECUTE')
         or has_function_privilege('public.flow_ready()','EXECUTE')
         or has_any_column_privilege('public.flow_items','SELECT,INSERT,UPDATE')
         or has_table_privilege('public.flow_items','DELETE') then
        raise exception 'anonymous Flow grants';
      end if;
    else
      set local role authenticated;
      if public.flow_admitted() is distinct from false or public.flow_ready() is distinct from false
        or exists(select from public.flow_items) then raise exception '%: exposed Flow data',scenario; end if;
      update public.flow_items set enabled=false;
      if found then raise exception '%: updated Flow data',scenario; end if;
    end if;
    if has_any_column_privilege('public.page_tasks','SELECT,INSERT,UPDATE,REFERENCES')
       or has_table_privilege('public.page_tasks','DELETE,TRUNCATE,TRIGGER')
       or has_function_privilege('public.pages_task_changed()','EXECUTE') then
      raise exception '%: page task grants',scenario;
    end if;
    foreach call_sql in array calls loop
      begin
        execute 'select public.' || call_sql;
        raise exception '%: accepted %',scenario,call_sql;
      exception when insufficient_privilege then null; end;
    end loop;
    begin
      insert into public.flow_items(id,user_id,kind,title,body,enabled)
        values(gen_random_uuid(),owner_id,'card','Denied','Answer',true);
      raise exception '%: inserted Flow data',scenario;
    exception when insufficient_privilege then null; end;
    begin
      delete from public.flow_items;
      raise exception '%: allowed delete',scenario;
    exception when insufficient_privilege then null; end;
    reset role;
  end loop;
end $$;
rollback to admission;
update auth.users set email_verified = true where id in (:'owner_id',:'other_id');
set local role authenticated;
do $$
begin
  if not public.account_is_active() or public.flow_ready() then raise exception 'onboarding gate'; end if;
  begin
    perform public.flow_add_plan('[]');
    raise exception 'onboarding bypass';
  exception when insufficient_privilege then null; end;
  insert into public.user_preferences(user_id,time_zone) values (auth.uid(),'America/New_York');
  update public.profiles set name = 'Owner', onboarded_at = 100 where user_id = auth.uid();
  if not public.flow_ready() then raise exception 'onboarding did not unlock'; end if;
end $$;

do $$
declare
  resource text;
  broad boolean;
  mutable_ids boolean;
  writable_tombstone boolean;
  plan jsonb := '[{"id":"89100000-0000-4000-8000-000000000002","title":"שלום","due_at":1},
    {"id":"89100000-0000-4000-8000-000000000001","title":"Next","due_at":2}]';
  ids uuid[];
  block_id uuid := gen_random_uuid();
  version bigint;
  first_archive bigint;
  next_archive bigint;
  nag uuid := gen_random_uuid();
  habit uuid := gen_random_uuid();
  start_ms bigint := extract(epoch from timestamptz '2026-03-08 07:30:00+00')*1000;
begin
  foreach resource in array array['tasks','notes','templates','habits','habit_check_ins','goals',
    'calendar_events','day_plans','time_blocks','focus_blocks','user_preferences','coach_settings',
    'conversations','messages','notifications','memories','nags','flow_items'] loop
    -- Preserve integration's grants exactly. Only flow_items gets a new
    -- column allowlist. Existing RLS still controls access to owner rows.
    broad := resource in ('tasks','notes','habits','habit_check_ins','calendar_events');
    mutable_ids := broad or resource in ('templates','day_plans','time_blocks','nags');
    writable_tombstone := resource not in ('user_preferences','notifications','flow_items');
    if has_table_privilege('authenticated',resource,'DELETE') is distinct from broad or
       has_any_column_privilege('anon',resource,'SELECT,INSERT,UPDATE') is distinct from broad or
       has_column_privilege('authenticated',resource,'user_id','UPDATE') is distinct from mutable_ids or
       has_column_privilege('authenticated',resource,'deleted_at','INSERT,UPDATE') is distinct from writable_tombstone or
       has_column_privilege('authenticated',resource,'id','UPDATE') is distinct from mutable_ids then
      raise exception 'unexpected grants on %',resource;
    end if;
  end loop;
  if has_column_privilege('authenticated','flow_items','kind','UPDATE') or
     not has_any_column_privilege('authenticated','time_blocks','INSERT,UPDATE') or
     not has_any_column_privilege('authenticated','account_gate','INSERT,UPDATE') or
     has_any_column_privilege('authenticated','connections','SELECT') or
     not has_any_column_privilege('authenticated','messages','INSERT,UPDATE') or
     has_any_column_privilege('authenticated','focus_blocks','UPDATE') or
     has_function_privilege('anon','public.flow_add_plan(jsonb)','EXECUTE')
     then raise exception 'privileged write or credential access'; end if;
  ids := public.flow_add_plan(plan);
  if ids <> array[(plan->0->>'id')::uuid,(plan->1->>'id')::uuid] or ids <> public.flow_add_plan(plan)
     or (select array_agg(id order by created_at,id) from public.tasks) is distinct from ids
     or (select count(distinct created_at) from public.tasks) <> 2 then raise exception 'plan retry/order'; end if;
  begin
    perform public.flow_add_plan(jsonb_set(plan,'{1,title}','"changed"'));
    raise exception 'different payload';
  exception when unique_violation then null; end;
  begin
    perform public.flow_add_plan(jsonb_set(plan,'{0,id}',to_jsonb(gen_random_uuid())));
    raise exception 'mixed retry';
  exception when unique_violation then null; end;
  if (select count(*) from public.tasks) <> 2 then raise exception 'partial write'; end if;
  perform public.flow_save_linked('tasks',ids[1],true,'{"status":"done"}');
  if (select completed_at from public.tasks where id=ids[1]) is null then raise exception 'completion'; end if;
  perform public.flow_save_linked('tasks',ids[1],true,'{"status":"todo"}');
  if (select completed_at from public.tasks where id=ids[1]) is not null then raise exception 'reopen'; end if;
  begin
    perform public.flow_save_linked('day_plans',gen_random_uuid(),false,
      jsonb_build_object('local_date','2026-03-08','status','draft','top_task_ids',array[ids[1],ids[1]]));
    raise exception 'duplicate task';
  exception when check_violation then null; end;
  first_archive := public.flow_archive('tasks',ids[1],false);
  if not exists(select from public.tasks where id=ids[1] and deleted_at is not null)
    or exists(select id from public.tasks where id = ids[1] and deleted_at is null) then raise exception 'visible tombstone'; end if;
  begin
    insert into public.focus_blocks(user_id,task_id,started_at_ms,duration_ms,created_at,updated_at)
      values(auth.uid(),ids[1],1,5,1,1);
    raise exception 'deleted link';
  exception when insufficient_privilege then null; end;
  begin
    perform public.flow_archive('tasks',ids[1],true);
    raise exception 'unversioned Undo restored a deletion';
  exception when serialization_failure then null; end;
  perform public.flow_archive('tasks',ids[1],true,first_archive);
  next_archive := public.flow_archive('tasks',ids[1],false);
  begin
    perform public.flow_archive('tasks',ids[1],true,first_archive);
    raise exception 'stale Undo restored a newer deletion';
  exception when serialization_failure then null; end;
  perform public.flow_archive('tasks',ids[1],true,next_archive);
  begin
    perform public.flow_archive('profiles',ids[1],false);
    raise exception 'unlisted archive';
  exception when invalid_parameter_value then null; end;
  insert into public.nags(id,user_id,label,enabled,phrases,created_at,updated_at)
    values(nag,auth.uid(),'Read',true,'[{"id":"phr_01JQ8Z3K4M5N6P7Q8R9S0T1V2W","text":"Read","source":"user","status":"accepted"}]',1,1);
  -- A fast client clock must not extend the server's five-minute Undo window.
  update public.nags set updated_at = floor(extract(epoch from clock_timestamp())*1000) + 3600000
    where id = nag;
  version := public.flow_archive('nags',nag,false);
  if version > floor(extract(epoch from clock_timestamp())*1000) then
    raise exception 'client clock extended Undo window';
  end if;
  perform public.flow_archive('nags',nag,true,version);
  if (select enabled from public.nags where id=nag) is distinct from false then raise exception 'nag resumed'; end if;
  insert into public.habits(id,user_id,name,cadence,created_at,updated_at) values(habit,auth.uid(),'Read','daily',1,1);
  insert into public.habit_check_ins(user_id,habit_id,local_date,checked_at,source,created_at,updated_at)
    values(auth.uid(),habit,'2026-03-08',1,'today',1,1);
  begin
    insert into public.habit_check_ins(user_id,habit_id,local_date,checked_at,source,created_at,updated_at)
      values(auth.uid(),habit,'2026-03-08',2,'habits',1,1);
    raise exception 'duplicate check';
  exception when unique_violation then null; end;
  begin
    perform public.flow_write_time_block('create',block_id,null,'2026-03-08','Spring',150,5,start_ms,start_ms+300000,'task');
    raise exception 'nonexistent local time';
  exception when invalid_parameter_value then null; end;
  perform public.flow_write_time_block('create',block_id,null,'2026-03-08','Spring',210,5,start_ms,start_ms+300000,'task',null,ids[1]);
  select updated_at into strict version from public.time_blocks where id = block_id;
  perform public.write_time_block('status',block_id,version,p_status=>'done');
  begin
    perform public.write_time_block('remove',block_id,version);
    raise exception 'stale version';
  exception when serialization_failure then null; end;
  insert into public.flow_items(id,user_id,kind,title,body,enabled)
    values(gen_random_uuid(),auth.uid(),'card','Q','A',true);
  if public.flow_connection_status() is not null then raise exception 'phantom connection'; end if;
  begin
    perform public.flow_approvals();
    raise exception 'nonadmin';
  exception when insufficient_privilege then null; end;
end $$;

-- Exercise the actual INSERT/RETURNING and update grants, including the
-- generated IDs, and check the named RPCs against nonempty owner data.
do $$
declare
  goal uuid;
  archived_at bigint;
  page uuid := gen_random_uuid();
  project uuid := gen_random_uuid();
  task uuid := gen_random_uuid();
  event uuid := gen_random_uuid();
begin
  insert into public.goals(user_id,title,created_at,updated_at) values(auth.uid(),'Goal',1,1)
    returning id into strict goal;
  update public.goals set progress_percent=50,updated_at=2 where id=goal;
  if (select progress_percent from public.goals where id=goal) <> 50 then raise exception 'goal update'; end if;
  insert into public.notes(id,user_id,title,body,date,page_type,created_at,updated_at) values
    (page,auth.uid(),'Week','Week plan','2026-12-14','weekly',1,1),
    (project,auth.uid(),'Project','Project note',null,'project',1,1);
  begin
    insert into public.notes(id,user_id,title,body,date,page_type,created_at,updated_at)
      values(gen_random_uuid(),auth.uid(),'Week','Copy','2026-12-14','weekly',1,1);
    raise exception 'duplicate weekly page';
  exception when unique_violation then null; end;
  insert into public.tasks(id,user_id,title,status,priority,project_id,checklist,created_at,updated_at)
    values(task,auth.uid(),'First','todo','medium',project::text,'[{"id":"step","text":"Step","completed":false}]',1,1);
  insert into public.day_plans(id,user_id,local_date,status,top_task_ids,created_at,updated_at)
    values(gen_random_uuid(),auth.uid(),'2026-12-15','committed',array[task],1,1);
  insert into public.focus_blocks(id,user_id,task_id,label,started_at_ms,duration_ms,created_at,updated_at)
    values(gen_random_uuid(),auth.uid(),task,null,1000,60000,1,1);
  insert into public.calendar_events(id,user_id,title,start_date,end_date,created_at,updated_at)
    values(event,auth.uid(),'Today','2026-12-15','2026-12-16',1,1);
  update public.calendar_events set start_date=null,end_date=null,starts_at_ms=1000 where id=event;
  begin
    update public.calendar_events set ends_at_ms=1000 where id=event;
    raise exception 'invalid end';
  exception when check_violation then null; end;
  insert into public.templates(id,user_id,name,body,period_type,created_at,updated_at)
    values(gen_random_uuid(),auth.uid(),'Outline','## Heading','none',1,1);
  insert into public.coach_settings(id,user_id,dial,created_at,updated_at) values(gen_random_uuid(),auth.uid(),4,1,1);
  insert into public.memories(id,user_id,content,sector,salience,decay_rate,last_accessed,access_count,source,imported_at,created_at,updated_at)
    values(gen_random_uuid(),auth.uid(),'A line','general',1,0,1,0,'other',1,1,1);
  archived_at := public.flow_archive('goals',goal,false);
  perform public.flow_archive('goals',goal,true,archived_at);
  if not exists(select id from public.goals where id=goal) then raise exception 'goal restore'; end if;
  begin
    update public.flow_items set kind='routine' where kind='card';
    raise exception 'mutable kind';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
insert into public.notifications(user_id,title,body,kind,created_at,updated_at) values
  (:'owner_id','One','A','system',1,1),(:'owner_id','Two','B','billing',1,1),
  (:'other_id','Other','C','reminder',1,1);
with provider as (
  insert into public.oauth_clients(issuer,redirect_uri,client_id,key_version,token_endpoint_auth_method,
    authorization_endpoint,token_endpoint,code_challenge_s256,created_at,updated_at)
    values('issuer','redirect','client',1,'none','auth','token',true,1,1) returning id
)
insert into public.connections(user_id,provider,status,mcp_url,issuer,client_row_id,connected_at,created_at,updated_at)
  select :'owner_id','executor','needs_reauth','local','issuer',id,1,1,1 from provider;
set local role authenticated;
do $$
declare
  notice uuid := (select id from public.notifications where title='One');
begin
  if public.mark_notification_read(notice) <> 1 then raise exception 'read one'; end if;
  if public.mark_notification_read(notice) <> 0 then raise exception 'read twice'; end if;
  if public.mark_all_notifications_read() <> 1 then raise exception 'read all'; end if;
  if public.flow_connection_status() is distinct from 'needs_reauth' then raise exception 'status'; end if;
end $$;

reset role;
update public.profiles set onboarded_at=1 where user_id=:'other_id';
update public.account_gate set role='admin' where user_id=:'other_id';
update public.tasks set deleted_at=1 where user_id=:'owner_id' and due_at=2;
set local role authenticated;
do $$
begin
  begin
    perform public.flow_archive('tasks','89100000-0000-4000-8000-000000000001',true,1);
    raise exception 'expired undo';
  exception when sqlstate 'PT410' then null; end;
end $$;

select set_config('request.jwt.claim.sub', :'other_id',true);
do $$
declare
  target uuid := current_setting('test.owner')::uuid;
  task uuid := '89100000-0000-4000-8000-000000000002';
begin
  if public.flow_connection_status() is not null or not exists (
    select id from public.notifications where read_at is null and title='Other'
  ) then raise exception 'cross owner state'; end if;
  if exists(select id from public.tasks) or exists(select id from public.flow_items)
    or exists(select user_id from public.profiles where user_id=target) then raise exception 'admin read'; end if;
  begin
    perform public.flow_archive('tasks',task,false);
    raise exception 'admin archive';
  exception when no_data_found then null; end;
  begin
    insert into public.tasks(user_id,title,status,priority,created_at,updated_at) values(target,'bad','todo','medium',1,1);
    raise exception 'forged owner';
  exception when insufficient_privilege then null; end;
  begin
    perform public.flow_save_linked('day_plans',gen_random_uuid(),false,
      jsonb_build_object('local_date','2026-03-08','status','draft','top_task_ids',array[task]));
    raise exception 'foreign task';
  exception when no_data_found then null; end;
  if public.flow_approvals() is distinct from jsonb_build_array(jsonb_build_object(
    'id',target,'email','tempo-owner@example.invalid','status','approved')) then raise exception 'approval shape'; end if;
  begin
    perform public.flow_decide_approval(auth.uid(),'revoked');
    raise exception 'self approval';
  exception when insufficient_privilege then null; end;
  perform public.flow_decide_approval(target,'revoked');
end $$;

reset role;
update public.account_gate set role='user' where user_id=:'other_id';
set local role authenticated;
do $$
begin
  begin
    perform public.flow_decide_approval(current_setting('test.owner')::uuid,'approved');
    raise exception 'stale admin';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',current_setting('test.owner'),true);
  perform set_config('realtime.channel_name','tasks:'||auth.uid()::text,true);
  -- The legacy owner channel remains discoverable. Flow content must not.
  if not exists(select from realtime.channels where pattern='tasks:%')
    or exists(select from public.flow_items) or public.flow_ready() then
    raise exception 'revoked subscription';
  end if;
  perform set_config('realtime.channel_name','tasks:'||current_setting('test.other'),true);
  if exists(select from realtime.channels) then raise exception 'foreign subscription'; end if;
  if exists(select id from public.tasks) or exists(select user_id from public.profiles)
    or not exists(select user_id from public.account_gate where approval_status='revoked') then
    raise exception 'revoked access';
  end if;
  begin
    perform public.flow_archive('tasks','89100000-0000-4000-8000-000000000002',false);
    raise exception 'revoked write';
  exception when insufficient_privilege then null; end;
end $$;
rollback;
