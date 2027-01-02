drop function public.room(uuid,text,jsonb);
alter function public.room_before_brief(uuid,text,jsonb) rename to room;
