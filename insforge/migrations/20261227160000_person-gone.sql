-- Undo: insforge/undo/person_gone.sql
-- FK actions run as the child owner. Owners can always grant themselves
-- DELETE, but ordinary server requests must still fail while the user exists.
-- Keep TRUNCATE revoked and leave differently owned tables alone.
create or replace function public.tempo_require_person_gone() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if current_user = 'project_admin' and exists (select from auth.users where id=old.user_id) then
    raise insufficient_privilege using message = 'Delete the account before deleting this row';
  end if;
  return old;
end $$;
revoke all on function public.tempo_require_person_gone() from public, anon, authenticated;

-- coach_proposals also has a contract on has_table_privilege itself.
-- Grant only inside the auth DELETE statement, until its direct FK actions
-- have run. Other sessions never see the grant. An error rolls it back.
-- Serialize catalog updates by concurrent account deletions.
create or replace function public.tempo_proposal_delete_acl() returns trigger
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  if tg_relid <> 'auth.users'::regclass or tg_op <> 'DELETE' or tg_level <> 'STATEMENT' then
    raise insufficient_privilege;
  end if;
  if tg_when='BEFORE' then
    perform pg_advisory_xact_lock(hashtextextended('tempo.proposal_delete_acl',0));
    grant delete on public.coach_proposals to project_admin;
  else
    revoke delete on public.coach_proposals from project_admin;
  end if;
  return null;
end $$;
revoke all on function public.tempo_proposal_delete_acl() from public, anon, authenticated;

do $$
declare
  child name;
begin
  for child in
    select relname from pg_class
    where relnamespace='public'::regnamespace and relowner='project_admin'::regrole
      and relname in (
        'voice_leases','mcp_tokens','connections','connection_secrets','connection_limits',
        'oauth_pending','connection_calls','day_plans','time_blocks','chat_requests',
        'coach_proposals','page_proposals','nags','coach_settings','coach_web_searches'
      )
  loop
    execute format('create or replace trigger tempo_require_person_gone before delete on public.%I
      for each row execute function public.tempo_require_person_gone()',child);
    if child='coach_proposals' then
      create or replace trigger tempo_proposal_delete_begin before delete on auth.users
        for each statement execute function public.tempo_proposal_delete_acl();
      create or replace trigger tempo_proposal_delete_end after delete on auth.users
        for each statement execute function public.tempo_proposal_delete_acl();
    else
      execute format('grant delete on public.%I to project_admin',child);
    end if;
  end loop;
end $$;

-- Normal requests archive chats and uploads. Only physical removal
-- follows these links, including chunks and links attached to a source.
alter table public.sources
  drop constraint sources_conversation_id_fkey,
  add constraint sources_conversation_id_fkey foreign key (conversation_id)
    references public.conversations(id) on delete cascade;
alter table public.source_links
  drop constraint source_links_conversation_id_fkey,
  add constraint source_links_conversation_id_fkey foreign key (conversation_id)
    references public.conversations(id) on delete cascade;
alter table public.source_links
  drop constraint source_links_source_id_fkey,
  add constraint source_links_source_id_fkey foreign key (source_id)
    references public.sources(id) on delete cascade;
alter table public.source_chunks
  drop constraint source_chunks_source_id_fkey,
  add constraint source_chunks_source_id_fkey foreign key (source_id)
    references public.sources(id) on delete cascade;

-- A source or link may have no chat. Source IDs alone do not enforce
-- user ownership. Room child references also lack delete actions.
-- NOT VALID preserves preexisting orphans while enforcing new writes.
do $$
declare
  child text;
begin
  foreach child in array array[
    'sources','source_chunks','source_links','rooms','room_agents',
    'room_messages','room_rules','room_briefs','room_approvals'
  ] loop
    if not exists (select from pg_constraint where conname='tempo_person_owner_fk'
                   and conrelid=format('public.%I',child)::regclass) then
      execute format('alter table public.%I add constraint tempo_person_owner_fk
        foreign key (user_id) references auth.users(id) on delete cascade not valid',child);
    end if;
  end loop;
end $$;
