drop function public.dashboard_message(text,text,jsonb);
drop function public.dashboard_access(uuid,text,jsonb);
drop function public.flow_dashboards(uuid,text,jsonb);
-- Keep both revisions, owner cascade, RLS and grants. Free the original index names for reapply.
alter table public.saved_dashboards rename to saved_dashboards_undo;
alter table public.saved_dashboards_undo rename constraint saved_dashboards_pkey to saved_dashboards_undo_pkey;
alter index public.saved_dashboards_owner rename to saved_dashboards_undo_owner;
