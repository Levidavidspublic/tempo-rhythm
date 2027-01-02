-- Leave the restricted rows attached to their sources and owners.
drop function if exists public.source_link_store(uuid,text,jsonb);
