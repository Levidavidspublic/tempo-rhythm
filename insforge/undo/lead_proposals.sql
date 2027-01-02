-- Undo for 20261223100000_lead-proposals.sql. Keeps the data: the table is renamed, never dropped.
-- Rows that were already accepted stay in their own tables.
drop function public.flow_proposal(uuid,text,jsonb);
drop function public.flow_proposal_kind(text,uuid,text,uuid,jsonb);
drop function public.flow_proposal_memory(uuid,text,uuid,jsonb);
drop function public.flow_proposal_page(uuid,text,uuid,jsonb);
drop function public.flow_proposal_block(uuid,text,uuid,jsonb);
drop function public.flow_proposal_event(uuid,text,uuid,jsonb);
drop function public.flow_proposal_task(uuid,text,uuid,jsonb);
drop function public.flow_proposal_day(jsonb,text);
drop function public.flow_proposal_int(jsonb,text);
drop function public.flow_proposal_text(jsonb,text,integer,boolean);
drop function public.flow_proposal_json(public.flow_proposals);
do $$
declare tag text := to_char(clock_timestamp(),'YYYYMMDDHH24MISSUS');
begin
  execute format('alter table public.flow_proposals rename to %I','_to_delete_flow_proposals_'||tag);
  execute format('alter index public.flow_proposals_owner rename to %I','_to_delete_flow_proposals_owner_'||tag);
end $$;
