-- Disposable test database only. Keep the table when switching off in use.
drop function public.flow_journal(uuid,text,jsonb);
drop table public.private_journal;
