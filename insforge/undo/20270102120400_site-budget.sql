-- Disable paid traffic first. Keep the original holds, visits and usage.
drop function public.ai_budget(text,jsonb);
alter function public.ai_daily_budget(text,jsonb) rename to ai_budget;
alter table public.ai_holds drop column period_start, drop column feature, drop column charge;
drop table public.ai_period;
