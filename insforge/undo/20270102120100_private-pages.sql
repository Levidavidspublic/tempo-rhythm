-- Keep private entries and draft identifiers in their restricted schema for reapplication.
drop function public.flow_private(uuid,text,jsonb);
drop function public.flow_pages(uuid,text,jsonb,boolean);
alter function public.ordinary_page_history(uuid,text,jsonb,boolean) rename to flow_pages;
drop trigger ordinary_page_id on public.notes;
drop function private_pages.ordinary_id();
