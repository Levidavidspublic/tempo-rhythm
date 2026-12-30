begin;
do $$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  first_task uuid := gen_random_uuid();
  second_task uuid := gen_random_uuid();
  other_task uuid := gen_random_uuid();
  due bigint := public.reach_ms((current_date+1+time '15:00') at time zone 'UTC');
  server uuid := '00000000-0000-0000-0000-000000000000';
  opts jsonb := jsonb_build_object('includeTaskReminders',true,'userId',b);
  old_settings jsonb;
  args jsonb := jsonb_build_object('taskId',first_task,'dueAt',due);
  phone text := 'https://phone.example.invalid';
  laptop text := 'https://laptop.example.invalid';
  old_job uuid;
  scenario record;
  test_task uuid;
  next_due bigint;
  preview uuid;
  failures text[] := '{}';
  expected jsonb;
begin
  insert into auth.users(id,email,email_verified) values(a,a||'@example.invalid',true),(b,b||'@example.invalid',true);
  update public.account_gate set approval_status='approved' where user_id in (a,b);
  insert into public.profiles(user_id,onboarded_at,created_at,updated_at) values(a,1,1,1),(b,1,1,1)
    on conflict(user_id) do update set onboarded_at=1;
  insert into public.user_preferences(user_id,time_zone,in_app_notifications) values(a,'UTC',true);
  insert into public.tasks(id,user_id,title,status,priority,created_at,updated_at) values
    (first_task,a,'Paper','todo','high',1,1),(second_task,a,'Pencil','in_progress','high',1,1),
    (other_task,b,'Other','todo','high',1,1);
  insert into public.push_subscriptions(user_id,endpoint,keys,created_at) values(a,phone,'{}',1),(a,laptop,'{}',1);
  old_settings := public.flow_reach(a,'settings','{}');
  assert not old_settings ? 'reminders', 'legacy settings';
  assert public.flow_reach(a,'settings','{"includeTaskReminders":false}')=old_settings, 'false';
  assert public.flow_reach(a,'settings','{"includeTaskReminders":"true"}')=old_settings, 'string';
  assert public.flow_reach(a,'settings',opts)=old_settings || '{"reminders":[]}'::jsonb, 'empty';

  assert public.flow_reach(b,'remind',jsonb_build_object('taskId',other_task,'dueAt',due)) ? 'dueAt';
  assert public.flow_reach(a,'remind',args) ? 'dueAt';
  select id into strict old_job from public.coach_outreach where user_id=a;
  assert public.flow_reach(a,'remind',args || jsonb_build_object('dueAt',due+60000)) ? 'dueAt';
  assert (select held from public.coach_outreach where id=old_job), 'replace without endpoint';
  perform public.flow_reach(server,'tick',jsonb_build_object('now',due));
  assert (select held and sent_at is null from public.coach_outreach where id=old_job), 'tick must not revive';
  assert public.flow_reach(a,'remind',args) ? 'dueAt', 'reuse time';
  perform public.flow_reach(server,'tick',jsonb_build_object('now',due+60000));
  assert (select count(*)=1 and min(due_at)=due from public.coach_outreach
    where user_id=a and target_id=first_task and state='sent'), 'only replacement sent';

  -- Each pair starts with its own task so one failure cannot mask another.
  for scenario in select * from (values
    ('preview off',laptop,null,false),
    ('preview on',null,laptop,false),
    ('different device',laptop,phone,false),
    ('resubscribed',laptop,laptop,false),
    ('same time',laptop,null,true)
  ) as cases(label,initial,latest,same_time) loop
    insert into public.tasks(user_id,title,status,priority,created_at,updated_at)
      values(a,scenario.label,'todo','high',1,1) returning id into test_task;
    assert public.flow_reach(a,'remind',jsonb_strip_nulls(jsonb_build_object(
      'taskId',test_task,'dueAt',due,'previewEndpoint',scenario.initial))) ? 'dueAt';
    select id into strict old_job from public.coach_outreach where target_id=test_task;
    if scenario.label='resubscribed' then
      update public.push_subscriptions set deleted_at=2 where endpoint=laptop and deleted_at is null;
      insert into public.push_subscriptions(user_id,endpoint,keys,created_at) values(a,laptop,'{}',3);
    end if;
    next_due := case when scenario.same_time then due else due+60000 end;
    select id into preview from public.push_subscriptions where endpoint=scenario.latest and deleted_at is null;
    assert public.flow_reach(a,'remind',jsonb_strip_nulls(jsonb_build_object(
      'taskId',test_task,'dueAt',next_due,'previewEndpoint',scenario.latest))) ? 'dueAt';
    if not exists(select from public.coach_outreach where id=old_job and held and sent_at is null)
      or not (select count(*)=1 and min(once_key)=concat('task:',test_task,':',next_due,':',preview)
        from public.coach_outreach where target_id=test_task and state='waiting' and not held)
    then failures := array_append(failures,scenario.label); end if;
    update public.tasks set status='done' where id=test_task;
  end loop;
  assert cardinality(failures)=0, failures::text;

  args := jsonb_build_object('taskId',first_task,'dueAt',due+300000);
  assert public.flow_reach(a,'remind',args || jsonb_build_object('previewEndpoint',laptop)) ? 'dueAt';
  assert public.flow_reach(a,'remind',args || jsonb_build_object('previewEndpoint',phone)) ? 'dueAt';
  args := jsonb_build_object('taskId',first_task,'dueAt',due+200000,'previewEndpoint',phone);
  assert public.flow_reach(a,'remind',args) ? 'dueAt';
  assert public.flow_reach(a,'remind',args) ? 'dueAt', 'identical retry';
  assert public.flow_reach(a,'remind',jsonb_build_object('taskId',first_task,'dueAt',1)) ? 'error';
  assert public.flow_reach(a,'remind',jsonb_build_object('taskId',first_task,'dueAt',due)) ? 'error', 'already sent';
  assert (select state='sent' and not held and sent_at is not null from public.coach_outreach
    where user_id=a and once_key=concat('task:',first_task,':',due,':')), 'sent row preserved';
  assert (select count(*)=2 and bool_and(held) from public.coach_outreach
    where target_id=first_task and due_at=due+300000), 'both previous saves held';
  assert public.flow_reach(a,'remind',jsonb_build_object('taskId',second_task,'dueAt',due+100000)) ? 'dueAt';
  assert (select count(*)=2 and count(distinct target_id)=2 from public.coach_outreach
    where user_id=a and target_id in (first_task,second_task) and state='waiting' and not held), 'one per task';

  -- Existing data can still contain duplicates from before the migration.
  insert into public.coach_outreach(user_id,kind,due_at,body,target_id,once_key,created_at,updated_at)
    values(a,'job',due+300000,'Paper',first_task,concat('task:',first_task,':',due+300000,':'),1,1);
  expected := jsonb_build_array(jsonb_build_object('taskId',second_task,'dueAt',due+100000),
    jsonb_build_object('taskId',first_task,'dueAt',due+200000));
  assert public.flow_reach(a,'settings',opts)->'reminders'=expected, 'newest per task, ordered and minimal';
  update public.tasks set status='done' where id=second_task;
  update public.tasks set deleted_at=1 where id=first_task;
  assert public.flow_reach(a,'settings',opts)->'reminders'='[]'::jsonb, 'closed and deleted';
  update public.tasks set deleted_at=null where id=first_task;
  update public.coach_outreach set held=true where user_id=a and state='waiting';
  insert into public.coach_outreach(user_id,kind,due_at,body,target_id,once_key,created_at,updated_at) values
    (a,'job',1,'Past',first_task,'task:past',1,1),
    (a,'job',due,'Job',first_task,'job:ordinary',1,1),
    (a,'job',due,'Other task',other_task,'task:other',1,1),
    (b,'job',due,'Other owner',first_task,'task:foreign',1,1);
  insert into public.coach_outreach(user_id,kind,due_at,body,target_id,once_key,state,sent_at,created_at,updated_at)
    values(a,'job',due,'Sent',first_task,'task:sent','sent',1,1,1);
  assert public.flow_reach(a,'settings',opts)->'reminders'='[]'::jsonb, 'waiting, future, active and owned';
end $$;
rollback;
