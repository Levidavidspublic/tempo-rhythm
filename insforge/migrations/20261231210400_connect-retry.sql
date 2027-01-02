-- Account retirement must keep working through an independent MCP rollback.
-- Both producers use the existing queue and the account-aware cleanup worker.
create or replace function public.retire_account_grant() returns trigger
language plpgsql set search_path=pg_catalog,pg_temp as $$
begin
  insert into public.executor_retired(user_id,sealed) values(old.user_id,old.access_token_cipher);
  return old;
end $$;
revoke all on function public.retire_account_grant() from public,anon,authenticated;
create or replace trigger retire_account_api after delete on public.tempo_account_grants
  for each row when (old.access_token_cipher is not null) execute function public.retire_account_grant();

-- Reapply this migration after standalone MCP undo. Replaying the original
-- migration would overwrite shared objects owned by the account migrations.
do $$ begin
  if to_regprocedure('public.connect_executor_undo(uuid,text,jsonb)') is not null then
    alter function public.connect_executor_undo(uuid,text,jsonb) rename to connect_executor;
    create trigger executor_removed after delete on public.connection_secrets
      for each row when (old.access_token_cipher is not null) execute function public.executor_removed();
  end if;
end $$;
