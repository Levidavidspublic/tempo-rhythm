drop function public.coach_check(uuid,text,uuid);
drop table public.coach_probe;
drop function public.chat_thread(uuid,text,jsonb);
alter table public.messages drop column coach_turn;
alter function public.chat_thread_history(uuid,text,jsonb) rename to chat_thread;
drop function public.coach_receipt(text,uuid);
drop table public.coach_receipts;
