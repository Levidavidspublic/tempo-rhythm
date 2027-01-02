begin;
do $$
declare
  u uuid := gen_random_uuid();
  t uuid;
  r jsonb;
  d jsonb := '{"date":"2030-01-01"}';
begin
  insert into auth.users(id,email) values(u,u::text||'@example.invalid');
  insert into public.tasks(user_id,title,status,priority,created_at,updated_at)
    values(u,'Read','todo','medium',1,1) returning id into t;
  perform public.flow_today(u,'block_from_task',d||jsonb_build_object('startMinute',705,'durationMinutes',10,'taskId',t));
  update public.tasks set status='done' where id=t;
  r := public.flow_today(u,'open_day',d);
  assert r#>>'{blocks,0,status}'='done' and r#>>'{load,minutes}'='0', r::text;
  r := public.flow_today(u,'range','{"from":"2030-01-01","to":"2030-01-01"}');
  assert r#>>'{blocks,0,status}'='done';
  update public.tasks set status='todo' where id=t;
  r := public.flow_today(u,'open_day',d);
  assert r#>>'{blocks,0,status}'='planned' and r#>>'{load,minutes}'='15';
end $$;
rollback;
