-- Undo for 20261225180000_clock-zone.sql.
drop function public.flow_reach(uuid,text,jsonb);
alter function public.reach_clock_base(uuid,text,jsonb) rename to flow_reach;
drop function public.flow_jobs(uuid,text,jsonb);
alter function public.jobs_clock_base(uuid,text,jsonb) rename to flow_jobs;
drop function public.flow_clock(uuid,text,jsonb);
