begin;
do $$
declare
  u uuid := gen_random_uuid();
  a jsonb := jsonb_build_object('title','Read','events',jsonb_build_array(
    jsonb_build_object('id',gen_random_uuid(),'startsAtMs',1893411900000,'endsAtMs',1893412500000),
    jsonb_build_object('id',gen_random_uuid(),'startsAtMs',1893498300000,'endsAtMs',1893498900000)));
  r jsonb;
begin
  insert into auth.users(id,email) values(u,u::text||'@example.invalid');
  insert into public.calendar_events(user_id,title,starts_at_ms,ends_at_ms,created_at,updated_at)
    values(u,'Rest',1893498000000,1893499200000,1,1);
  r := public.flow_today(u,'repeat_events',a);
  assert r#>>'{overlap,hits,0,minutes}'='10' and r#>>'{overlap,hits,0,at}'='1893498300000',r::text;
  assert not exists(select from public.calendar_events where user_id=u and title='Read');
  assert public.flow_today(u,'check_time',(r->'overlap')||jsonb_build_object('keep',r#>'{overlap,hits}'))='{}';
  assert public.flow_today(u,'repeat_events',a) ? 'events';
  assert (select count(*) from public.calendar_events where user_id=u and title='Read')=2;
end $$;
rollback;
