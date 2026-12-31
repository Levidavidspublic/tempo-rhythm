begin;
select set_config('test.a', :'owner_id', true) \gset
update auth.users set email_verified=true where id=:'owner_id';
update public.account_gate set approval_status='approved',is_active=true where user_id=:'owner_id';
set local role project_admin;
-- Replace only the clock inside this rolled-back fixture, never the public API.
do $$
declare f regprocedure;
begin
  foreach f in array array['public.flow_medtimes(uuid,text,jsonb)','public.medtimes_tick()']::regprocedure[] loop
    execute replace(pg_get_functiondef(f),'clock_timestamp()','current_setting(''test.instant'')::timestamptz');
    assert not has_function_privilege('authenticated',f,'execute') and not has_function_privilege('anon',f,'execute');
  end loop;
end $$;
-- Forget everything, then save these background times for one person.
create function pg_temp.plan(times jsonb) returns void language plpgsql as $$
declare u uuid:=current_setting('test.a')::uuid;
begin
  delete from public.medtimes where user_id=u;
  insert into public.medtimes(user_id,label,zone,at_time,starts,background)
    select u,coalesce(t->>'name','Example'),coalesce(t->>'zone','UTC'),(t->>'time')::time,'2027-01-01Z',true
      from jsonb_array_elements(times) t;
end $$;
-- One wake-up at this moment. How many notices go out?
create function pg_temp.wake(at timestamptz) returns int language plpgsql as $$
begin
  perform set_config('test.instant',at::text,true);
  return jsonb_array_length(public.medtimes_tick()->'sent');
end $$;
create function pg_temp.answer(at timestamptz,slot_time text,state text) returns void language plpgsql as $$
declare u uuid:=current_setting('test.a')::uuid; s jsonb;
begin
  perform set_config('test.instant',at::text,true);
  select value into strict s from jsonb_array_elements(public.flow_medtimes(u,'today','{}')->'slots') where value->>'time'=slot_time;
  assert public.flow_medtimes(u,'mark',s||jsonb_build_object('state',state))->>'claimed'='false';
end $$;
do $$
declare
  u uuid:=current_setting('test.a')::uuid;
  s jsonb;
begin
  delete from public.push_subscriptions where user_id=u;
  delete from public.outreach_settings where user_id=u;
  insert into public.outreach_settings(user_id,timezone,browser_on,quiet_from,quiet_to,created_at,updated_at)
    values(u,'UTC',false,'22:00','07:00',1,1);
  insert into public.push_subscriptions(user_id,endpoint,keys,created_at) values
    (u,'https://old.invalid','{}',1),(u,'https://new.invalid','{}',3),(u,'https://middle.invalid','{}',2);

  -- Messages turned on two minutes before the next time. Yesterday's notice stays away.
  perform pg_temp.plan('[{"time":"08:00"}]');
  assert pg_temp.wake('2027-01-05 08:00Z')=0, 'sent with messages off';
  update public.outreach_settings set browser_on=true where user_id=u;
  assert pg_temp.wake('2027-01-06 07:58Z')=0, 'yesterday came just before today';
  assert pg_temp.wake('2027-01-06 08:00Z')=1, 'today was lost';
  assert pg_temp.wake('2027-01-06 08:01Z')=0, 'today came twice';

  -- The end of two hours, and a day without a wake-up.
  assert pg_temp.wake('2027-01-08 10:00Z')=0, 'later than two hours';
  assert pg_temp.wake('2027-01-09 09:59Z')=1, 'a notice inside two hours was lost';
  assert pg_temp.wake('2027-01-09 10:00Z')=0;

  -- Quiet hours hold every notice. Afterwards only a short delay is made up for.
  perform pg_temp.plan('[{"time":"23:00"}]');
  assert pg_temp.wake('2027-01-05 23:00Z')=0, 'rang in quiet hours';
  assert pg_temp.wake('2027-01-06 07:01Z')=0, 'eight hours late';
  perform pg_temp.plan('[{"time":"06:30"}]');
  assert pg_temp.wake('2027-01-05 06:30Z')=0 and pg_temp.wake('2027-01-05 06:59Z')=0, 'rang in quiet hours';
  assert pg_temp.wake('2027-01-05 07:00Z')=1 and pg_temp.wake('2027-01-05 07:01Z')=0, 'one notice after quiet hours';
  -- Two times inside quiet hours give one notice, for the later one.
  perform pg_temp.plan('[{"time":"05:30"},{"time":"06:50"}]');
  assert pg_temp.wake('2027-01-05 07:00Z')=1 and pg_temp.wake('2027-01-05 07:01Z')=0, 'two notices after quiet hours';

  -- The same medicine again at ten: the first notice ends half way. The name is read as when it is saved.
  perform pg_temp.plan('[{"time":"08:00"},{"time":"10:00","name":" EXAMPLE "}]');
  assert pg_temp.wake('2027-01-05 09:00Z')=0, 'more than half way to the next time';
  assert pg_temp.wake('2027-01-05 10:00Z')=1;
  assert pg_temp.wake('2027-01-06 08:59Z')=1, 'less than half way';
  -- The next time counts in its own zone: 10:00 in Berlin is 09:00 here.
  perform pg_temp.plan('[{"time":"08:00"},{"time":"10:00","zone":"Europe/Berlin"}]');
  assert pg_temp.wake('2027-01-05 08:30Z')=0, 'the zone of the next time was not read';
  -- Another medicine, or a paused time, does not shorten it.
  perform pg_temp.plan('[{"time":"08:00"},{"time":"10:00","name":"Other"}]');
  assert pg_temp.wake('2027-01-05 09:30Z')=1, 'another medicine took the notice away';
  perform pg_temp.plan('[{"time":"08:00"},{"time":"10:00"}]');
  update public.medtimes set paused=true where user_id=u and at_time='10:00';
  assert pg_temp.wake('2027-01-05 09:30Z')=1, 'a paused time took the notice away';

  -- One moment in two zones, and two times five minutes apart.
  perform pg_temp.plan('[{"time":"08:00"},{"time":"09:00","zone":"Europe/Berlin"}]');
  assert pg_temp.wake('2027-01-05 08:00Z')=1 and pg_temp.wake('2027-01-05 08:01Z')=0, 'two notices at one moment';
  perform pg_temp.plan('[{"time":"08:00"},{"time":"08:05"}]');
  assert pg_temp.wake('2027-01-05 08:00Z')=1 and pg_temp.wake('2027-01-05 08:05Z')=0, 'two notices five minutes apart';
  assert pg_temp.wake('2027-01-05 08:10Z')=1, 'the second time was lost';

  -- "Later" repeats once, but not close to the next time.
  perform pg_temp.plan('[{"time":"08:00"},{"time":"12:00"}]');
  assert pg_temp.wake('2027-01-05 08:00Z')=1;
  perform pg_temp.answer('2027-01-05 08:01Z','08:00','later');
  assert pg_temp.wake('2027-01-05 08:10Z')=0 and pg_temp.wake('2027-01-05 08:11Z')=1, 'later repeats';
  perform pg_temp.answer('2027-01-05 11:48Z','08:00','later');
  assert pg_temp.wake('2027-01-05 11:58Z')=0, 'a repeat two minutes before the next time';
  assert pg_temp.wake('2027-01-05 12:00Z')=1;
  assert pg_temp.wake('2027-01-05 12:11Z')=0;
  perform pg_temp.answer('2027-01-06 11:55Z','08:00','later');
  assert pg_temp.wake('2027-01-06 12:00Z')=1 and pg_temp.wake('2027-01-06 12:05Z')=0
    and pg_temp.wake('2027-01-06 12:11Z')=0, 'a repeat just after the next time';

  -- Every working browser is named, the newest first, and nothing about the medicine.
  perform pg_temp.plan('[{"time":"08:00","name":"Private"}]');
  perform set_config('test.instant','2027-01-05 08:00Z',true);
  s:=public.medtimes_tick()#>'{sent,0}';
  assert s#>>'{target,endpoint}'='https://new.invalid' and jsonb_array_length(s->'others')=2
    and s#>>'{others,0,endpoint}'='https://middle.invalid' and s#>>'{others,1,endpoint}'='https://old.invalid',
    'the browsers in order';
  assert (select array_agg(k order by k) from jsonb_object_keys(s) k)=array['id','others','target'];
  assert (select array_agg(k order by k) from jsonb_object_keys(s->'target') k)=array['endpoint','id','keys'];
end $$;
rollback;
