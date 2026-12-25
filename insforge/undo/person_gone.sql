-- Restore DELETE revokes on just the tables guarded by this migration.
do $$
declare
  child regclass;
begin
  for child in select tgrelid::regclass from pg_trigger
    where tgfoid=to_regprocedure('public.tempo_require_person_gone()')
      and tgname='tempo_require_person_gone'
  loop
    execute format('revoke delete on %s from project_admin',child);
  end loop;
end $$;

-- project_admin has TRIGGER on auth.users but does not own it. Dropping
-- our functions removes their dependent triggers without altering any rows.
drop function if exists public.tempo_proposal_delete_acl() cascade;
drop function if exists public.tempo_require_person_gone() cascade;
