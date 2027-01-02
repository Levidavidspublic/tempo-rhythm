begin;
do $$
declare
  u1 uuid := gen_random_uuid();
  u2 uuid := gen_random_uuid();
  t uuid;
  other uuid;
  device uuid;
  due bigint := public.reach_ms((current_date+1+time '15:00') at time zone 'UTC');
  args jsonb;
  saved public.coach_outreach;
  server uuid := '00000000-0000-0000-0000-000000000000';
begin
  insert into auth.users(id,email,email_verified) values(u1,u1||'@example.invalid',true),(u2,u2||'@example.invalid',true);
  update public.account_gate set approval_status='approved' where user_id in (u1,u2);
  insert into public.profiles(user_id,onboarded_at,created_at,updated_at) values(u1,1,1,1),(u2,1,1,1)
    on conflict(user_id) do update set onboarded_at=1;
  insert into public.user_preferences(user_id,time_zone,in_app_notifications) values(u1,'UTC',true);
  insert into public.tasks(user_id,title,status,priority,created_at,updated_at)
    values(u1,'Paper','todo','high',1,1) returning id into t;
  insert into public.tasks(user_id,title,status,priority,created_at,updated_at)
    values(u1,'Ink','todo','high',1,1) returning id into other;
  insert into public.push_subscriptions(user_id,endpoint,keys,created_at)
    values(u1,'https://example.invalid/a','{}',1) returning id into device;
  insert into public.coach_outreach(user_id,kind,target_id,due_at,body,once_key,created_at,updated_at)
    values(u2,'job',gen_random_uuid(),due,'Other person','task:other',1,1),(u1,'start',t,due,'Block','start:block',1,1);
  assert public.flow_reach(u1,'remind',jsonb_build_object('taskId',other,'dueAt',due+900000)) ? 'dueAt';
  for i in 0..3 loop
    args := jsonb_build_object('taskId',t,'dueAt',due+i*60000);
    assert public.flow_reach(u1,'remind',args) ? 'dueAt';
    assert (select count(*)=1 and min(due_at)=due+i*60000 from public.coach_outreach
      where user_id=u1 and target_id=t and once_key like 'task:%' and state in ('waiting','snoozed')), 'move';
    if i=1 then update public.coach_outreach set held=true where user_id=u1 and target_id=t and kind='job'; end if;
  end loop;
  select * into strict saved from public.coach_outreach where user_id=u1 and target_id=t and once_key like 'task:%';
  assert public.flow_reach(u1,'remind',args) ? 'dueAt';
  assert (select o=saved from public.coach_outreach o where id=saved.id), 'same time';
  assert public.flow_reach(u1,'remind',args||'{"dueAt":1}') ? 'error';
  assert public.flow_reach(u2,'remind',args) ? 'error';
  update public.user_preferences set in_app_notifications=false where user_id=u1;
  assert public.flow_reach(u1,'remind',args||jsonb_build_object('dueAt',due)) ? 'coachOff';
  assert (select o=saved from public.coach_outreach o where id=saved.id), 'failed save';
  update public.user_preferences set in_app_notifications=true where user_id=u1;
  update public.tasks set title='Canvas',description='Blue' where id=t;
  assert public.flow_reach(u1,'remind',args) ? 'dueAt';
  assert (select body=E'Canvas\nBlue' from public.coach_outreach where id=saved.id), 'fresh words';
  assert public.flow_reach(u1,'remind',args||'{"previewEndpoint":"https://example.invalid/a"}') ? 'dueAt';
  assert (public.flow_reach(u1,'settings',args)->>'reminderAt')::bigint=due+180000;
  assert public.flow_reach(u2,'settings',args)->>'reminderAt' is null;
  assert (select count(*)=3 from public.coach_outreach where (user_id=u2 or kind='start' or target_id=other)
    and state='waiting' and not held and once_key not like 'retired:%');
  perform public.flow_reach(server,'tick',jsonb_build_object('now',due+120000));
  assert not exists(select from public.coach_outreach where target_id=t and sent_at is not null);
  assert public.flow_reach(server,'tick',jsonb_build_object('now',due+180000))->'sent'
    @> jsonb_build_array(jsonb_build_object('previewDevice',device));
  select * into strict saved from public.coach_outreach where target_id=t and state='sent';
  perform public.flow_reach(u1,'answer',jsonb_build_object('id',saved.id,'action','snooze','minutes',1));
  assert (select state='snoozed' from public.coach_outreach where id=saved.id);
  assert public.flow_reach(u1,'remind',args||jsonb_build_object('dueAt',due+300000)) ? 'dueAt';
  perform public.flow_reach(server,'tick',jsonb_build_object('now',due+240000));
  assert (select state='opened' and sent_at=saved.sent_at from public.coach_outreach where id=saved.id);
  perform public.flow_reach(server,'tick',jsonb_build_object('now',due+300000));
  select * into strict saved from public.coach_outreach where target_id=t and state='sent';
  assert split_part(saved.once_key,':',4)='';
  assert public.flow_reach(u1,'remind',args||jsonb_build_object('dueAt',due+360000)) ? 'dueAt';
  assert (select o=saved from public.coach_outreach o where id=saved.id), 'history';
end $$;
rollback;

-- Rehearse a pre-upgrade queue. The older save is due later and was held more recently.
begin;
\ir ../undo/20261231211300_reminder-move.sql
create temp table legacy as select gen_random_uuid() as owner,gen_random_uuid() as task,
  public.reach_ms((current_date+1+time '15:00') at time zone 'UTC') as due;
insert into auth.users(id,email,email_verified) select owner,owner||'@example.invalid',true from legacy;
update public.account_gate set approval_status='approved' where user_id=(select owner from legacy);
insert into public.profiles(user_id,onboarded_at,created_at,updated_at) select owner,1,1,1 from legacy
  on conflict(user_id) do update set onboarded_at=1;
insert into public.user_preferences(user_id,time_zone,in_app_notifications) select owner,'UTC',true from legacy;
insert into public.tasks(id,user_id,title,status,priority,created_at,updated_at)
  select task,owner,'Paint','todo','high',1,1 from legacy;
create temp table triples as
  select gen_random_uuid() as task_id,mode,array[i,j,k] as choices
  from generate_series(1,3) i cross join generate_series(1,3) j cross join generate_series(1,3) k
  cross join unnest(array['tick','clear','held','overdue','tie']) mode;
insert into public.tasks(id,user_id,title,status,priority,created_at,updated_at)
  select task_id,owner,'Three saves','todo','high',1,1 from triples cross join legacy;
do $$
declare
  l legacy;
  r triples;
  choice integer;
begin
  select * into strict l from legacy;
  for r in select * from triples order by (mode='tick') desc loop
    foreach choice in array r.choices loop
      assert public.flow_reach(l.owner,'remind',jsonb_build_object('taskId',r.task_id,'dueAt',l.due+choice*60000)) ? 'dueAt';
      perform pg_sleep(0.002);
    end loop;
    if r.mode='tick' then
      update public.coach_outreach set held=true where target_id=r.task_id and due_at=l.due+r.choices[1]*60000;
      perform public.flow_reach('00000000-0000-0000-0000-000000000000','tick',jsonb_build_object('now',l.due-60000));
      perform pg_sleep(0.002);
    elsif r.mode='held' then
      update public.coach_outreach set held=true where target_id=r.task_id and due_at=l.due+r.choices[1]*60000;
    elsif r.mode='overdue' then
      update public.coach_outreach set due_at=1 where target_id=r.task_id and due_at=l.due+r.choices[1]*60000;
    elsif r.mode='tie' then
      update public.coach_outreach set updated_at=public.reach_ms(statement_timestamp()) where target_id=r.task_id;
    end if;
  end loop;
end $$;
create temp table original_queue as select o.* from public.coach_outreach o join triples on target_id=task_id;
select public.flow_reach(owner,'remind',jsonb_build_object('taskId',task,'dueAt',due+60000)) from legacy;
select public.flow_reach(owner,'remind',jsonb_build_object('taskId',task,'dueAt',due)) from legacy;
update public.coach_outreach set created_at=1,updated_at=due+60000,held=true
  from legacy where user_id=owner and target_id=legacy.task and due_at=due+60000;
\ir ../migrations/20261231211300_reminder-move.sql
\ir ../undo/20261231211300_reminder-move.sql
\ir ../migrations/20261231211300_reminder-move.sql
do $$
declare
  l legacy;
  r triples;
  args jsonb;
begin
  select * into strict l from legacy;
  for r in select * from triples order by mode loop
    args := jsonb_build_object('taskId',r.task_id,'dueAt',l.due+60000);
    if r.mode='clear' then
      assert (select count(*)=1 and min(due_at)=l.due+r.choices[3]*60000 from public.coach_outreach
        where target_id=r.task_id and once_key like 'task:%'), r.choices::text;
    else
      assert not exists(select * from original_queue where target_id=r.task_id except
        select * from public.coach_outreach where target_id=r.task_id), r.mode;
      assert jsonb_array_length(public.flow_reach(l.owner,'settings',args)->'reminderTimes')=
        (select count(*) from original_queue where target_id=r.task_id);
    end if;
    assert public.flow_reach(l.owner,'remind',args) ? 'dueAt';
    assert (select count(*)=1 and min(due_at)=l.due+60000 and not bool_or(held)
      from public.coach_outreach where target_id=r.task_id and once_key like 'task:%'), r.mode;
  end loop;
end $$;
do $$
declare
  l legacy;
begin
  select * into strict l from legacy;
  assert (select count(*)=2 and bool_or(held) from public.coach_outreach where target_id=l.task and once_key like 'task:%');
  assert public.flow_reach(l.owner,'remind',jsonb_build_object('taskId',l.task,'dueAt',l.due)) ? 'dueAt';
  perform public.flow_reach('00000000-0000-0000-0000-000000000000','tick',jsonb_build_object('now',l.due+60000));
  assert (select count(*)=2 and count(sent_at)=1 and max(due_at) filter(where state='sent')=l.due
    from public.coach_outreach where user_id=l.owner and target_id=l.task), 'legacy delivery';
end $$;
rollback;
