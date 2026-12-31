drop function public.ai_budget(text,jsonb);
alter function public.ai_site_budget(text,jsonb) rename to ai_budget;
alter table public.ai_usage drop column plan_usd;
drop function public.answer_settings(uuid,text,jsonb);
alter function public.settings_before_receipts(uuid,text,jsonb) rename to answer_settings;
drop function public.chat_thread(uuid,text,jsonb);
alter function public.chat_before_receipts(uuid,text,jsonb) rename to chat_thread;
