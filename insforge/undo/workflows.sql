drop function public.crew(uuid,text,text,jsonb);
alter function public.crew_before_workflows(uuid,text,text,jsonb) rename to crew;
-- End what a workflow still has at an agent, so that no job is left without its run.
update public.crew_tasks set state='canceled' where brief ? 'workflow' and state in ('review','working','waiting','return');
update public.crew_agents set digest=null where digest like 'workflow:%';
drop function public.part_workflows(uuid,text,jsonb);
drop function public.workflow_run_json(uuid,uuid,boolean);
drop function public.workflow_advance(uuid,uuid);
drop table public.workflow_steps;
drop table public.workflow_runs;
drop table public.workflows;
