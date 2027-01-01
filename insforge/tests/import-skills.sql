begin;
set local role project_admin;
do $$
declare
  u uuid := gen_random_uuid();
  k uuid := gen_random_uuid();
  skill jsonb := '{"name":"read","description":"Read notes","body":"Read my notes."}';
  r jsonb;
begin
  insert into auth.users(id,email,email_verified) values(u,u::text||'@example.invalid',true);
  update public.account_gate set approval_status='approved',is_active=true where user_id=u;
  r := public.flow_self(u,'import',jsonb_build_object('id',k,'last',true,
    'skills',jsonb_build_array(skill,skill),'seen','{"skills":["new","new"],"words":["new"]}'::jsonb,
    'words','[{"word":"book","meaning":"reading"}]'::jsonb));
  assert r @> '{"skills":1,"words":1}',r::text;
  assert (select count(*)=1 from public.connect_skills where user_id=u and deleted_at is null);
  assert exists(select from public.self_items where import_id=k and kind='skill' and before is null);
end $$;
rollback;
