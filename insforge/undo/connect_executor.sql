drop function public.connect_executor(uuid,text,jsonb);
drop trigger executor_removed on public.connection_secrets;
drop function public.executor_removed();
drop function public.executor_cleanup(text,jsonb);
-- Keep outstanding work through a rollback.
alter table public.executor_retired rename to executor_retired_undo;
