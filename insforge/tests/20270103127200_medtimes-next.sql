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
create function pg_temp.plan(times jsonb) returns void language plpgsql as $$
declare u uuid:=current_setting('test.a')::uuid;
begin
  delete from public.medtimes where user_id=u;
  insert into public.medtimes(user_id,label,zone,at_time,starts,background,pauses)
    select u,'Example',coalesce(t->>'zone','UTC'),(t->>'time')::time,coalesce((t->>'starts')::timestamptz,'2027-01-01Z'),true,
      coalesce((t->>'pauses')::tstzmultirange,'{}') from jsonb_array_elements(times) t;
end $$;
create function pg_temp.wake(at timestamptz) returns int language plpgsql as $$
begin
  perform set_config('test.instant',at::text,true);
  return jsonb_array_length(public.medtimes_tick()->'sent');
end $$;
do $$
declare u uuid:=current_setting('test.a')::uuid;
begin
  delete from public.push_subscriptions where user_id=u;
  delete from public.outreach_settings where user_id=u;
  insert into public.outreach_settings(user_id,timezone,browser_on,quiet_from,quiet_to,created_at,updated_at)
    values(u,'UTC',true,'22:00','23:00',1,1);
  insert into public.push_subscriptions(user_id,endpoint,keys,created_at) values(u,'https://one.invalid','{}',1);

  -- 90 minutes late is inside the two hours. A second time at 10:00 ends it at 09:00, when that time comes.
  perform pg_temp.plan('[{"time":"08:00"},{"time":"10:00"}]');
  assert pg_temp.wake('2027-01-05 09:30Z')=0, 'the next time was not counted';
  -- It was saved for tomorrow on: nothing comes at ten today.
  perform pg_temp.plan('[{"time":"08:00"},{"time":"10:00","starts":"2027-01-05 10:01Z"}]');
  assert pg_temp.wake('2027-01-05 09:30Z')=1, 'a time before its start was counted';
  -- Ten o'clock lies in a pause that has an end.
  perform pg_temp.plan('[{"time":"08:00"},{"time":"10:00","pauses":"{[2027-01-05 09:45Z,2027-01-05 10:15Z)}"}]');
  assert pg_temp.wake('2027-01-05 09:30Z')=1, 'a time inside a pause was counted';
  assert pg_temp.wake('2027-01-06 09:30Z')=0, 'the day after the pause was not counted';
  -- 02:30 does not exist in New York on 14 March 2027. It would be read as 07:30 UTC.
  perform pg_temp.plan('[{"time":"06:00"},{"time":"02:30","zone":"America/New_York"}]');
  assert pg_temp.wake('2027-03-14 07:00Z')=1, 'a time that the clock skips was counted';
  assert pg_temp.wake('2027-03-15 06:20Z')=0, 'the ordinary day after was not counted';
end $$;
rollback;
