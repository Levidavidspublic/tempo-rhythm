drop function public.room(uuid,text,jsonb);
alter function public.room_before_once(uuid,text,jsonb) rename to room;
alter table public.room_agents drop column turns;
alter table public.room_messages drop column request_id;
