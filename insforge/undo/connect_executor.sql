drop function public.connect_executor(uuid,text,jsonb);
drop trigger executor_removed on public.connection_secrets;
-- Account management still needs its deletion trigger, queue and worker.
do $$ begin
  if to_regclass('public.tempo_account_grants') is null then
    drop function public.executor_removed();
    drop function public.executor_cleanup(text,jsonb);
    alter table public.executor_retired rename to executor_retired_undo;
  end if;
end $$;
