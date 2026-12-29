drop function public.flow_reach(uuid,text,jsonb);
alter function public.reach_before_reminders(uuid,text,jsonb) rename to flow_reach;
delete from public.coach_outreach where once_key like 'task:%';
drop table public.reach_heartbeat;
