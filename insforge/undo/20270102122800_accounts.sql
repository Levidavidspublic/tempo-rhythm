drop function public.part_accounts(uuid,text,jsonb),public.account_book(uuid);
drop trigger account_downshift on public.account_preferences;
drop function public.account_downshift();
drop table public.account_calls,public.account_jobs,public.account_rooms,public.account_profiles,public.account_preferences;
