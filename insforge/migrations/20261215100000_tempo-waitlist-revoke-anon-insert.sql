-- Apply only with the authenticated server writer. Remove both historical
-- grants and the pending-row policy, leaving approval and private ACLs intact.
revoke insert (email, source, approved) on table public.waitlist_signups
  from public, anon, authenticated;
revoke insert on table public.waitlist_signups from public, anon, authenticated;
drop policy if exists waitlist_signups_join on public.waitlist_signups;

-- Fail the migration if inherited or other column privileges still allow a write.
do $$
declare
  client_role text;
begin
  foreach client_role in array array['anon', 'authenticated'] loop
    if pg_catalog.has_table_privilege(client_role, 'public.waitlist_signups', 'INSERT')
       or pg_catalog.has_any_column_privilege(client_role, 'public.waitlist_signups', 'INSERT') then
      raise exception 'Unexpected direct waitlist insertion privilege for %', client_role;
    end if;
  end loop;
end;
$$;
