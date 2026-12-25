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
