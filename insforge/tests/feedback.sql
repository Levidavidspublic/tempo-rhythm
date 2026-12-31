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
  x jsonb:=jsonb_build_object('id',gen_random_uuid(),'kind','off','words','The date moved.');
  y jsonb:=x||'{"answer":"Fixed","state":"repaired"}';
begin
  if has_table_privilege('authenticated','public.part_feedback','select') or
    has_function_privilege('authenticated','public.part_feedback_op(uuid,text,jsonb)','execute')
    then raise exception 'open'; end if;
  perform public.part_feedback_op(a,'send',x);
  perform public.part_feedback_op(a,'send',x);
  perform public.part_feedback_op(b,'undo',x);
  if jsonb_array_length(public.part_feedback_op(a,'mine','{}')->'items') is distinct from 1
    or public.part_feedback_op(b,'mine','{}')->'items' is distinct from '[]'::jsonb
    or public.part_feedback_op(b,'answer',y)->>'error' is distinct from 'forbidden'
    or public.part_feedback_op(b,'inbox','{}')->>'error' is distinct from 'forbidden'
    or public.part_feedback_op(b,'counts','{}')->'counts' is distinct from '{}'::jsonb
    then raise exception 'isolation'; end if;
  update public.account_gate set role='admin' where user_id=b;
  perform public.part_feedback_op(b,'answer',y);
  if public.part_feedback_op(a,'mine','{}')#>>'{items,0,answer}' is distinct from 'Fixed'
    then raise exception 'reply'; end if;
  perform public.part_feedback_op(a,'undo',x);
  if exists(select from public.part_feedback where user_id=a) then raise exception 'undo'; end if;
  raise notice 'Isolation, retry, private counts, reply and undo passed';
end $$;
reset role;
do $$
declare
  i int;
  person uuid;
  a uuid:=current_setting('test.a')::uuid;
begin
  for i in 1..6 loop
    person:=gen_random_uuid();
    insert into auth.users(id,email,email_verified) values(person,person::text||'@example.invalid',true);
    insert into public.part_feedback(id,user_id,report,consent)
      values(gen_random_uuid(),person,'{"kind":"off"}',i>1);
  end loop;
  if public.part_feedback_op(a,'counts','{}') is distinct from '{"counts":{"off":5}}'::jsonb
    then raise exception 'opt-in only'; end if;
  delete from auth.users where id=person;
  if exists(select from public.part_feedback where user_id=person)
    or public.part_feedback_op(a,'counts','{}') is distinct from '{"counts":{}}'::jsonb
    then raise exception 'cascade or small cohort'; end if;
  raise notice 'Account deletion and consent passed';
end $$;
rollback;
