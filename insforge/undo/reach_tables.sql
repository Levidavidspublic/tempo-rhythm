-- Undo for 20261223150000_reach-tables.sql. Run reach_functions.sql first.
-- Keeps the data: the tables are renamed, never dropped.
do $$
declare
  tag text := to_char(clock_timestamp(),'YYYYMMDDHH24MISSUS');
  name text;
begin
  foreach name in array array['coach_outreach_once','coach_outreach_owner','push_subscriptions_live','push_subscriptions_owner'] loop
    execute format('alter index public.%I rename to %I',name,'_to_delete_'||name||'_'||tag);
  end loop;
  foreach name in array array['outreach_settings','coach_outreach','push_subscriptions'] loop
    execute format('alter table public.%I rename to %I',name,'_to_delete_'||name||'_'||tag);
  end loop;
end $$;
