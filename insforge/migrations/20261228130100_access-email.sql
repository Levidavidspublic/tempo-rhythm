-- Undo: insforge/undo/access_email.sql. Lock the address even before a gate
-- exists. Every path takes it BEFORE locking any gate or decision row.
-- Separate statements after the wait see the winner at READ COMMITTED.
do $$
declare
  guard text := pg_get_functiondef('public.access_gate_guard()'::regprocedure);
  base text := pg_get_functiondef('public.access_delete_base(uuid,text,jsonb)'::regprocedure);
  marker text := '  -- The server''s own work. No account has this id.';
begin
  if position(marker in base)=0 or position('if tg_op = ''INSERT'' then' in guard)=0 then
    raise exception 'unexpected access functions';
  end if;
  execute replace(guard,'if tg_op = ''INSERT'' then', $guard$if tg_op = 'INSERT' then
    perform pg_advisory_xact_lock(hashtextextended('access.email:'||lower(new.email),0));$guard$);
  -- access_delete_base is the original flow_access, behind the deletion wrapper.
  base := replace(base,marker,$body$  -- Begin address lock
  if op in ('approve','decline','preapprove_email','admit') then
    if op = 'admit' or (op <> 'preapprove_email' and a->>'id' is not null) then
      select lower(email) into mail from auth.users where id=(a->>'id')::uuid;
    else
      mail := lower(btrim(a->>'email'));
    end if;
    -- An uncommitted signup can be invisible to the address lookup. Never
    -- let a later statement admit that newly visible account without a lock.
    if mail is null and op='admit' and u='00000000-0000-0000-0000-000000000000' then
      return jsonb_build_object('admitted',false);
    end if;
    perform pg_advisory_xact_lock(hashtextextended('access.email:'||mail,0));
  end if;
  -- End address lock
$body$||marker);
  marker := '  if op in (''approve'',''decline'',''preapprove_email'') then';
  if position(marker in base)=0 then raise exception 'missing decision path'; end if;
  execute replace(base,marker,marker||$body$
    -- Begin admin check
    if mail is null and op <> 'preapprove_email' and a->>'id' is not null then
      return jsonb_build_object('error','missing');
    end if;
    -- Never upgrade another admin's gate while holding ours for share.
    if exists (select from public.account_gate t join auth.users x on x.id=t.user_id
      where lower(x.email)=mail and t.role='admin' and t.deleted_at is null) then
      return jsonb_build_object('error','forbidden');
    end if;
    -- End admin check$body$);
end $$;
