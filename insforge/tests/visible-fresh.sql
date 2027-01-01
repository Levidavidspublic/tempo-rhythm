begin;
do $$
declare
  u uuid := gen_random_uuid();
  shown uuid := gen_random_uuid();
  hidden uuid := gen_random_uuid();
  d date := (now() at time zone 'UTC')::date;
  args jsonb := jsonb_build_object('date',d,'browserZone','UTC');
  receipt bigint;
  series jsonb;
begin
  insert into auth.users(id,email) values(u,u||'@example.invalid');
  insert into public.tasks(id,user_id,title,status,priority,created_at,updated_at,do_on)
    values(shown,u,'Kites','todo','low',1,1,d-2),(hidden,u,'Wings','todo','low',1,1,d-3);
  assert public.flow_today(u,'start_fresh',args||'{"visibleIds":[]}') @> '{"moved":0}';
  assert public.flow_today(u,'start_fresh',args||jsonb_build_object('visibleIds',array[shown])) @> '{"moved":1}';
  assert (select do_on is null from public.tasks where id=shown);
  assert (select do_on=d-3 from public.tasks where id=hidden);
  select until_ms into receipt from public.today_fresh where user_id=u;
  assert public.flow_today(u,'start_fresh',args||jsonb_build_object('undo',receipt)) @> '{"moved":1}';
  assert (select do_on=d-2 from public.tasks where id=shown);

  perform public.flow_today(u,'work_hours','{"start":"09:00","end":"17:00"}');
  series := jsonb_build_object('title','Read','events',jsonb_build_array(
    jsonb_build_object('id',gen_random_uuid(),'startsAtMs',1893411900000,'endsAtMs',1893412500000),
    jsonb_build_object('id',gen_random_uuid(),'startsAtMs',1893498300000,'endsAtMs',1893498900000)));
  assert public.flow_today(u,'repeat_events',series) ? 'events';
  assert (select count(*) from public.calendar_events where user_id=u and title='Read')=2;
  assert public.flow_today(u,'work_hours','{}')->>'start'='09:00';
  assert (select do_on=d-3 from public.tasks where id=hidden);
end $$;
rollback;
