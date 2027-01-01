-- Undo for 20261225180000_clock-zone.sql.
drop function public.flow_reach(uuid,text,jsonb);
alter function public.reach_clock_base(uuid,text,jsonb) rename to flow_reach;
drop function public.flow_jobs(uuid,text,jsonb);
alter function public.jobs_clock_base(uuid,text,jsonb) rename to flow_jobs;
drop trigger if exists user_preferences_mark_zone_chosen on public.user_preferences;
drop function if exists public.mark_zone_chosen();
drop function public.clock_zone(uuid);
alter table public.user_preferences alter column time_zone set default 'UTC';
alter table public.user_preferences drop column if exists zone_chosen;
drop table public.zone_seen;
