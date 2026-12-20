-- Undo for 20261221010000_tempo-ai-usage.sql. Keeps the data: the table is renamed, never dropped.
drop function public.ai_budget(text,jsonb);
alter table public.ai_usage rename to _to_delete_ai_usage;
alter index public.ai_usage_app_day rename to _to_delete_ai_usage_app_day;
