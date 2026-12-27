-- Remove the RPC and retain receipts privately, leaving flow_items unchanged.
drop function public.flow_study(uuid,text,jsonb);
alter index public.study_reviews_latest rename to study_reviews_latest_undo;
alter table public.study_reviews rename to study_reviews_undo;
