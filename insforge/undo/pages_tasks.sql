drop trigger pages_task_changed on public.tasks;
drop function public.pages_task_changed();
drop function public.flow_pages(uuid,text,jsonb,text);
alter index public.pages_detached rename to pages_detached_undo;
alter table public.page_tasks rename to page_tasks_undo;
