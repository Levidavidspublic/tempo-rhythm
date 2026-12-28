-- Undo for 20261221040000_tempo-sources.sql. Removes the two functions and renames the tables
-- to _to_delete_*, so every stored source and chunk stays (never dropped).
drop function if exists public.source_search(uuid,text,int);
drop function if exists public.source_store(uuid,text,jsonb);
alter table if exists public.source_chunks rename to _to_delete_source_chunks;
alter table if exists public.sources rename to _to_delete_sources;
