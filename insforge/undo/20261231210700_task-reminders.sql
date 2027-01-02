drop function public.flow_reach(uuid,text,jsonb);
alter function public.reach_before_reminders(uuid,text,jsonb) rename to flow_reach;
drop function public.reach_item_json(public.coach_outreach);
alter function public.reach_item_before_reminders(public.coach_outreach) rename to reach_item_json;
delete from public.coach_outreach where once_key like 'task:%';
drop table public.reach_heartbeat;
