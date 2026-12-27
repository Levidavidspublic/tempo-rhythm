-- Keep receipt order, identity sequence and owner cascades. Free the
-- explicit index name for the original migration.
drop function public.flow_habits(uuid,text,jsonb);
alter index public.habit_entries_day rename to habit_entries_day_undo;
alter table public.habit_entries rename to habit_entries_undo;
alter table public.habits rename column amount to amount_undo;
alter table public.habits rename column unit to unit_undo;
alter table public.habits rename column day_part to day_part_undo;
alter table public.habits rename column days_a_week to days_a_week_undo;
alter table public.habits rename column after_label to after_label_undo;
