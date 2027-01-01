-- Each of the four limits is named when it stops an answer.
begin;
select set_config('test.a',:'owner_id',true);
update auth.users set email_verified=true where id=:'owner_id';
update public.account_gate set approval_status='approved',is_active=true,deleted_at=null where user_id=:'owner_id';
set local role project_admin;
do $$
declare
  u uuid:=current_setting('test.a')::uuid;
  v int:=(public.part_controls_op(u,'read','{}')->>'version')::int;
  cap text;
  r jsonb;
begin
  foreach cap in array array['AI-COACH-DAY','AI-COACH-MONTH','AI-ALL-DAY','AI-ALL-MONTH'] loop
    r:=public.part_controls_op(u,'save',jsonb_build_object('version',v,'values',jsonb_build_object('AI-ALL-ON','on',cap,'0.02')));
    v:=(r->>'version')::int;
    r:=public.part_controls_op(u,'reserve',jsonb_build_object('version',v,'feature','COACH','cents',3));
    assert r=jsonb_build_object('error','rate-limit','setting',cap),r::text;
  end loop;
  r:=public.part_controls_op(u,'reserve',jsonb_build_object('version',v,'feature','COACH','cents',2));
  assert r->>'day'='2',r::text;
  assert not has_function_privilege('authenticated','public.part_controls_op(uuid,text,jsonb)','execute');
end $$;
rollback;
