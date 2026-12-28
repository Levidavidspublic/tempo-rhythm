-- Data recovery after habits_amounts.sql. Preserve receipt IDs and ordering,
-- including the links used by Undo. No action on a first install.
do $$
declare
  tag text := to_char(clock_timestamp(),'YYYYMMDDHH24MISSUS');
  col text;
begin
  if to_regclass('public.habit_entries_undo') is null then return; end if;
  lock table public.habits, public.habit_entries in access exclusive mode;
  if exists(select from public.habit_entries) then
    raise exception 'Reconcile new receipts before restoring habit history';
  end if;
  -- Put the original table (including its identity sequence) back in service.
  execute format('alter table public.habit_entries rename to %I','_to_delete_habit_entries_'||tag);
  execute format('alter index public.habit_entries_day rename to %I','_to_delete_empty_day_'||tag);
  alter table public.habit_entries_undo rename to habit_entries;
  alter index public.habit_entries_day_undo rename to habit_entries_day;
  foreach col in array array['amount','unit','day_part','days_a_week','after_label'] loop
    execute format('update public.habits set %1$I=coalesce(%1$I,%2$I) where %2$I is not null',col,col||'_undo');
    execute format('alter table public.habits rename column %I to %I',col||'_undo','_to_delete_'||col||'_'||tag);
  end loop;
end $$;
