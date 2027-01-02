-- Retire replies with their question IDs intact. The RPC still takes the command as jsonb.
drop function public.agent_link(uuid,text,text,jsonb);
update public.agent_links set stopped=true;
alter table public.agent_letters rename to retired_agent_letters;
alter table public.agent_links rename to retired_agent_links;
alter index public.agent_thread rename to retired_agent_thread;
