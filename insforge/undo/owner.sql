drop function public.part_owner(uuid,text,jsonb);
-- Remove the dependent auth.users trigger with its function.
drop function public.part_owner_verified() cascade;
