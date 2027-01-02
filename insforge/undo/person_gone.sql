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

-- Restore the four original NO ACTION references.
alter table public.sources
  drop constraint sources_conversation_id_fkey,
  add constraint sources_conversation_id_fkey foreign key (conversation_id)
    references public.conversations(id);
alter table public.source_links
  drop constraint source_links_conversation_id_fkey,
  add constraint source_links_conversation_id_fkey foreign key (conversation_id)
    references public.conversations(id);
alter table public.source_links
  drop constraint source_links_source_id_fkey,
  add constraint source_links_source_id_fkey foreign key (source_id)
    references public.sources(id);
alter table public.source_chunks
  drop constraint source_chunks_source_id_fkey,
  add constraint source_chunks_source_id_fkey foreign key (source_id)
    references public.sources(id);

do $$
declare
  child text;
begin
  foreach child in array array[
    'sources','source_chunks','source_links','rooms','room_agents',
    'room_messages','room_rules','room_briefs','room_approvals'
  ] loop
    execute format('alter table public.%I drop constraint if exists tempo_person_owner_fk',child);
  end loop;
end $$;

-- While uploads are kept, deleting an account must still erase even an
-- upload without a chat. The three NO ACTION child references above are
-- checked at statement end, after all three owner cascades have run.
do $$
declare child text;
begin
  foreach child in array array['sources','source_chunks','source_links'] loop
    execute format('alter table public.%I drop constraint if exists source_rollback_owner_fk,
      add constraint source_rollback_owner_fk foreign key (user_id)
      references auth.users(id) on delete cascade not valid',child);
  end loop;
end $$;
