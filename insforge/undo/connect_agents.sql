drop function public.connect_job(uuid,text,jsonb);
alter table public.connect_jobs rename to _to_delete_connect_jobs;
alter index public.connect_jobs_by_task rename to _to_delete_connect_jobs_by_task;
