-- Keep the restricted tables, indexes and cascading owner references in
-- place. CREATE TABLE IF NOT EXISTS will reuse them on reapply.
drop function if exists public.source_search(uuid,text,int);
drop function if exists public.source_store(uuid,text,jsonb);
