-- Recover active and detached mappings after pages_tasks.sql, without
-- firing task edits or changing the Markdown.
do $$
declare
  tag text := to_char(clock_timestamp(),'YYYYMMDDHH24MISSUS');
begin
  if to_regclass('public.page_tasks_undo') is null then return; end if;
  lock table public.page_tasks in access exclusive mode;
  insert into public.page_tasks(user_id,note_id,block_id,task_id,source,start_pos)
    select p.user_id,p.note_id,p.block_id,p.task_id,p.source,
      case when p.start_pos=0 or p.source='' then 0
        when substr(n.body,p.start_pos,length(p.source))=p.source then p.start_pos
        -- A second copy could be a code example. Leave ambiguous moves detached.
        when pos>0 and strpos(substr(n.body,pos+1),p.source)=0 then pos
        else 0 end
    from public.page_tasks_undo p
    join public.notes n on n.user_id=p.user_id and n.id=p.note_id
    cross join lateral (select strpos(n.body,p.source) as pos) moved;
  execute format('alter index public.pages_detached_undo rename to %I','_to_delete_detached_'||tag);
  execute format('alter table public.page_tasks_undo rename to %I','_to_delete_page_tasks_'||tag);
end $$;
