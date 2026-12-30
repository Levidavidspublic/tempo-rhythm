-- Disable paid traffic first. Keep the original holds, visits and usage.
drop function public.ai_budget(text,jsonb);
alter function public.ai_daily_budget(text,jsonb) rename to ai_budget;
alter table public.ai_holds drop column period_start, drop column feature, drop column charge;
drop table public.ai_period;
drop table public.ai_own_limits;
alter table public.ai_usage drop constraint ai_usage_cost_kind, drop column own_state;
-- The old ledger only knows the site charge.
update public.ai_usage set cost_usd=0 where byok;
alter table public.ai_usage alter column cost_usd type numeric(10,4), alter column cost_usd set not null;
