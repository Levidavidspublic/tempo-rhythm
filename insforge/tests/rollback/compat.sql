-- Exercise the compatibility windows in one transaction on the disposable
-- December database. The main rollback still runs each undo in order.
begin;
set local role project_admin;
\ir ../../undo/plans.sql
\ir ../../undo/ways.sql
\ir ../../undo/20270102122800_accounts.sql
\ir ../../undo/part-rooms.sql
\ir ../../undo/play.sql
\ir ../../undo/part_skills.sql
\ir ../../undo/start.sql
\ir ../../undo/20270102122300_medtimes.sql
\ir ../../undo/map.sql
\ir ../../undo/answers.sql
\ir ../../undo/20270102122000_modes.sql
\ir ../../undo/messages.sql
\ir ../../undo/20270102121800_search.sql
\ir ../../undo/20270102121700_calendars.sql
\ir ../../undo/reminders.sql
\ir ../../undo/feedback.sql
\ir ../../undo/workshop.sql
\ir ../../undo/morning.sql
\ir ../../undo/dashboard-requests.sql
\ir ../../undo/crew-allowlist.sql
\ir ../../undo/crew-recipients.sql
\ir ../../undo/crew-history.sql
\ir ../../undo/crew.sql
\ir ../../undo/20270102120700_visible-fresh.sql
\ir ../../undo/20270102120600_domain-owner.sql
\ir ../../undo/20270102120500_domains.sql
\ir ../../undo/20270102120400_site-budget.sql
\ir ../../undo/20270102120300_who-answers.sql
\ir ../../undo/20270102120200_quiet.sql
\ir ../../undo/20270102120100_private-pages.sql
\ir ../../undo/20270102120000_transfer.sql
\ir ../../undo/saved_state.sql
\ir ../../undo/schedule_recovery.sql
\ir ../../undo/tasks_due-day.sql
\ir ../../undo/20261227180000_today-by-day.sql

do $$
declare
  u uuid := (select id from auth.users where email='keeper@example.invalid');
  stamp bigint := public.access_ms()+300000;
  d date := (now() at time zone 'UTC')::date;
  result jsonb;
begin
  insert into public.today_fresh(user_id,local_date,until_ms,previous)
    select u,d,stamp,jsonb_build_array(jsonb_build_object('id',id,'version',updated_at,'do_on',d-1))
      from public.tasks where user_id=u and title='Read';
  result := public.flow_today(u,'start_fresh',jsonb_build_object('date',d,'browserZone','UTC','undo',stamp));
  assert result @> '{"moved":1,"skipped":0}', result::text;
  assert exists(select from public.tasks where user_id=u and do_on=d-1 and due_at is not null);
  insert into public.ai_usage(user_id,app,provider,model,cost_usd)
    values(u,'fixture','fake','test',1),(u,'fixture','fixture','test',0.25);
  insert into public.harness_runs(user_id,goal,plan,status,completed,lease,lease_until,created_at,updated_at)
    values(u,'Read','[{"action":"order","text":"Put the steps in order"}]','running',1,gen_random_uuid(),now(),1,1);
end $$;

\ir ../../undo/access_email.sql
\ir ../../undo/access_delete.sql
\ir ../../undo/access_functions.sql
\ir ../../undo/jobs_actions.sql
\ir ../../undo/jobs_limits.sql
\ir ../../undo/jobs_checkpoint.sql
\ir ../../undo/capture_tasks.sql
do $$
declare
  u uuid := (select id from auth.users where email='keeper@example.invalid');
  k uuid;
begin
  assert public.ai_budget('spent_today','{"app":"fixture"}') @> '{"usd":0.25}';
  assert exists(select from public.harness_runs where user_id=u and status='paused'
    and lease is null and lease_until is null and completed=1);
  update public.tasks set checklist='[{"id":"keep"},{"id":"added"}]' where user_id=u and title='Read' returning id into k;
  perform public.flow_proposal_task(u,'undo',gen_random_uuid(),
    jsonb_build_object('taskId',k,'checklist','[{"id":"added"}]'::jsonb));
  assert exists(select from public.tasks where id=k and checklist='[{"id":"keep"}]'::jsonb and deleted_at is null);
end $$;
rollback;

-- Interrupted reapply leaves an empty column, unlike a clear after recovery.
begin;
set local role project_admin;
insert into public.flow_proposals(user_id,kind,title,payload,confidence,from_area,created_at,updated_at)
  select user_id,kind,title,payload,confidence,from_area,created_at+n,updated_at+n
  from public.flow_proposals cross join generate_series(1,2) n where title='Return';
\ir ../../undo/tasks_due-day.sql
-- As after lead_proposals.sql, the view still points at the previous table.
alter table public.flow_proposals rename to saved_proposals;
create table public.flow_proposals (like public.saved_proposals including all);
insert into public.flow_proposals(id,user_id,kind,title,payload,confidence,from_area,status,created_at,updated_at)
  select id,user_id,kind,title,case when n=1 then payload else payload||'{"dueOn":"2027-01-05"}' end,
    confidence,from_area,case when n=1 then 'rejected' else 'pending' end,created_at,updated_at+1
  from (select *,row_number() over(order by created_at desc) n from public.saved_proposals where title='Return') p
  where n<=2;
\ir ../../migrations/20261228100000_tasks-due-day.sql
\ir ../../undo/tasks_due-day.sql
\ir ../../migrations/20261228100000_tasks-due-day.sql
\ir ../../migrations/20261228130500_restore-days.sql
do $$ begin
  assert exists(select from public.tasks where title='Read' and due_on='2027-01-03'), 'lost interrupted day';
  assert (select count(*)=1 from public.flow_proposals where title='Return' and status='pending'
    and payload->>'dueOn'='2027-01-04'), 'lost interrupted proposal';
  assert exists(select from public.flow_proposals where title='Return' and status='rejected'
    and not payload ? 'dueOn'), 'revived rejected proposal';
  assert exists(select from public.flow_proposals where title='Return' and status='pending'
    and payload->>'dueOn'='2027-01-05'), 'lost newer proposal day';
  update public.flow_proposals set payload=payload-'dueOn' where title='Return' and payload->>'dueOn'='2027-01-04';
  -- Clear every restored day, including the plan fixture, before the next undo in this transaction.
  update public.tasks set due_at=due_at where due_on is not null;
end $$;
\ir ../../undo/tasks_due-day.sql
\ir ../../migrations/20261228100000_tasks-due-day.sql
\ir ../../migrations/20261228130500_restore-days.sql
do $$ begin
  assert exists(select from public.tasks where title='Read' and due_at is not null and due_on is null), 'revived cleared day';
  assert exists(select from public.flow_proposals where title='Return' and status='pending'
    and not payload ? 'dueOn' and due_payload_undo is null), 'revived cleared proposal day';
end $$;
rollback;

-- A delayed tick carries the generation it saw before the team resumed.
begin;
set local role project_admin;
do $$
declare
  u uuid := (select id from auth.users where email='keeper@example.invalid');
  job uuid;
begin
  insert into public.harness_runs(user_id,goal,plan,status,team_key,version,created_at,updated_at)
    values(u,'Read','[{"action":"join","text":"Put both parts together"}]','running',gen_random_uuid(),2,1,1)
    returning id into job;
  for generation in 1..3 loop
    if generation=2 then
      update public.harness_runs set status='stopped',version=3 where id=job;
    end if;
    insert into public.agent_updates(user_id,who_kind,who_id,who_key,name,kind,run,body,at,once_key,created_at,updated_at)
      values(u,'job',job,'job:'||job,'Team','done',generation::text,'Stopped',1,'stop-'||generation,1,1);
    assert (select count(*) from public.coach_outreach where target_id=job)
      = case when generation=3 then 1 else 0 end, 'wrong team completion';
  end loop;
end $$;
rollback;

-- A shifted task follows its fence. A missing fence stays detached.
begin;
set local role project_admin;
\ir ../../undo/pages_tasks.sql
\ir ../../migrations/20261226120000_pages-tasks.sql
savepoint before_move;
update public.notes set body=E'Intro\n'||body where title='Reading';
\ir ../../migrations/20261228130300_restore-pages.sql
do $$ begin
  assert exists(select from public.page_tasks where start_pos=7), 'lost shifted fence';
end $$;
rollback to before_move;
update public.notes set body='Other text' where title='Reading';
\ir ../../migrations/20261228130300_restore-pages.sql
do $$ begin
  assert exists(select from public.page_tasks where start_pos=0), 'missing fence still active';
end $$;
rollback;
