drop trigger executor_removed on public.connection_secrets;
do $$ begin
  if to_regclass('public.tempo_account_grants') is null then
    -- Run in one transaction. Disconnect grants and let the worker finish
    -- every retry before taking the last worker offline.
    lock table public.executor_retired in access exclusive mode;
    if exists(select from public.executor_retired) then
      raise exception 'Drain executor_retired before rollback';
    end if;
    drop function public.connect_executor(uuid,text,jsonb);
    drop function public.executor_removed();
    drop function public.executor_cleanup(text,jsonb);
    alter table public.executor_retired rename to executor_retired_undo;
  else
    -- Keep the account worker and queue live. Reapply connect-retry, not
    -- the original MCP migration, to restore the server-only entry point.
    revoke all on function public.connect_executor(uuid,text,jsonb) from public,anon,authenticated;
    alter function public.connect_executor(uuid,text,jsonb) rename to connect_executor_undo;
  end if;
end $$;
