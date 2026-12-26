-- Undo for 20261225170500_self-import.sql. The numbers in the names of the three undo files are the order of the
-- migrations. Undo runs from the last to the first: self_3-check.sql, self_2-chain.sql, then this one.
-- Keeps the data: the tables are renamed, never dropped. Memories and skills that were imported stay as they are.
drop function public.flow_self(uuid,text,jsonb);
drop function public.flow_coach(uuid,text,jsonb);
alter function public.coach_ops(uuid,text,jsonb) rename to flow_coach;
drop trigger self_stays_gone on public.memories;
drop function public.self_stays_gone();
drop index public.self_memory_text;
drop function public.self_stands(text,uuid);
drop function public.self_words_json(uuid);
drop function public.self_words_size(uuid);
do $$
declare
  tag text := to_char(clock_timestamp(),'YYYYMMDDHH24MISSUS');
  name text;
  part text;
begin
  -- The names of constraints and indexes stay with a renamed table, so they get the mark too. Then the migration can run again.
  foreach name in array array['self_items','self_words','self_plans','self_imports'] loop
    for part in select c.relname from pg_index i join pg_class c on c.oid=i.indexrelid where i.indrelid=('public.'||name)::regclass loop
      execute format('alter index public.%I rename to %I',part,left('_to_delete_'||part,40)||'_'||tag);
    end loop;
    execute format('alter table public.%I rename to %I',name,'_to_delete_'||name||'_'||tag);
  end loop;
end $$;
