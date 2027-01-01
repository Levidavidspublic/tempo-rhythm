-- Shared with the Chromium fixture. Offsets from the local day, 9 means absent.
begin;
create temp table cases (planned integer, deadline integer, bucket text);
insert into cases values
(-1,-1,'left'),(-1,0,'today'),(-1,1,'left'),(-1,9,'left'),
(0,-1,'today'),(0,0,'today'),(0,1,'today'),(0,9,'today'),
(1,-1,'future'),(1,0,'today'),(1,1,'future'),(1,9,'future'),
(9,-1,'left'),(9,0,'today'),(9,1,'future'),(9,9,'loose');

do $$
declare
  z text;
  d date := '2026-12-27';
  a uuid;
  b uuid := gen_random_uuid();
  result jsonb;
  r record;
  morning text;
begin
  insert into auth.users(id,email) values(b,b::text||'@example.invalid');
  foreach z in array array['Asia/Jerusalem','Asia/Kathmandu','America/New_York'] loop
    a := gen_random_uuid();
    insert into auth.users(id,email) values(a,a::text||'@example.invalid');
    insert into public.tasks(user_id,title,status,priority,do_on,due_at,created_at,updated_at)
      select a,planned||'/'||deadline,'todo','medium',d+nullif(planned,9),
        extract(epoch from ((d+nullif(deadline,9)+time '00:15') at time zone z))*1000,1,1 from cases;
    result := public.flow_today(a,'open_day',jsonb_build_object('date',d,'browserZone',z));
    for r in select planned||'/'||deadline as title,bucket from cases loop
      assert (result->'tasks' @> jsonb_build_array(jsonb_build_object('title',r.title))) = (r.bucket in ('today','loose')), z||' current '||r.title;
      assert (result->'later' @> jsonb_build_array(jsonb_build_object('title',r.title))) = (r.bucket='left'), z||' left '||r.title;
    end loop;
    assert result#>>'{tasks,-1,title}'='9/9';
    result := public.flow_today(b,'open_day',jsonb_build_object('date',d,'browserZone',z));
    assert result->'tasks'='[]'::jsonb and result->'later'='[]'::jsonb;
    -- A saved block clock must not override the local dates of tasks.
    insert into public.day_plans(user_id,local_date,timezone,status,mode,mood,top_task_ids,created_at,updated_at)
      select a,d,'America/Los_Angeles','draft','small',1,array[id],1,1
        from public.tasks where user_id=a and title='9/9';
    result := public.flow_today(a,'open_day',jsonb_build_object('date',d,'browserZone',z));
    assert result#>>'{tasks,0,title}'='9/9' and result#>>'{plan,mode}'='small';
    assert result->'tasks' @> '[{"title":"1/0"}]' and not result->'tasks' @> '[{"title":"1/9"}]';
    update public.tasks set status='cancelled' where user_id=a and title not in ('0/1','1/9','1/0','9/9');
    morning := public.reach_morning(a,d,z,0);
    assert morning like '%0/1%' and morning like '%1/0%' and morning like '%9/9%' and morning not like '%1/9%', morning;
    assert public.reach_morning(b,d,z,0) not like '%0/1%';
    -- Explicit commitments remain in the message even with a past deadline.
    update public.tasks set status='todo' where user_id=a and title in ('9/-1','0/-1');
    update public.day_plans set top_task_ids=array(select id from public.tasks where user_id=a and title='9/-1')
      where user_id=a and local_date=d;
    insert into public.time_blocks(user_id,title,local_date,start_minute,duration_minutes,starts_at_ms,ends_at_ms,
      kind,task_id,status,source,created_at,updated_at)
      select a,'With block',d,600,30,ms,ms+1800000,'task',id,'planned','user',1,1
        from public.tasks cross join lateral (select extract(epoch from ((d+time '10:00') at time zone z))*1000 as ms) start_time
        where user_id=a and title='0/-1';
    morning := public.reach_morning(a,d,z,0);
    assert morning like '%9/-1%With block%10:00%', morning;
    update public.tasks set do_on=d+1 where user_id=a and title in ('9/-1','0/-1');
    morning := public.reach_morning(a,d,z,0);
    assert morning like '%9/-1%With block%10:00%', morning;
    assert public.reach_morning(b,d,z,0) not like '%With block%';
  end loop;
end $$;
-- Keep enough daylight for three suggestions regardless of the host clock.
do $$
declare
  z text := case when extract(hour from now() at time zone 'UTC') < 12 then 'Asia/Kathmandu' else 'America/New_York' end;
  d date := (now() at time zone z)::date;
  a uuid := gen_random_uuid();
  args jsonb := jsonb_build_object('date',d,'browserZone',z);
  ideas jsonb;
  due bigint := extract(epoch from ((d+3+time '17:45') at time zone z))*1000;
  undo bigint;
begin
  insert into auth.users(id,email) values(a,a::text||'@example.invalid');
  insert into public.tasks(user_id,title,status,priority,do_on,due_at,created_at,updated_at) values
    (a,'Later','todo','high',d+1,null,1,1),
    (a,'First','todo','low',d,due,2,2),
    (a,'Loose','todo','high',null,null,3,3),
    (a,'Earlier','todo','high',d-1,due,4,4);
  ideas := public.flow_today(a,'suggest_day',args)->'proposals';
  assert ideas#>>'{0,title}'='First' and ideas#>>'{1,title}'='Loose' and not ideas @> '[{"title":"Later"}]';
  update public.tasks set do_on=d+1 where user_id=a and title='First';
  ideas := public.flow_today(a,'suggest_day',args)->'proposals';
  assert not ideas @> '[{"title":"First"}]';
  insert into public.tasks(user_id,title,status,priority,do_on,due_at,created_at,updated_at)
    select a,'Plan '||n,'todo','medium',d+n,
      extract(epoch from ((d+case when n=-1 then 0 else -2 end+time '11:00') at time zone z))*1000,1,1
    from generate_series(-1,1) n;
  assert public.flow_today(a,'start_fresh',args) @> '{"moved":2}';
  assert (select do_on is null and due_at=due from public.tasks where user_id=a and title='Earlier');
  assert (select do_on is null from public.tasks where user_id=a and title='Plan -1');
  assert (select do_on=d from public.tasks where user_id=a and title='Plan 0');
  assert (select do_on=d+1 from public.tasks where user_id=a and title='Plan 1');
  select until_ms into undo from public.today_fresh where user_id=a;
  assert public.flow_today(a,'start_fresh',args||jsonb_build_object('undo',undo)) @> '{"moved":2,"skipped":0}';
  assert (select do_on=d-1 and (to_timestamp(due_at/1000.0) at time zone z)::date=d
    from public.tasks where user_id=a and title='Plan -1');
  assert (select do_on=d-1 and due_at=due from public.tasks where user_id=a and title='Earlier');
end $$;
rollback;
