-- Recover active and detached mappings after pages_tasks.sql, without
-- firing task edits or changing the Markdown.
do $$
declare
  tag text := to_char(clock_timestamp(),'YYYYMMDDHH24MISSUS');
begin
  if to_regclass('public.page_tasks_undo') is null then return; end if;
  lock table public.page_tasks in access exclusive mode;
  insert into public.page_tasks(user_id,note_id,block_id,task_id,source,start_pos)
    select user_id,note_id,block_id,task_id,source,start_pos from public.page_tasks_undo;
  execute format('alter index public.pages_detached_undo rename to %I','_to_delete_detached_'||tag);
  execute format('alter table public.page_tasks_undo rename to %I','_to_delete_page_tasks_'||tag);
end $$;
