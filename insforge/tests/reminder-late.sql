begin;
do $$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  q uuid := gen_random_uuid();
  d uuid := gen_random_uuid();
  e uuid := gen_random_uuid();
  f uuid := gen_random_uuid();
  t1 uuid;
  t2 uuid;
  t3 uuid;
  gone uuid;
  moved uuid;
  done_id uuid;
  due bigint := public.reach_ms((current_date+1+time '15:00') at time zone 'UTC');
  server uuid := '00000000-0000-0000-0000-000000000000';
  sent jsonb;
  job uuid;
  kept uuid;
  i int;
  titles text;
begin
  insert into auth.users(id,email,email_verified) values
    (a,a||'@example.invalid',true),(b,b||'@example.invalid',true),
    (q,q||'@example.invalid',true),(d,d||'@example.invalid',true),
    (e,e||'@example.invalid',true),(f,f||'@example.invalid',true);
  update public.account_gate set approval_status='approved' where user_id in (a,b,q,d,e,f);
  insert into public.profiles(user_id,onboarded_at,created_at,updated_at)
    values(a,1,1,1),(b,1,1,1),(q,1,1,1),(d,1,1,1),(e,1,1,1),(f,1,1,1)
    on conflict(user_id) do update set onboarded_at=1;
  insert into public.user_preferences(user_id,time_zone,in_app_notifications)
    values(a,'UTC',true),(b,'UTC',true),(q,'UTC',true),(d,'UTC',true),(e,'UTC',true),(f,'UTC',true);

  insert into public.tasks(user_id,title,status,priority,created_at,updated_at)
    values(a,'Paper','todo','high',1,1) returning id into t1;
  insert into public.tasks(user_id,title,status,priority,created_at,updated_at)
    values(a,'Ink','todo','high',1,1) returning id into t2;
  insert into public.tasks(user_id,title,status,priority,created_at,updated_at)
    values(a,'Clay','todo','high',1,1) returning id into t3;
  insert into public.tasks(user_id,title,status,priority,created_at,updated_at)
    values(a,'Gone','todo','high',1,1) returning id into gone;
  insert into public.tasks(user_id,title,status,priority,created_at,updated_at)
    values(a,'Moved','todo','high',1,1) returning id into moved;
  insert into public.tasks(user_id,title,status,priority,created_at,updated_at)
    values(a,'Finished','todo','high',1,1) returning id into done_id;
  perform public.flow_reach(a,'remind',jsonb_build_object('taskId',t1,'dueAt',due));
  perform public.flow_reach(a,'remind',jsonb_build_object('taskId',t2,'dueAt',due+60000));
  perform public.flow_reach(a,'remind',jsonb_build_object('taskId',t3,'dueAt',due+120000));
  sent := public.flow_reach(server,'tick',jsonb_build_object('now',due+120000+3600001))->'sent';
  assert jsonb_array_length(sent)=1, 'one late notice';
  assert sent #>> '{0,body}' = '3 reminders waited', sent::text;
  assert (sent #>> '{0,waited}')::int = 3;
  assert sent #>> '{0,taskId}' is null, 'several reminders carry the count, not one task';
  assert sent::text not like '%Paper%' and sent::text not like '%Ink%' and sent::text not like '%Clay%', 'no task words';
  assert (select count(*)=3 from public.coach_outreach where user_id=a and state='sent' and target_id in (t1,t2,t3));
  assert (select count(distinct sent_at)=1 from public.coach_outreach where user_id=a and target_id in (t1,t2,t3));
  assert public.flow_reach(server,'tick',jsonb_build_object('now',due+120000+3600001))->'sent' = '[]', 'second tick is quiet';

  insert into public.tasks(user_id,title,status,priority,created_at,updated_at)
    values(b,'SoonA','todo','high',1,1) returning id into t1;
  insert into public.tasks(user_id,title,status,priority,created_at,updated_at)
    values(b,'SoonB','todo','high',1,1) returning id into t2;
  perform public.flow_reach(b,'remind',jsonb_build_object('taskId',t1,'dueAt',due));
  perform public.flow_reach(b,'remind',jsonb_build_object('taskId',t2,'dueAt',due+1000));
  sent := public.flow_reach(server,'tick',jsonb_build_object('now',due+1000+3300000))->'sent';
  assert jsonb_array_length(sent)=2, '55 minutes is not late';
  assert sent #>> '{0,waited}' is null and sent #>> '{1,waited}' is null, sent::text;
  assert sent #>> '{0,taskId}' is not null and sent #>> '{1,taskId}' is not null, 'one reminder carries its task';

  perform public.flow_reach(a,'remind',jsonb_build_object('taskId',gone,'dueAt',due+180000));
  update public.tasks set deleted_at=1 where id=gone;
  sent := public.flow_reach(server,'tick',jsonb_build_object('now',due+180000))->'sent';
  assert sent = '[]', 'deleted never comes';
  assert not exists(select from public.coach_outreach where target_id=gone and state='sent');
  update public.coach_outreach set state='snoozed', held=false, sent_at=due+180000, due_at=due+180000 where target_id=gone;
  perform public.reach_person(a, due+180000+3600001);
  assert not exists(select from public.coach_outreach where target_id=gone and state='sent'), 'deleted snooze never comes';

  perform public.flow_reach(a,'remind',jsonb_build_object('taskId',moved,'dueAt',due+240000));
  select id into strict job from public.coach_outreach where target_id=moved and state='waiting';
  perform public.flow_reach(server,'tick',jsonb_build_object('now',due+240000));
  perform public.flow_reach(a,'answer',jsonb_build_object('id',job,'action','snooze','minutes',10));
  perform public.flow_reach(a,'remind',jsonb_build_object('taskId',moved,'dueAt',due+600000));
  sent := public.flow_reach(server,'tick',jsonb_build_object('now',due+240000+600000))->'sent';
  assert not exists(select from public.coach_outreach where id=job and state='sent'), 'moved snooze never comes';
  assert not exists(select from jsonb_array_elements(sent) item where item->>'id'=job::text), 'moved snooze is not said';
  assert (select state from public.coach_outreach where id=job) = 'opened', 'the moved snooze is closed';

  perform public.flow_reach(a,'remind',jsonb_build_object('taskId',done_id,'dueAt',due+800000));
  select id into strict job from public.coach_outreach where target_id=done_id and state='waiting';
  perform public.flow_reach(server,'tick',jsonb_build_object('now',due+800000));
  perform public.flow_reach(a,'answer',jsonb_build_object('id',job,'action','snooze','minutes',1));
  update public.tasks set status='done' where id=done_id;
  sent := public.flow_reach(server,'tick',jsonb_build_object('now',due+860000))->'sent';
  assert not exists(select from public.coach_outreach where id=job and state='sent'), 'done snooze never comes';
  assert sent = '[]' or not exists(select from jsonb_array_elements(sent) item where item->>'id'=job::text);
  update public.coach_outreach set state='snoozed', held=false, sent_at=due+800000, due_at=due+860000 where id=job;
  perform public.reach_person(a, due+860000);
  assert (select state from public.coach_outreach where id=job) <> 'sent', 'done snooze stays shut inside reach';

  assert public.flow_reach(a,'here',jsonb_build_object('taskId',t3))->>'here' = 'true';
  assert public.flow_reach(a,'here',jsonb_build_object('taskId',gone))->>'here' = 'false';
  assert public.flow_reach(b,'here',jsonb_build_object('taskId',t3))->>'here' = 'false';

  insert into public.tasks(user_id,title,status,priority,created_at,updated_at)
    values(q,'NightA','todo','high',1,1) returning id into t1;
  insert into public.tasks(user_id,title,status,priority,created_at,updated_at)
    values(q,'NightB','todo','high',1,1) returning id into t2;
  perform public.flow_reach(q,'remind',jsonb_build_object('taskId',t1,'dueAt',due));
  perform public.flow_reach(q,'remind',jsonb_build_object('taskId',t2,'dueAt',due+1000));
  sent := public.flow_reach(server,'tick',jsonb_build_object('now',public.reach_ms((current_date+2+time '02:00') at time zone 'UTC')))->'sent';
  assert sent = '[]', 'quiet hours';
  assert (select count(*)=2 from public.coach_outreach where user_id=q and state='waiting' and target_id in (t1,t2));
  sent := public.flow_reach(server,'tick',jsonb_build_object('now',public.reach_ms((current_date+2+time '15:00') at time zone 'UTC')))->'sent';
  assert sent #>> '{0,body}' = '2 reminders waited', sent::text;

  for i in 1..5 loop
    insert into public.tasks(user_id,title,status,priority,created_at,updated_at)
      values(d,'Five'||i,'todo','high',1,1) returning id into t1;
    perform public.flow_reach(d,'remind',jsonb_build_object('taskId',t1,'dueAt',due+i*1000));
  end loop;
  sent := public.flow_reach(server,'tick',jsonb_build_object('now',due+5000+3600001))->'sent';
  assert sent #>> '{0,body}' = '5 reminders waited', sent::text;
  insert into public.tasks(user_id,title,status,priority,created_at,updated_at)
    values(d,'OnTime','todo','high',1,1) returning id into t2;
  perform public.flow_reach(d,'remind',jsonb_build_object('taskId',t2,'dueAt',due+5000+3600001+60000));
  sent := public.flow_reach(server,'tick',jsonb_build_object('now',due+5000+3600001+60000))->'sent';
  assert jsonb_array_length(sent)=1 and sent #>> '{0,taskId}' = t2::text, 'five late ones leave room for the next on time';
  for i in 1..2 loop
    insert into public.tasks(user_id,title,status,priority,created_at,updated_at)
      values(d,'Cap'||i,'todo','high',1,1) returning id into t1;
    perform public.flow_reach(d,'remind',jsonb_build_object('taskId',t1,'dueAt',due+5000+3600001+120000+i*1000));
    perform public.flow_reach(server,'tick',jsonb_build_object('now',due+5000+3600001+120000+i*1000));
  end loop;
  insert into public.tasks(user_id,title,status,priority,created_at,updated_at)
    values(d,'Over','todo','high',1,1) returning id into t3;
  perform public.flow_reach(d,'remind',jsonb_build_object('taskId',t3,'dueAt',due+5000+3600001+180000));
  sent := public.flow_reach(server,'tick',jsonb_build_object('now',due+5000+3600001+180000))->'sent';
  assert not exists(select from jsonb_array_elements(sent) item where item->>'taskId'=t3::text), 'the day limit still holds';
  assert (select state from public.coach_outreach where target_id=t3) = 'waiting';

  for i in 1..8 loop
    insert into public.tasks(user_id,title,status,priority,created_at,updated_at)
      values(e,'Eight'||i,'todo','high',1,1) returning id into t1;
    perform public.flow_reach(e,'remind',jsonb_build_object('taskId',t1,'dueAt',due+i*1000));
  end loop;
  sent := public.flow_reach(server,'tick',jsonb_build_object('now',due+8000+3600001))->'sent';
  assert sent #>> '{0,body}' = '8 reminders waited', sent::text;
  sent := public.flow_reach(server,'tick',jsonb_build_object('now',public.reach_ms((current_date+1+time '20:30') at time zone 'UTC')))->'sent';
  assert exists(select from jsonb_array_elements(sent) item where item->>'kind'='evening' and item->>'userId'=e::text),
    'eight late ones leave the evening message';

  insert into public.tasks(user_id,title,status,priority,created_at,updated_at)
    values(f,'Snoozed','todo','high',1,1) returning id into t1;
  perform public.flow_reach(f,'remind',jsonb_build_object('taskId',t1,'dueAt',due));
  sent := public.flow_reach(server,'tick',jsonb_build_object('now',due))->'sent';
  select id into strict job from public.coach_outreach where target_id=t1 and state='sent';
  perform public.flow_reach(f,'answer',jsonb_build_object('id',job,'action','snooze','minutes',10));
  for i in 1..3 loop
    insert into public.tasks(user_id,title,status,priority,created_at,updated_at)
      values(f,'Fill'||i,'todo','high',1,1) returning id into t2;
    perform public.flow_reach(f,'remind',jsonb_build_object('taskId',t2,'dueAt',due+i*60000));
    perform public.flow_reach(server,'tick',jsonb_build_object('now',due+i*60000));
  end loop;
  sent := public.flow_reach(server,'tick',jsonb_build_object('now',due+600000+3600001))->'sent';
  assert (select state from public.coach_outreach where id=job) = 'snoozed', 'a late snooze stays on a full day';
  assert not exists(select from jsonb_array_elements(sent) item where item->>'id'=job::text);
  update public.coach_outreach set sent_at=sent_at-86400000
    where user_id=f and state='sent' and id<>job;
  sent := public.flow_reach(server,'tick',jsonb_build_object('now',due+600000+3600001))->'sent';
  assert (select state from public.coach_outreach where id=job) = 'sent', 'the late snooze comes when there is room';
  assert exists(select from jsonb_array_elements(sent) item where item->>'id'=job::text);

  perform public.flow_reach(server,'job',jsonb_build_object('userId',b,'key','pill','body','Medicine is ready.'));
  sent := public.flow_reach(server,'tick',jsonb_build_object('now',public.reach_ms((current_date+2+time '15:00') at time zone 'UTC')))->'sent';
  assert exists(select from jsonb_array_elements(sent) item where item->>'body'='Medicine is ready.' and item->>'userId'=b::text),
    'a job reminder stays its own notice';
end $$;

create function pg_temp.hold_one() returns trigger language plpgsql as $$
begin
  if new.id = nullif(current_setting('j18b.hold', true), '')::uuid and new.state = 'sent' then
    new.state := 'waiting';
    new.sent_at := null;
  end if;
  return new;
end $$;
create trigger j18b_hold before update on public.coach_outreach
  for each row execute function pg_temp.hold_one();

do $$
declare
  h uuid := gen_random_uuid();
  t1 uuid;
  t2 uuid;
  t3 uuid;
  due bigint := public.reach_ms((current_date+1+time '15:00') at time zone 'UTC');
  server uuid := '00000000-0000-0000-0000-000000000000';
  sent jsonb;
  held_id uuid;
begin
  insert into auth.users(id,email,email_verified) values(h,h||'@example.invalid',true);
  update public.account_gate set approval_status='approved' where user_id=h;
  insert into public.profiles(user_id,onboarded_at,created_at,updated_at) values(h,1,1,1)
    on conflict(user_id) do update set onboarded_at=1;
  insert into public.user_preferences(user_id,time_zone,in_app_notifications) values(h,'UTC',true);
  insert into public.tasks(user_id,title,status,priority,created_at,updated_at)
    values(h,'HoldA','todo','high',1,1) returning id into t1;
  insert into public.tasks(user_id,title,status,priority,created_at,updated_at)
    values(h,'HoldB','todo','high',1,1) returning id into t2;
  insert into public.tasks(user_id,title,status,priority,created_at,updated_at)
    values(h,'HoldC','todo','high',1,1) returning id into t3;
  perform public.flow_reach(h,'remind',jsonb_build_object('taskId',t1,'dueAt',due));
  perform public.flow_reach(h,'remind',jsonb_build_object('taskId',t2,'dueAt',due+1000));
  perform public.flow_reach(h,'remind',jsonb_build_object('taskId',t3,'dueAt',due+2000));
  select id into strict held_id from public.coach_outreach where target_id=t1 and state='waiting';
  perform set_config('j18b.hold', held_id::text, true);
  sent := public.flow_reach(server,'tick',jsonb_build_object('now',due+2000+3600001))->'sent';
  assert (select state from public.coach_outreach where id=held_id) = 'waiting', 'the held row stays waiting';
  assert (select sent_at from public.coach_outreach where id=held_id) is null;
  assert (select count(*)=2 from public.coach_outreach where user_id=h and state='sent' and target_id in (t2,t3));
  assert jsonb_array_length(sent)=1, sent::text;
  assert sent #>> '{0,body}' = '2 reminders waited', sent::text;
  assert (sent #>> '{0,waited}')::int = 2;
  assert sent #>> '{0,id}' <> held_id::text, 'the held row does not carry the notice';
end $$;
rollback;

create extension if not exists dblink;
insert into auth.users(id,email,email_verified)
  values('00000000-0000-4000-8000-00000000c0de','lock@example.invalid',true);
update public.account_gate set approval_status='approved' where user_id='00000000-0000-4000-8000-00000000c0de';
insert into public.profiles(user_id,onboarded_at,created_at,updated_at)
  values('00000000-0000-4000-8000-00000000c0de',1,1,1)
  on conflict(user_id) do update set onboarded_at=1;
insert into public.user_preferences(user_id,time_zone,in_app_notifications)
  values('00000000-0000-4000-8000-00000000c0de','UTC',true);
insert into public.tasks(id,user_id,title,status,priority,created_at,updated_at)
  values('00000000-0000-4000-8000-00000000c0df','00000000-0000-4000-8000-00000000c0de','Lock','todo','high',1,1);
select public.flow_reach('00000000-0000-4000-8000-00000000c0de','remind',jsonb_build_object(
  'taskId','00000000-0000-4000-8000-00000000c0df',
  'dueAt',public.reach_ms((current_date+1+time '15:00') at time zone 'UTC')));
select public.flow_reach('00000000-0000-0000-0000-000000000000','tick',jsonb_build_object(
  'now',public.reach_ms((current_date+1+time '15:00') at time zone 'UTC')-1000));
select dblink_connect('j18block', 'dbname='||current_database()
  ||' host='||split_part(current_setting('unix_socket_directories'), ',', 1)
  ||' port='||current_setting('port')||' user='||current_user);
select dblink_exec('j18block', 'begin');
select user_id from dblink('j18block',
  'select user_id from public.outreach_settings where user_id=''00000000-0000-4000-8000-00000000c0de'' for update')
  as t(user_id uuid);
set statement_timeout = '3s';
do $$
declare sent jsonb;
begin
  sent := public.flow_reach('00000000-0000-0000-0000-000000000000','tick',jsonb_build_object(
    'now',public.reach_ms((current_date+1+time '15:00') at time zone 'UTC')))->'sent';
  assert not exists(select from jsonb_array_elements(sent) item
    where item->>'userId'='00000000-0000-4000-8000-00000000c0de'), 'a locked tick sends nothing';
  assert (select state from public.coach_outreach where target_id='00000000-0000-4000-8000-00000000c0df') = 'waiting';
end $$;
reset statement_timeout;
select dblink_exec('j18block', 'rollback');
select dblink_disconnect('j18block');
do $$
declare sent jsonb;
begin
  sent := public.flow_reach('00000000-0000-0000-0000-000000000000','tick',jsonb_build_object(
    'now',public.reach_ms((current_date+1+time '15:00') at time zone 'UTC')))->'sent';
  assert exists(select from jsonb_array_elements(sent) item
    where item->>'userId'='00000000-0000-4000-8000-00000000c0de'
      and item->>'taskId'='00000000-0000-4000-8000-00000000c0df'),
    'the reminder comes once the lock is free';
end $$;
delete from auth.users where id='00000000-0000-4000-8000-00000000c0de';
