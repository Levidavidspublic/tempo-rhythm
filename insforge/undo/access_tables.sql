-- Undo for 20261224170000_access-tables.sql. Run access_functions.sql first.
-- Agent accounts cannot sign in without these tables, so they are switched off and lose their mark.
update public.account_gate set is_active = false, legacy_convex_id = null where legacy_convex_id like 'agent:%';
drop index public.ai_usage_user_day;
drop index public.ai_usage_visit;
alter table public.ai_usage drop column visit_id;
drop table public.ai_holds;
drop table public.ai_budget_days;
drop table public.agent_tokens;
drop table public.agent_visits;
drop table public.agent_accounts;
drop table public.access_attempts;
drop table public.access_emails;
