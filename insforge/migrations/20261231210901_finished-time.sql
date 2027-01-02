-- Derive the status at read time so undo also restores independent block choices.
do $$
declare
  body text := pg_get_functiondef('public.flow_today(uuid,text,jsonb)'::regprocedure);
  edit record;
begin
  for edit in select * from (values
    ($old$filter(where status<>'skipped'),0)
      into blocks,total from public.time_blocks
      where user_id=u and deleted_at is null and starts_at_ms<hi and ends_at_ms>lo;$old$,
     $new$filter(where status='planned'),0)
      into blocks,total from (
        select b.id,b.title,b.updated_at,b.starts_at_ms,b.ends_at_ms,b.task_id,b.local_date,
          b.start_minute,b.duration_minutes,b.buffer_minutes,b.first_step,
          case when t.status='done' then 'done' else b.status end as status
        from public.time_blocks b left join public.tasks t on t.user_id=b.user_id and t.id=b.task_id
        where b.user_id=u and b.deleted_at is null and b.starts_at_ms<hi and b.ends_at_ms>lo
      ) effective;$new$)
  ) edits(original,replacement) loop
    if length(body)-length(replace(body,edit.original,'')) <> length(edit.original) then
      raise exception 'Unexpected definition of flow_today';
    end if;
    body := replace(body,edit.original,edit.replacement);
  end loop;
  execute body;
end $$;
