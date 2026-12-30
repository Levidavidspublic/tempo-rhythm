drop function public.mode_thread(uuid,text,jsonb);
drop trigger mode_answer on public.messages;
drop function public.mode_stamp();
alter table public.messages drop column mode_receipt;
alter table public.user_preferences drop column tempo_mode;
