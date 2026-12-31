drop function public.ai_budget(text,jsonb);
alter function public.ai_site_budget(text,jsonb) rename to ai_budget;
alter table public.ai_usage drop column plan_usd;
