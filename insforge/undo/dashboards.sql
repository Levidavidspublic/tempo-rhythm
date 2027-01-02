drop function public.dashboard_message(text,text,jsonb);
drop function public.dashboard_access(uuid,text,jsonb);
drop function public.flow_dashboards(uuid,text,jsonb);
-- Nothing is deleted: every saved dashboard stays in saved_dashboards_undo with its version before, owner cascade,
-- RLS and grants. Going forward again, dashboards.sql makes the empty table and saved-records.sql (which is undone
-- before this file and applied after it) puts every row back. insforge/tests/dashboards.sql runs that round trip.
-- Free the original index names for reapply.
alter table public.saved_dashboards rename to saved_dashboards_undo;
alter table public.saved_dashboards_undo rename constraint saved_dashboards_pkey to saved_dashboards_undo_pkey;
alter index public.saved_dashboards_owner rename to saved_dashboards_undo_owner;
