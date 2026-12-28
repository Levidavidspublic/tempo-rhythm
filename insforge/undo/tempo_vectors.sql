-- The original migration reuses the optional embedding column when present.
drop function if exists public.source_vector_search(uuid,text,int);
drop function if exists public.source_context(uuid,text,jsonb);
