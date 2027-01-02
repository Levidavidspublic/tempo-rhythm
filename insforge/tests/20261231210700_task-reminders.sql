begin;
do $$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  task uuid;
  due bigint := public.reach_ms(clock_timestamp())+60000;
  args jsonb;
  server uuid := '00000000-0000-0000-0000-000000000000';
  job uuid;
  failures text[] := '{}';
begin
  insert into auth.users(id,email,email_verified) values(a,a||'@example.invalid',true),(b,b||'@example.invalid',true);
  update public.account_gate set approval_status='approved' where user_id in (a,b);
  insert into public.profiles(user_id,onboarded_at,created_at,updated_at) values(a,1,1,1),(b,1,1,1)
    on conflict(user_id) do update set onboarded_at=1;
  insert into public.tasks(user_id,title,description,status,priority,created_at,updated_at)
    values(a,'Studio','נייר','todo','high',1,1) returning id into task;
  args := jsonb_build_object('taskId',task,'dueAt',due);
  assert public.flow_reach(b,'remind',args) ? 'error';
  assert public.flow_reach(a,'remind',args) ? 'dueAt';
  update public.account_gate set is_active=false where user_id=a;
  assert public.flow_reach(a,'remind',args) ? 'error';
  assert (select body from public.coach_outreach where user_id=a)=E'Studio\nנייר';
  update public.coach_outreach set due_at=1 where user_id=a;
  assert public.flow_reach(b,'settings','{}')->>'missed' is null;
  assert public.flow_reach(a,'settings','{}')->>'missed'=E'Studio\nנייר';
  update public.account_gate set is_active=true where user_id=a;
  insert into public.user_preferences(user_id,time_zone,in_app_notifications) values(a,'UTC',true);
  due := public.reach_ms((current_date+1+time '15:00') at time zone 'UTC');
  args := jsonb_build_object('taskId',task,'dueAt',due);
  delete from public.coach_outreach where user_id=a;
  perform public.flow_reach(a,'remind',args);
  select id into strict job from public.coach_outreach where user_id=a;
  update public.tasks set deleted_at=1 where id=task;
  perform public.flow_reach(server,'tick',jsonb_build_object('now',due-120000));
  update public.tasks set deleted_at=null where id=task;
  assert public.flow_reach(a,'remind',args) ? 'dueAt';
  if (select held from public.coach_outreach where id=job) then failures := failures || array['undo and resave']; end if;
  update public.tasks set status='done' where id=task;
  perform public.flow_reach(server,'tick',jsonb_build_object('now',due-60000));
  update public.tasks set status='todo' where id=task;
  perform public.flow_reach(server,'tick',jsonb_build_object('now',due));
  if not exists(select from public.coach_outreach where id=job and state='sent') then
    failures := failures || array['reopen'];
    -- Isolate the snooze case even if reopening failed.
    update public.coach_outreach set held=false,state='sent',sent_at=due where id=job;
  end if;
  assert public.flow_reach(a,'inbox','{}')->'items' @>
    jsonb_build_array(jsonb_build_object('id',job,'kind','task','targetId',task)), 'task target';
  assert not (public.flow_reach(b,'inbox','{}')->'items' @>
    jsonb_build_array(jsonb_build_object('targetId',task)));
  perform public.flow_reach(a,'answer',jsonb_build_object('id',job,'action','snooze','minutes',1));
  assert (select state='snoozed' from public.coach_outreach where id=job);
  update public.tasks set deleted_at=1 where id=task;
  perform public.flow_reach(server,'tick',jsonb_build_object('now',due+60000));
  if (select state='sent' from public.coach_outreach where id=job) then failures := failures || array['dropped snooze']; end if;
  update public.tasks set deleted_at=null where id=task;
  update public.outreach_settings set skips=2,hold_next=true where user_id=a;
  args := jsonb_build_object('taskId',task,'dueAt',due+120000);
  perform public.flow_reach(a,'remind',args);
  perform public.flow_reach(server,'tick',jsonb_build_object('now',due+120000));
  perform public.flow_reach(server,'tick',jsonb_build_object('now',due+180000));
  if not exists(select from public.coach_outreach where user_id=a and due_at=due+120000 and state='sent')
    then failures := failures || array['two skips']; end if;
  update public.user_preferences set in_app_notifications=false where user_id=a;
  args := jsonb_build_object('taskId',task,'dueAt',due+240000);
  if public.flow_reach(a,'remind',args) ? 'dueAt' or exists(select from public.coach_outreach where user_id=a and due_at=due+240000)
    then failures := failures || array['coach off']; end if;
  insert into public.coach_outreach(user_id,kind,due_at,body,target_id,once_key,state,sent_at,created_at,updated_at)
    values(a,'job',due,'Job result',job,'job:test','sent',due,1,1);
  assert public.flow_reach(a,'inbox','{}')->'items' @>
    jsonb_build_array(jsonb_build_object('kind','job','targetId',job)), 'job target';
  assert cardinality(failures)=0, failures::text;
  delete from auth.users where id=a;
  assert not exists(select from public.coach_outreach where user_id=a);
end $$;
rollback;
