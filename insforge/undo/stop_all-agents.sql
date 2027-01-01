drop function public.flow_jobs(uuid,text,jsonb);
alter function public.jobs_before_stop_agents(uuid,text,jsonb) rename to flow_jobs;
