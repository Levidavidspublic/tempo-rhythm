drop function public.flow_habits(uuid,text,jsonb);
drop table public.habit_entries;
alter table public.habits drop column amount, drop column unit, drop column day_part,
  drop column days_a_week, drop column after_label;
