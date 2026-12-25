drop trigger pages_task_changed on public.tasks;
drop function public.pages_task_changed();
drop function public.flow_pages(uuid,text,jsonb,text);
drop index public.pages_detached;
drop table public.page_tasks;
