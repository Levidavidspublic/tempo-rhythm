drop function public.flow_jobs(uuid,text,jsonb);
drop function public.crew(uuid,text,text,jsonb);
drop function public.flow_proposal(uuid,text,jsonb);
alter function public.jobs_before_stop_all(uuid,text,jsonb) rename to flow_jobs;
alter function public.crew_before_stop_all(uuid,text,text,jsonb) rename to crew;
alter function public.proposal_before_stop_all(uuid,text,jsonb) rename to flow_proposal;
