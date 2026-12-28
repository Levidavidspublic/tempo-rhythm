-- Undo for 20261221090000_tempo-needs-you.sql. Removes the read-only list function.
-- No table or row is touched; the migration can run again afterwards.
drop function if exists public.connect_needs_you(uuid,jsonb);
