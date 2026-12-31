drop function public.flow_repeat(uuid,text,jsonb);
-- Keep schedules and order for reassembly. Task words remain in public.tasks.
alter table public.repeat_slots rename to repeat_slots_undo;
