-- Undo 20270103129100_agent-next.sql. Jobs, letters and results were only read, so nothing of them goes.
delete from public.coach_outreach where once_key like 'agentnext:%';
drop function public.agent_next(uuid,text,jsonb);
drop function public.agent_next_morning(uuid,bigint);
drop function public.agent_next_items(uuid);
drop function public.agent_next_flows(uuid);
drop function public.agent_next_refused(text);
drop table public.agent_next_marks, public.agent_next_days;
