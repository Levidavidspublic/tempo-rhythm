-- Deleting an account. Undo: insforge/undo/access_delete.sql. Additive only.
-- The row in auth.users goes the InsForge way (apps/web/lib/access/delete.ts), and 20261227130000 takes the rest along.
-- Here is only who may be deleted, whether someone is still here, and what running work does when they are not.

-- True when nobody else could approve people any more.
create function public.access_last_admin(u uuid) returns boolean
language sql volatile set search_path = pg_catalog, pg_temp as $$
  select exists(select from public.account_gate where user_id=u and role='admin')
    and not exists(select from public.account_gate where user_id<>u and role='admin' and approval_status='approved'
      and coalesce(is_active,true) and deleted_at is null)
$$;

-- The question before is not enough: two admins can go at one moment. This one is asked inside the delete itself, one
-- admin at a time, and a no puts everything back.
create function public.access_keep_admin() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('tempo.last_admin',0));
  if public.access_last_admin(old.user_id) then
    raise insufficient_privilege using message = 'The last admin cannot be deleted';
  end if;
  return old;
end $$;
create trigger access_keep_admin before delete on public.account_gate
  for each row when (old.role = 'admin') execute function public.access_keep_admin();

-- The import from the old app keeps its own copy of a person's words (20261127230000), and no foreign key leads there.
-- What this account claimed goes with it, and what waits for its address when the address is proven. Definer, because the
-- right to these tables is project_admin's alone, whoever deletes the account.
create function public.access_forget_import() returns trigger
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  mine text := case when old.email_verified then lower(old.email) end;
  s record;
begin
  if tg_relid <> 'auth.users'::regclass or tg_op <> 'DELETE' then raise insufficient_privilege; end if;
  -- The import's own lock, so nothing is claimed or finished in the meantime.
  perform pg_advisory_xact_lock(2026112701);
  for s in select load_id,email_lower from tempo_import.staged_users 
      where claimed_user_id=old.id or (claimed_user_id is null and email_lower=mine) loop
    delete from tempo_import.staged_rows where load_id=s.load_id and owner_email_lower=s.email_lower;
    delete from tempo_import.claim_conflicts where load_id=s.load_id and email_lower=s.email_lower;
    delete from tempo_import.staged_users where load_id=s.load_id and email_lower=s.email_lower;
  end loop;
  delete from tempo_import.pending_verifications where user_id=old.id or email_lower=mine;
  delete from tempo_import.claim_conflicts where email_lower=mine;
  return old;
end $$;
create trigger access_forget_import before delete on auth.users
  for each row execute function public.access_forget_import();

-- The practice people of scripts/demo-people.ts. Several testers use each of them.
create function public.access_is_shared(u uuid) returns boolean
language sql stable set search_path = pg_catalog, pg_temp as $$
  select exists(select from auth.users where id=u and lower(email) in
    ('demo-new@example.invalid','demo-busy@example.invalid','demo-admin@example.invalid'))
$$;

-- Everything the function answered before, and three more questions. None of them deletes anything.
-- person_here:   the server's own. a = {id}. Is this account still in auth.users? busy: another transaction holds the row.
-- delete_me:     may u delete their own account? forbidden for a shared one and the agent account, conflict for the last admin.
-- delete_person: may this admin delete a = {id}? The same id again, after it is gone, is a yes with gone=true.
alter function public.flow_access(uuid,text,jsonb) rename to access_delete_base;
create function public.flow_access(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  me jsonb;
  target uuid := u;
begin
  if op = 'person_here' and u = '00000000-0000-0000-0000-000000000000' then
    if a->>'id' is null then raise invalid_parameter_value; end if;
    if not exists(select from auth.users where id=(a->>'id')::uuid) then return '{"here":false}'; end if;
    begin
      perform from auth.users where id=(a->>'id')::uuid for key share nowait;
    exception when lock_not_available then return '{"here":true,"busy":true}'; end;
    -- It can have gone between the two looks.
    return jsonb_build_object('here',exists(select from auth.users where id=(a->>'id')::uuid));
  end if;
  if op is null or op not in ('delete_me','delete_person') or u = '00000000-0000-0000-0000-000000000000' then
    return public.access_delete_base(u,op,a);
  end if;
  me := public.access_delete_base(u,'me','{}');
  if me ? 'error' then return me; end if;
  if me->>'state' is distinct from 'in' then return jsonb_build_object('error','approval'); end if;
  if op = 'delete_me' then
    if public.access_is_agent(u) or public.access_is_shared(u) then return jsonb_build_object('error','forbidden'); end if;
  else
    if (me->>'admin')::boolean is not true then return jsonb_build_object('error','forbidden'); end if;
    begin
      target := (a->>'id')::uuid;
    exception when invalid_text_representation then target := null; end;
    if target is null then return jsonb_build_object('error','validation'); end if;
    if target = u or (public.access_is_shared(u) and public.access_is_shared(target)) then
      return jsonb_build_object('error','forbidden'); end if;
    if not exists(select from auth.users where id=target) then return jsonb_build_object('id',target,'gone',true); end if;
  end if;
  if public.access_last_admin(target) then return jsonb_build_object('error','conflict'); end if;
  return jsonb_build_object('id',target,'gone',false);
end $$;

-- The ticks read their list of people first. Someone who goes before their turn is not a fault, so the tick stays well.
alter function public.reach_person(uuid,bigint) rename to reach_person_base;
create function public.reach_person(u uuid, now_ms bigint) returns jsonb
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  return public.reach_person_base(u,now_ms);
exception when others then
  if exists(select from auth.users where id=u) then raise; end if;
  return '[]';
end $$;
alter function public.updates_person(uuid,bigint) rename to updates_person_base;
create function public.updates_person(u uuid, now_ms bigint) returns integer
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  return public.updates_person_base(u,now_ms);
exception when others then
  if exists(select from auth.users where id=u) then raise; end if;
  return 0;
end $$;

revoke execute on function
  public.access_last_admin(uuid),
  public.access_keep_admin(),
  public.access_forget_import(),
  public.access_is_shared(uuid),
  public.flow_access(uuid,text,jsonb),
  public.reach_person(uuid,bigint),
  public.updates_person(uuid,bigint)
  from public, anon, authenticated;
