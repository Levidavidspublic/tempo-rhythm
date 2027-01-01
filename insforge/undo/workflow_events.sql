-- Keep saved choices, last starts and all user content. Disarm before reapply.
drop function public.workflow_when(uuid,text,jsonb);
drop trigger workflow_observe on public.notes;
drop trigger workflow_observe on public.tasks;
drop trigger workflow_observe on public.goals;
drop trigger workflow_clear_events on public.workflows;
drop function public.workflow_observe(),public.workflow_clear_events();
update public.workflows set event_revision=null,schedule_revision=schedule_revision+1
  where event_revision=schedule_revision;
drop table public.workflow_events;
