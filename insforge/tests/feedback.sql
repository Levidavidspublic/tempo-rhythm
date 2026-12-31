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
-- The owner's one notice, the count, the agent and the limits. As the server's own role.
do $$
declare
  a uuid:=current_setting('test.a')::uuid;
  b uuid:=current_setting('test.b')::uuid;
  agent uuid:=gen_random_uuid();
  second uuid:=gen_random_uuid();
  sent jsonb:=jsonb_build_object('id',gen_random_uuid(),'kind','off','words','Secret words stay here.');
  note public.notifications%rowtype;
  stored integer;
begin
  insert into auth.users(id,email,email_verified) values
    (agent,agent::text||'@example.invalid',true),(second,second::text||'@example.invalid',true);
  insert into public.agent_accounts(user_id,password_hash,created_at,updated_at)
    values(agent,'scrypt$1$1$1$fixture$fixture',1,1);
  update public.account_gate set approval_status='approved',is_active=true,legacy_convex_id='agent:'||agent
    where user_id=agent;
  update public.account_gate set approval_status='approved',is_active=true where user_id=second;
  update public.account_gate set role='admin' where user_id=b;
  delete from public.part_feedback;
  delete from public.notifications;
  set local role project_admin;

  if public.part_feedback_op(agent,'inbox','{}')->>'error' is distinct from 'approval'
    or public.part_feedback_op(agent,'mine','{}')->>'error' is distinct from 'approval'
    then raise exception 'an agent reads'; end if;

  if public.part_feedback_op(a,'send',sent)->>'ok' is distinct from 'true' then raise exception 'send'; end if;
  if (select count(*) from public.notifications where user_id=b) is distinct from 1
    then raise exception 'the owner has no notice'; end if;
  if exists(select from public.notifications where user_id is distinct from b)
    then raise exception 'a notice for somebody else'; end if;
  select * into note from public.notifications where user_id=b;
  if note.title is distinct from 'A message is waiting' or note.body is distinct from 'Open Tell us to read it.'
    or to_jsonb(note)::text like '%Secret%' then raise exception 'words in the notice'; end if;
  if public.part_feedback_op(a,'mine','{}') ? 'waiting' then raise exception 'count for a tester'; end if;

  -- Taking a message back and sending it again adds no second notice, nor do many messages.
  perform public.part_feedback_op(a,'undo',sent);
  perform public.part_feedback_op(a,'send',sent);
  if (select count(*) from public.notifications) is distinct from 1 then raise exception 'second notice'; end if;
  for i in 1..200 loop
    perform public.part_feedback_op(a,'send',jsonb_build_object('id',gen_random_uuid(),'kind','off','words','Burst '||i));
  end loop;
  select count(*) into stored from public.part_feedback where user_id=a;
  if stored is distinct from 10 then raise exception 'hour limit stored %',stored; end if;
  if (select count(*) from public.notifications) is distinct from 1 then raise exception 'burst notices'; end if;
  if (public.part_feedback_op(b,'inbox','{}')->>'waiting')::int is distinct from 10 then raise exception 'wrong count'; end if;
  perform public.part_feedback_op(b,'answer',sent||'{"state":"looking","answer":""}');
  if (public.part_feedback_op(b,'inbox','{}')->>'waiting')::int is distinct from 9 then raise exception 'count after answer'; end if;

  if public.part_feedback_op(a,'send',jsonb_build_object('id',gen_random_uuid(),'kind','off','words','One more'))
    is distinct from '{"error":"limit"}'::jsonb then raise exception 'limit answer'; end if;
  -- A message whose first answer got lost is kept already. The limit must not refuse it.
  if public.part_feedback_op(a,'send',sent)->>'ok' is distinct from 'true' then raise exception 'retry at the limit'; end if;
  if public.part_feedback_op(second,'send',jsonb_build_object('id',gen_random_uuid(),'kind','off','words','Mine'))->>'ok'
    is distinct from 'true' then raise exception 'one person limits another'; end if;

  -- The day: 29 older ones leave room for one more.
  update public.part_feedback set created_at=now()-interval '2 hours' where user_id=a;
  insert into public.part_feedback(id,user_id,report,created_at)
    select gen_random_uuid(),a,'{"kind":"off"}',now()-interval '3 hours' from generate_series(1,19);
  if public.part_feedback_op(a,'send',jsonb_build_object('id',gen_random_uuid(),'kind','off','words','Number 30'))->>'ok'
    is distinct from 'true' then raise exception 'day limit too low'; end if;
  if public.part_feedback_op(a,'send',jsonb_build_object('id',gen_random_uuid(),'kind','off','words','Number 31'))->>'error'
    is distinct from 'limit' then raise exception 'day limit'; end if;
  update public.part_feedback set created_at=now()-interval '25 hours' where user_id=a;

  -- After the owner has read the notice, a new message may bring the next one.
  update public.notifications set read_at=1;
  if public.part_feedback_op(a,'send',jsonb_build_object('id',gen_random_uuid(),'kind','off','words','Next day'))->>'ok'
    is distinct from 'true' then raise exception 'limit stays'; end if;
  if (select count(*) from public.notifications where user_id=b and read_at is null) is distinct from 1
    then raise exception 'no notice after reading'; end if;
  raise notice 'Notice, agent, count and limits passed';
end $$;
rollback;
