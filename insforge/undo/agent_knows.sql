-- Keep every saved word. Pending letters stay in the owner's inbox.
drop function public.agent_knows(uuid,text,text,jsonb);
alter table public.agent_links drop column reads_memory;
update public.memories set visibility='private' where visibility='linked';
alter table public.memories drop constraint memories_visibility_check,
  add constraint memories_visibility_check check (visibility='private'), drop column suggested_by;
