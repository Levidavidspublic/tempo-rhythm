drop function public.crew_search(uuid,uuid,text,text);
drop function public.crew_limit(uuid,uuid,uuid,uuid);
drop function public.crew(uuid,text,text,jsonb);
alter function public.crew_base(uuid,text,text,jsonb) rename to crew;
-- Never turn a pin into unrestricted delegation on downgrade.
update public.crew_agents set delegate=false where recipient is not null;
alter table public.crew_agents drop column recipient;
