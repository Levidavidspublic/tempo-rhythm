begin;
do $$
declare
  x uuid := gen_random_uuid();
  y uuid := gen_random_uuid();
  b jsonb;
begin
  insert into auth.users(id,email) values(x,x||'@example.invalid'),(y,y||'@example.invalid');
  assert not has_function_privilege('authenticated','public.flow_play(uuid,text,jsonb)','execute');
  assert not has_table_privilege('anon','public.play_books','select');
  set local role project_admin;
  assert public.flow_play(x,'read','{}')='{"version":0}';
  b := public.flow_play(x,'save','{"version":0,"data":{"stamps":[{"kind":"step"}]}}');
  assert b#>>'{data,stamps,0,kind}'='step';
  assert public.flow_play(x,'save','{"version":0,"data":{}}')->>'error'='stale';
  assert public.flow_play(y,'read','{}')='{"version":0}';
  assert public.flow_play(x,'reset','{"version":1}')->'data'='null';
  assert public.flow_play(x,'save','{"version":1,"data":{}}')->>'error'='stale';
  reset role;
  delete from auth.users where id=x;
  assert not exists(select from public.play_books where user_id=x);
end $$;
rollback;
