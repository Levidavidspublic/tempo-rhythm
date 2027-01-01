drop function public.flow_jobs(uuid,text,jsonb);
drop function public.room(uuid,text,jsonb);
alter function public.jobs_before_handover(uuid,text,jsonb) rename to flow_jobs;
alter function public.room_before_handover(uuid,text,jsonb) rename to room;
alter table public.room_agents drop column stops, drop column handed;
