begin;
do $$
declare
  u uuid := gen_random_uuid();
  v uuid := gen_random_uuid();
  at_ms bigint := (extract(epoch from (current_date+10+time '23:30'))*1000)::bigint;
  r jsonb;
begin
  insert into auth.users(id,email) values(u,u::text||'@example.invalid'),(v,v::text||'@example.invalid');
  insert into public.time_blocks(user_id,title,local_date,start_minute,duration_minutes,starts_at_ms,ends_at_ms,
    kind,status,source,created_at,updated_at)
    values(u,'Rest',current_date+10,1410,20,at_ms,at_ms+1200000,'break','planned','user',1,1);
  perform public.flow_today(u,'work_hours','{"start":"09:00","end":"17:00"}');
  r := public.flow_today(u,'work_hours','{"start":"22:00","end":"05:00"}');
  assert r#>>'{before,start}'='09:00' and r#>>'{blocks,0,title}'='Rest', r::text;
  assert (select starts_at_ms from public.time_blocks where user_id=u)=at_ms;
  assert public.flow_today(v,'work_hours','{}')='{}';
  assert public.flow_today(u,'work_hours','{}')->>'start'='22:00';
end $$;
rollback;
