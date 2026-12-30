begin;
update public.account_gate set approval_status='approved' where user_id in (:'owner_id',:'other_id');
select set_config('tempo_test.owner_id',:'owner_id',true);
set local role project_admin;
do $$
declare
  u uuid := current_setting('tempo_test.owner_id')::uuid;
  old jsonb := public.flow_looks(u,'read','{}');
  choice jsonb := old || '{"dial":8,"theme":"dark","questionLimit":0,"speechRate":0.75}';
  args jsonb := jsonb_build_object('before',old,'value',choice);
begin
  assert old->>'theme'='system' and old->>'dial'='5';
  assert public.flow_looks(u,'save',args)=choice;
  assert public.flow_looks(u,'read','{}')=choice;
  assert public.flow_looks(u,'save',args)->>'error'='conflict';
  assert public.flow_looks(u,'save',jsonb_build_object('before',choice,'value',choice||'{"speechRate":9}'))->>'error'='validation';
  assert public.flow_looks(u,'read','{}')=choice;
  assert public.flow_looks(null,'read','{}')->>'error'='forbidden';
  assert not has_function_privilege('authenticated','public.flow_looks(uuid,text,jsonb)','execute');
end $$;
reset role;
select set_config('request.jwt.claims',jsonb_build_object('sub',:'other_id','role','authenticated')::text,true);
set local role authenticated;
do $$
begin
  assert not exists(select from public.user_preferences where user_id=current_setting('tempo_test.owner_id')::uuid);
  update public.coach_settings set dial=1 where user_id=current_setting('tempo_test.owner_id')::uuid;
  assert not found;
end $$;
reset role;
delete from auth.users where id=:'owner_id';
do $$
begin
  assert not exists(select from public.user_preferences where user_id=current_setting('tempo_test.owner_id')::uuid);
  assert not exists(select from public.coach_settings where user_id=current_setting('tempo_test.owner_id')::uuid);
end $$;
rollback;
