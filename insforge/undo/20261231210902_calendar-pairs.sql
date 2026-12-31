do $$
declare
  body text := pg_get_functiondef('public.flow_today(uuid,text,jsonb)'::regprocedure);
  edit record;
begin
  for edit in select * from (values
    ($old$exception
  when sqlstate 'PT409' then return sqlerrm::jsonb||jsonb_build_object('clock',zone);
  when no_data_found or foreign_key_violation$old$,
     $new$exception
  when no_data_found or foreign_key_violation$new$),
    ($old$values(coalesce((a->>'blockId')::uuid,gen_random_uuid()),u,plan.id,d,task.title$old$,
     $new$values(u,plan.id,d,task.title$new$),
    ($old$insert into public.time_blocks(id,user_id,day_plan_id$old$,
     $new$insert into public.time_blocks(user_id,day_plan_id$new$),
    ($old$  if op='check_time' then
    return public.calendar_check(u,a->>'key',(a->>'start')::bigint,(a->>'end')::bigint,a->'keep',
      (a->>'firstDay')::date,(a->>'lastDay')::date);
  end if;
  if op='move' then
    key_id$old$,
     $new$  if op='move' then
    key_id$new$)
  ) edits(original,replacement) loop
    if length(body)-length(replace(body,edit.original,'')) <> length(edit.original) then
      raise exception 'Unexpected definition of flow_today';
    end if;
    body := replace(body,edit.original,edit.replacement);
  end loop;
  execute body;
end $$;
do $$
declare
  body text := pg_get_functiondef('public.flow_proposal(uuid,text,jsonb)'::regprocedure);
  edit record;
begin
  for edit in select * from (values
    ($old$exception
  when sqlstate 'PT409' then return sqlerrm::jsonb||jsonb_build_object('payload',p.payload);
  when no_data_found or foreign_key_violation$old$,
     $new$exception
  when no_data_found or foreign_key_violation$new$)
  ) edits(original,replacement) loop
    if length(body)-length(replace(body,edit.original,'')) <> length(edit.original) then
      raise exception 'Unexpected definition of flow_proposal';
    end if;
    body := replace(body,edit.original,edit.replacement);
  end loop;
  execute body;
end $$;

drop trigger calendar_guard on public.time_blocks;
drop trigger calendar_guard on public.calendar_events;
drop function public.calendar_guard(),public.calendar_check(uuid,text,bigint,bigint,jsonb,date,date);
drop table public.calendar_pairs;
