update public.crew_tasks set state='canceled' where run_id is not null and state='working';
drop trigger stop_run on public.crew_tasks;
drop function public.stop_run(),public.queue(public.crew_tasks,boolean);
drop function public.crew_tick(),public.flow_jobs(uuid,text,jsonb),public.crew(uuid,text,text,jsonb);
alter function public.crew_tick_base() rename to crew_tick;
alter function public.jobs_before_crew(uuid,text,jsonb) rename to flow_jobs;
alter function public.crew_before_morning(uuid,text,text,jsonb) rename to crew;
alter table public.crew_people drop column morning,drop column zone,drop column next_morning,drop column readers;
alter table public.crew_tasks drop column messages,drop column reading_for,drop column run_id;
