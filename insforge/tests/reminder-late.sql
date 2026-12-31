begin;
do $$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  t1 uuid;
  t2 uuid;
  t3 uuid;
  gone uuid;
  moved uuid;
  due bigint := public.reach_ms((current_date+1+time '15:00') at time zone 'UTC');
  server uuid := '00000000-0000-0000-0000-000000000000';
  sent jsonb;
  job uuid;
begin
  insert into auth.users(id,email,email_verified) values(a,a||'@example.invalid',true),(b,b||'@example.invalid',true);
  update public.account_gate set approval_status='approved' where user_id in (a,b);
  insert into public.profiles(user_id,onboarded_at,created_at,updated_at) values(a,1,1,1),(b,1,1,1)
    on conflict(user_id) do update set onboarded_at=1;
  insert into public.user_preferences(user_id,time_zone,in_app_notifications) values(a,'UTC',true),(b,'UTC',true);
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
  perform public.flow_reach(a,'remind',jsonb_build_object('taskId',t1,'dueAt',due));
  perform public.flow_reach(a,'remind',jsonb_build_object('taskId',t2,'dueAt',due+60000));
  perform public.flow_reach(a,'remind',jsonb_build_object('taskId',t3,'dueAt',due+120000));
  sent := public.flow_reach(server,'tick',jsonb_build_object('now',due+120000+3600001))->'sent';
  assert jsonb_array_length(sent)=1, 'one late notice';
  assert sent #>> '{0,body}' = '3 reminders waited', sent::text;
  assert (sent #>> '{0,waited}')::int = 3;
  assert (select count(*)=3 from public.coach_outreach where user_id=a and state='sent' and target_id in (t1,t2,t3));
  assert public.flow_reach(server,'tick',jsonb_build_object('now',due+120000+3600001))->'sent' = '[]', 'second tick is quiet';

  perform public.flow_reach(a,'remind',jsonb_build_object('taskId',gone,'dueAt',due+180000));
  update public.tasks set deleted_at=1 where id=gone;
  assert public.flow_reach(server,'tick',jsonb_build_object('now',due+180000))->'sent' = '[]', 'deleted never comes';

  perform public.flow_reach(a,'remind',jsonb_build_object('taskId',moved,'dueAt',due+240000));
  select id into strict job from public.coach_outreach where target_id=moved and state='waiting';
  perform public.flow_reach(server,'tick',jsonb_build_object('now',due+240000));
  perform public.flow_reach(a,'answer',jsonb_build_object('id',job,'action','snooze','minutes',10));
  perform public.flow_reach(a,'remind',jsonb_build_object('taskId',moved,'dueAt',due+600000));
  assert public.flow_reach(server,'tick',jsonb_build_object('now',due+240000+600000))->'sent' = '[]'
    or not exists(select from public.coach_outreach where id=job and state='sent' and due_at=due+240000), 'moved snooze stays shut';

  update public.tasks set status='done' where id=t1;
  perform public.flow_reach(a,'remind',jsonb_build_object('taskId',t2,'dueAt',due+800000));
  select id into job from public.coach_outreach where target_id=t2 and state='waiting';
  if job is not null then
    perform public.flow_reach(server,'tick',jsonb_build_object('now',due+800000));
    perform public.flow_reach(a,'answer',jsonb_build_object('id',job,'action','snooze','minutes',1));
    update public.tasks set status='done' where id=t2;
    assert public.flow_reach(server,'tick',jsonb_build_object('now',due+860000))->'sent' = '[]', 'done snooze never comes';
  end if;

  assert public.flow_reach(a,'here',jsonb_build_object('taskId',t3))->>'here' = 'true';
  assert public.flow_reach(a,'here',jsonb_build_object('taskId',gone))->>'here' = 'false';
  assert public.flow_reach(b,'here',jsonb_build_object('taskId',t3))->>'here' = 'false';
  assert public.flow_reach(server,'tick',jsonb_build_object('now',public.reach_ms((current_date+1+time '02:00') at time zone 'UTC')))->'sent' = '[]', 'quiet hours';
end $$;
rollback;
