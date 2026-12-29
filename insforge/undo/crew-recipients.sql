drop function public.crew_search(uuid,uuid,text,text);
drop function public.crew_limit(uuid,uuid,uuid,uuid);
drop function public.crew(uuid,text,text,jsonb);
alter function crew_internal.crew(uuid,text,text,jsonb) set schema public;
drop schema crew_internal;
-- Never turn a pin into unrestricted delegation on downgrade.
update public.crew_agents set delegate=false where recipient is not null;
alter table public.crew_agents drop column recipient;
