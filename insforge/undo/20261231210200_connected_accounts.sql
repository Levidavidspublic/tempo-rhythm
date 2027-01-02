-- Undo account_reconnect first. Keep settings, but retire access and cancel pending sign-ins.
drop function public.connected_accounts(uuid,text,jsonb);
insert into public.executor_retired(user_id,sealed)
  select user_id,access_token_cipher from public.tempo_account_grants where access_token_cipher is not null;
update public.tempo_account_grants set access_token_cipher=null,pending=null,state_hash=null,
  expires=null,approval=null,deadline=null;
drop trigger retire_account_api on public.tempo_account_grants;
-- Keep RLS and the owner cascade on the archive. Allow repeated rollback/reapply.
do $$ begin
  execute format('alter table public.tempo_account_grants rename to %I',
    '_to_delete_tempo_account_grants_' || txid_current());
  if to_regprocedure('public.connect_executor(uuid,text,jsonb)') is null then
    -- Run in one transaction. Disconnect grants and let the worker finish
    -- every retry before taking the last worker offline.
    lock table public.executor_retired in access exclusive mode;
    if exists(select from public.executor_retired) then
      raise exception 'Drain executor_retired before rollback';
    end if;
    drop function if exists public.connect_executor_undo(uuid,text,jsonb);
    drop function public.executor_removed();
    drop function public.executor_cleanup(text,jsonb);
    alter table public.executor_retired rename to executor_retired_undo;
  end if;
end $$;
