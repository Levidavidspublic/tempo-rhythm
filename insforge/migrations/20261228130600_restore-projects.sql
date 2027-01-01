-- Keep the app and scheduler stopped from undo through reapply so no writes intervene.
-- Restore project state saved by projects_hold.sql. Keep newer choices.
do $$
declare tag text := to_char(clock_timestamp(),'YYYYMMDDHH24MISSUS');
begin
  if exists(select from pg_attribute where attrelid='public.notes'::regclass
      and attname='resting_at_undo' and not attisdropped) then
    update public.notes set resting_at=resting_at_undo where resting_at is null and resting_at_undo is not null;
    execute format('alter table public.notes rename column resting_at_undo to %I','_to_delete_resting_at_'||tag);
  end if;
  if exists(select from pg_attribute where attrelid='public.tasks'::regclass
      and attname='waiting_for_undo' and not attisdropped) then
    update public.tasks set waiting_for=waiting_for_undo where waiting_for is null and waiting_for_undo is not null;
    execute format('alter table public.tasks rename column waiting_for_undo to %I','_to_delete_waiting_for_'||tag);
  end if;
end $$;
