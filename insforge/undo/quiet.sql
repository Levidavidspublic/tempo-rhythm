-- Export quiet_times before rolling back if schedules should be restored later.
drop trigger quiet_plan on public.flow_proposals;
drop trigger quiet_hold on public.coach_outreach;
drop function public.quiet_plan(), public.quiet_hold(), public.flow_quiet(uuid,text,jsonb);
drop function public.quiet_overlap(uuid,bigint,bigint,text);
drop table public.quiet_times;
