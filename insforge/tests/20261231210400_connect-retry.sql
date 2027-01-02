-- MCP may be rolled back while management grants still need retirement.
begin;
do $$
begin
  assert exists (select from pg_trigger where tgrelid='public.tempo_account_grants'::regclass
    and tgname='retire_account_api' and tgfoid='public.retire_account_grant()'::regprocedure);
  assert not has_function_privilege('authenticated','public.retire_account_grant()','execute')
     and not has_function_privilege('anon','public.retire_account_grant()','execute');
  assert to_regprocedure('public.connect_executor(uuid,text,jsonb)') is not null;
  assert exists (select from pg_trigger where tgrelid='public.connection_secrets'::regclass
    and tgname='executor_removed' and tgfoid='public.executor_removed()'::regprocedure);
end $$;
set local role project_admin;
\ir ../undo/connect_executor.sql
do $$
declare person uuid:=gen_random_uuid(); job uuid;
begin
  assert to_regprocedure('public.connect_executor(uuid,text,jsonb)') is null;
  assert not has_function_privilege('authenticated','public.connect_executor_undo(uuid,text,jsonb)','execute')
     and not has_function_privilege('anon','public.connect_executor_undo(uuid,text,jsonb)','execute');
  insert into auth.users(id,email) values(person,'orchard@example.invalid');
  insert into public.tempo_account_grants(user_id,id,access_token_cipher)
    values(person,gen_random_uuid(),'orchard');
  delete from public.tempo_account_grants where user_id=person;
  select id into strict job from public.executor_retired where user_id=person and sealed='orchard';
  assert public.executor_cleanup('claim',jsonb_build_object('first',job))#>>'{rows,0,id}'=job::text;
end $$;
\ir ../migrations/20261231210400_connect-retry.sql
do $$ begin
  assert to_regprocedure('public.connect_executor(uuid,text,jsonb)') is not null;
  assert exists (select from public.executor_retired where sealed='orchard' and tries=1);
end $$;
-- Work that waits keeps its worker: neither undo may take the last one away, whichever of the two comes second.
savepoint waiting;
\ir ../undo/20261231210400_connect_retry.sql
\ir ../undo/20261231210500_account_retry.sql
-- A provider that has not answered for two days gets new attempts. The older worker would drop it at once.
update public.executor_retired set created_at=clock_timestamp()-interval '2 days',next_try=clock_timestamp()+interval '1 hour'
  where sealed='orchard';
insert into public.account_retries(retired) select id from public.executor_retired where sealed='orchard'
  on conflict do nothing;
\ir ../undo/20261231210300_account_reconnect.sql
do $$
declare job uuid := (select id from public.executor_retired where sealed='orchard');
begin
  assert public.executor_cleanup('claim',jsonb_build_object('first',job))#>>'{rows,0,id}'=job::text, 'dropped without an attempt';
  assert exists(select from public.executor_retired where id=job), 'a failed attempt ended the work';
end $$;
create function pg_temp.refused(file text) returns boolean language plpgsql as $$
begin
  execute file;
  return false;
exception when raise_exception then
  return sqlerrm='Drain executor_retired before rollback';
end $$;
\set undo_mcp `cat insforge/undo/connect_executor.sql`
\set undo_accounts `cat insforge/undo/20261231210200_connected_accounts.sql`
savepoint pair;
-- MCP goes first and the accounts last.
\ir ../undo/connect_executor.sql
select pg_temp.refused(:'undo_accounts') as held \gset
\if :held
\else
  do $$ begin raise exception 'the accounts undo removed the worker'; end $$;
\endif
rollback to pair;
-- The accounts go first and MCP last.
\ir ../undo/20261231210200_connected_accounts.sql
select pg_temp.refused(:'undo_mcp') as held \gset
\if :held
\else
  do $$ begin raise exception 'the MCP undo removed the worker'; end $$;
\endif
do $$ begin
  assert to_regprocedure('public.executor_cleanup(text,jsonb)') is not null;
  assert exists(select from public.executor_retired where sealed='orchard');
end $$;
rollback to waiting;
-- Simulate confirmation from the worker before its final shutdown.
select public.executor_cleanup('finish',jsonb_build_object('ids',jsonb_agg(id)))
  from public.executor_retired where sealed='orchard';
\ir ../undo/20261231210400_connect_retry.sql
-- Undo MCP first, then the remaining account objects. Reapply both.
\ir ../undo/connect_executor.sql
\ir ../undo/20261231210500_account_retry.sql
\ir ../undo/20261231210300_account_reconnect.sql
\ir ../undo/20261231210200_connected_accounts.sql
\ir ../migrations/20261218170100_connect-executor.sql
\ir ../migrations/20261231210200_connected-accounts.sql
\ir ../migrations/20261231210300_account-reconnect.sql
\ir ../migrations/20261231210400_connect-retry.sql
\ir ../migrations/20261231210500_account-retry.sql
do $$ begin
  assert to_regprocedure('public.connect_executor(uuid,text,jsonb)') is not null;
  assert to_regprocedure('public.connect_executor_undo(uuid,text,jsonb)') is null;
end $$;
rollback;
