-- Who may be deleted, the last admin, and ticks for people who are gone. It leaves nothing behind.
begin;
create temp table who(name text primary key, id uuid not null default gen_random_uuid());
insert into who(name) values('boss'),('second'),('ann'),('bob'),('robot'),('waits');
create function pg_temp.who(n text) returns uuid language sql stable as $$ select id from who where name=n $$;
-- Admins of other fixtures would hide the last one.
update public.account_gate set role='user' where role='admin';
insert into auth.users(id,email,email_verified) select id,name||'-gone@example.invalid',true from who;
insert into auth.users(email,email_verified) values('demo-busy@example.invalid',true),('demo-admin@example.invalid',true)
  on conflict (email) do update set email_verified=true;
insert into who(name,id) select split_part(email,'@',1),id from auth.users where email in ('demo-busy@example.invalid','demo-admin@example.invalid');
update public.account_gate set approval_status='approved',is_active=true where user_id in (select id from who where name<>'waits');
update public.account_gate set approval_status='pending' where user_id=pg_temp.who('waits');
update public.account_gate set role='admin' where user_id=pg_temp.who('boss');
update public.account_gate set legacy_convex_id='agent:'||user_id where user_id=pg_temp.who('robot');
insert into public.agent_accounts(user_id,password_hash,created_at,updated_at) values(pg_temp.who('robot'),'scrypt$16384$8$1$c2FsdA$x',1,1);
insert into public.profiles(user_id,onboarded_at,created_at,updated_at) select id,1,1,1 from who
  on conflict (user_id) do update set onboarded_at=1;
grant select on who to project_admin;

set local role project_admin;
do $$
declare
  zero uuid := '00000000-0000-0000-0000-000000000000';
  boss uuid := pg_temp.who('boss');
  ann uuid := pg_temp.who('ann');
  id_of jsonb;
  before bigint;
begin
  select count(*) into before from auth.users;
  -- One's own account, whatever else is asked for.
  assert public.flow_access(ann,'delete_me',jsonb_build_object('id',boss))=jsonb_build_object('id',ann,'gone',false);
  assert public.flow_access(pg_temp.who('waits'),'delete_me','{}')->>'error'='approval';
  assert public.flow_access(gen_random_uuid(),'delete_me','{}')->>'error'='approval';
  assert public.flow_access(pg_temp.who('demo-busy'),'delete_me','{}')->>'error'='forbidden';
  assert public.flow_access(pg_temp.who('robot'),'delete_me','{}')->>'error'='forbidden';
  assert public.flow_access(boss,'delete_me','{}')->>'error'='conflict', 'the last admin stays';
  -- Someone else's account: an admin only, never their own.
  id_of := jsonb_build_object('id',pg_temp.who('bob'));
  assert public.flow_access(ann,'delete_person',id_of)->>'error'='forbidden';
  assert public.flow_access(boss,'delete_person',id_of)=id_of||'{"gone":false}';
  assert public.flow_access(boss,'delete_person',jsonb_build_object('id',pg_temp.who('robot')))->>'gone'='false';
  assert public.flow_access(boss,'delete_person',jsonb_build_object('id',boss))->>'error'='forbidden';
  assert public.flow_access(boss,'delete_person','{"id":"no"}')->>'error'='validation';
  assert public.flow_access(boss,'delete_person','{}')->>'error'='validation';
  assert public.flow_access(boss,'delete_person',jsonb_build_object('id',gen_random_uuid()))->>'gone'='true';
  -- The server's own question is nobody else's.
  assert public.flow_access(zero,'person_here',jsonb_build_object('id',ann))='{"here":true}';
  assert public.flow_access(zero,'person_here',jsonb_build_object('id',gen_random_uuid()))='{"here":false}';
  assert public.flow_access(boss,'person_here',jsonb_build_object('id',ann))->>'error'='validation';
  assert (select count(*) from auth.users)=before, 'a question deleted someone';

  -- The delete itself refuses the last admin, whoever asks for it.
  begin
    delete from auth.users where id=boss;
    raise exception 'the last admin was deleted';
  exception when insufficient_privilege then null; end;
  assert exists(select from public.account_gate where user_id=boss and role='admin');
  update public.account_gate set role='admin' where user_id in (pg_temp.who('second'),pg_temp.who('demo-admin'));
  assert public.flow_access(pg_temp.who('demo-admin'),'delete_person',jsonb_build_object('id',pg_temp.who('demo-busy')))->>'error'='forbidden';
  assert public.flow_access(boss,'delete_me','{}')->>'gone'='false', 'there is another admin now';
  delete from auth.users where id=pg_temp.who('second');
  update public.account_gate set role='user' where user_id=pg_temp.who('demo-admin');
  assert public.flow_access(boss,'delete_me','{}')->>'error'='conflict';

  -- A tick that meets someone who is gone does nothing, and makes no row for them.
  delete from auth.users where id=ann;
  assert public.reach_person(ann,1800000000000)='[]';
  assert public.updates_person(ann,1800000000000)=0;
  assert not exists(select from public.outreach_settings where user_id=ann)
    and not exists(select from public.update_settings where user_id=ann);
  -- What goes wrong for someone who is here still says so.
  begin
    perform public.reach_person(pg_temp.who('bob'),null);
    raise exception 'a fault was hidden';
  exception when not_null_violation then null; end;
end $$;
reset role;
do $$
begin
  assert not has_function_privilege('authenticated','public.flow_access(uuid,text,jsonb)','execute')
    and not has_function_privilege('anon','public.access_delete_base(uuid,text,jsonb)','execute')
    and not has_function_privilege('authenticated','public.reach_person(uuid,bigint)','execute')
    and not has_function_privilege('authenticated','public.updates_person(uuid,bigint)','execute');
end $$;
rollback;
