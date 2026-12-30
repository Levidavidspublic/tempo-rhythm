\set ON_ERROR_STOP on
begin;
select set_config('test.a', :'owner_id', true), set_config('test.b', :'other_id', true) \gset
update auth.users set email_verified=true where id in (:'owner_id',:'other_id');
update public.account_gate set approval_status='approved',is_active=true where user_id in (:'owner_id',:'other_id');
set local role project_admin;
do $$
declare
  a uuid:=current_setting('test.a')::uuid;
  b uuid:=current_setting('test.b')::uuid;
  x jsonb:='{"version":0,"book":{"lines":[],"hidden":["getting-started"],"unhelpful":{}}}';
begin
  assert not has_table_privilege('authenticated','public.part_skills','select');
  assert not has_function_privilege('anon','public.flow_part_skills(uuid,text,jsonb)','execute');
  assert not has_function_privilege('authenticated','public.flow_part_skills(uuid,text,jsonb)','execute');
  assert public.flow_part_skills(b,'skills.review','{"version":0,"reviews":{}}')->>'error'='forbidden';
  assert public.flow_part_skills(a,'skills.read','{}')->>'version'='0';
  assert not exists(select from public.part_skills where user_id=a);
  assert public.flow_part_skills(a,'skills.save',x)->>'version'='1';
  assert public.flow_part_skills(a,'skills.save',x)->>'error'='stale';
  assert public.flow_part_skills(b,'skills.read','{}')->>'version'='0';
  assert public.flow_part_skills(b,'skills.save',x||'{"version":1}')->>'error'='stale';
  assert public.flow_part_skills(a,'skills.save',x||'{"version":1}')->>'version'='2';
end $$;
reset role;
update public.account_gate set role='admin' where user_id=:'owner_id';
do $$
declare a uuid:=current_setting('test.a')::uuid; b uuid:=current_setting('test.b')::uuid;
begin
  assert public.flow_part_skills(a,'skills.review','{"version":2,"reviews":{"getting-started":{"name":"Example","date":"2026-01-01"}}}')->>'version'='3';
  assert public.flow_part_skills(b,'skills.read','{}')->'reviews'='{}'::jsonb;
end $$;
update public.account_gate set role='admin' where user_id=:'other_id';
update public.account_gate set is_active=false where user_id=:'owner_id';
do $$
declare a uuid:=current_setting('test.a')::uuid;
begin
  assert public.flow_part_skills(a,'skills.read','{}')->>'error'='approval';
  delete from auth.users where id=a;
  assert not exists(select from public.part_skills where user_id=a);
end $$;
rollback;
