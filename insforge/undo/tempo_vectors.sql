-- Undo for 20261221060000_tempo-vectors.sql. Removes the two functions. The embedding column (only
-- there when pgvector was available) is renamed to _to_delete_embedding, so nothing is dropped.
-- The vector extension itself is left in place.
drop function if exists public.source_vector_search(uuid,text,int);
drop function if exists public.source_context(uuid,text,jsonb);
do $$
begin
 if exists(select 1 from information_schema.columns
   where table_schema='public' and table_name='source_chunks' and column_name='embedding') then
   alter table public.source_chunks rename column embedding to _to_delete_embedding;
 end if;
end $$;
