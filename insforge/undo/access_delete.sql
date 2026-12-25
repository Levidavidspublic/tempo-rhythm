-- Undo for 20261227150000_access-delete.sql. It changes no rows.
drop function public.updates_person(uuid,bigint);
alter function public.updates_person_base(uuid,bigint) rename to updates_person;
drop function public.reach_person(uuid,bigint);
alter function public.reach_person_base(uuid,bigint) rename to reach_person;
drop function public.flow_access(uuid,text,jsonb);
alter function public.access_delete_base(uuid,text,jsonb) rename to flow_access;
-- project_admin may make a trigger on auth.users and does not own it. The function takes its trigger along.
drop function public.access_forget_import() cascade;
drop trigger access_keep_admin on public.account_gate;
drop function public.access_keep_admin();
drop function public.access_is_shared(uuid);
drop function public.access_last_admin(uuid);
