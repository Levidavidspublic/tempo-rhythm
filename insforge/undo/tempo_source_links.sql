-- Undo for 20261221050000_tempo-source-links.sql. Removes the function and renames the table
-- to _to_delete_source_links, so every stored link stays (never dropped).
-- Sources and chunks made from links stay in public.sources (undo P07 separately if needed).
drop function if exists public.source_link_store(uuid,text,jsonb);
alter table if exists public.source_links rename to _to_delete_source_links;
