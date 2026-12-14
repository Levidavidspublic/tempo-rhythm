begin;

do $$
declare
  client_role text;
begin
  foreach client_role in array array['anon', 'authenticated'] loop
    if pg_catalog.has_schema_privilege(client_role, 'tempo_waitlist_private', 'USAGE')
       or pg_catalog.has_function_privilege(client_role, 'tempo_waitlist_private.admit(text,uuid)', 'EXECUTE')
       or pg_catalog.has_table_privilege(client_role, 'tempo_waitlist_private.admission_gate', 'SELECT')
       or pg_catalog.has_table_privilege(client_role, 'tempo_waitlist_private.admission_gate', 'UPDATE')
       or pg_catalog.has_table_privilege(client_role, 'tempo_waitlist_private.admission_buckets', 'SELECT')
       or pg_catalog.has_table_privilege(client_role, 'tempo_waitlist_private.admission_buckets', 'INSERT')
       or pg_catalog.has_table_privilege(client_role, 'tempo_waitlist_private.admission_buckets', 'UPDATE')
       or pg_catalog.has_table_privilege(client_role, 'tempo_waitlist_private.admission_buckets', 'DELETE') then
      raise exception 'Client role % can access private admission', client_role;
    end if;
  end loop;
end;
$$;

set local role anon;
do $$
begin
  begin
    perform tempo_waitlist_private.admit('denied@example.invalid', '22370000-0000-4000-8000-000000000001');
    raise exception 'Anonymous caller reached private admission';
  exception when insufficient_privilege then null;
  end;
end;
$$;

-- The additive migration must not break the existing preview path.
insert into public.waitlist_signups (email, source, approved)
values ('legacy-preview@example.invalid', 'coming-soon', false);

set local role authenticated;
do $$
begin
  begin
    perform tempo_waitlist_private.admit('denied@example.invalid', '22370000-0000-4000-8000-000000000001');
    raise exception 'Authenticated caller reached private admission';
  exception when insufficient_privilege then null;
  end;
end;
$$;

set local role project_admin;
do $$
declare
  browser_one constant uuid := '22370000-0000-4000-8000-000000000001';
  browser_two constant uuid := '22370000-0000-4000-8000-000000000002';
  browser_three constant uuid := '22370000-0000-4000-8000-000000000003';
  browser_four constant uuid := '22370000-0000-4000-8000-000000000004';
  browser_five constant uuid := '22370000-0000-4000-8000-000000000005';
  browser_six constant uuid := '22370000-0000-4000-8000-000000000006';
  email_digest constant bytea := pg_catalog.sha256(pg_catalog.convert_to('limited@example.invalid', 'UTF8'));
  browser_digest constant bytea := pg_catalog.sha256(pg_catalog.convert_to(browser_five::text, 'UTF8'));
  row_count bigint;
  slot integer;
begin
  if tempo_waitlist_private.admit('Not-Normalized@example.invalid', browser_one) <> 'invalid'
     or tempo_waitlist_private.admit('missing-at.example.invalid', browser_one) <> 'invalid'
     or tempo_waitlist_private.admit(null, browser_one) <> 'invalid'
     or tempo_waitlist_private.admit('no-browser@example.invalid', null) <> 'invalid' then
    raise exception 'Invalid input was accepted';
  end if;

  foreach slot in array array[1, 2, 3] loop
    if tempo_waitlist_private.admit('limited@example.invalid', (array[browser_one, browser_two, browser_three])[slot])
       <> 'accepted' then
      raise exception 'Eligible email attempt % was denied', slot;
    end if;
  end loop;
  if tempo_waitlist_private.admit('limited@example.invalid', browser_four) <> 'limited' then
    raise exception 'Email limit did not follow the same address across browsers';
  end if;
  if not exists (select from public.waitlist_signups where email = 'limited@example.invalid'
                 and source = 'coming-soon' and not approved and approved_at is null and approved_by is null)
     or (select count(*) from public.waitlist_signups where email = 'limited@example.invalid') <> 1 then
    raise exception 'Repeat joins did not preserve one pending row';
  end if;
  if exists (select from tempo_waitlist_private.admission_buckets where kind = 'browser'
             and digest = pg_catalog.sha256(pg_catalog.convert_to(browser_four::text, 'UTF8'))) then
    raise exception 'Email denial spent the other browser budget';
  end if;

  for slot in 1..5 loop
    if tempo_waitlist_private.admit('browser-limit-' || slot || '@example.invalid', browser_five)
       <> 'accepted' then
      raise exception 'Eligible browser attempt % was denied', slot;
    end if;
  end loop;
  if tempo_waitlist_private.admit('browser-denial@example.invalid', browser_five) <> 'limited' then
    raise exception 'Browser limit was bypassed by changing the address';
  end if;
  if exists (select from public.waitlist_signups where email = 'browser-denial@example.invalid') then
    raise exception 'Browser denial inserted a row';
  end if;

  update tempo_waitlist_private.admission_buckets
    set hits = array[pg_catalog.clock_timestamp() - interval '11 minutes', pg_catalog.clock_timestamp()],
        expires_at = pg_catalog.clock_timestamp() + interval '10 minutes'
    where kind = 'email' and digest = email_digest;
  if tempo_waitlist_private.admit('limited@example.invalid', browser_four) <> 'accepted' then
    raise exception 'Expired email hit prevented admission';
  end if;
  if (select pg_catalog.cardinality(hits) from tempo_waitlist_private.admission_buckets
      where kind = 'email' and digest = email_digest) is distinct from 2 then
    raise exception 'Rolling window did not retain exactly the current hits';
  end if;

  update tempo_waitlist_private.admission_buckets
    set hits = array[pg_catalog.clock_timestamp() - interval '11 minutes'],
        expires_at = pg_catalog.clock_timestamp() - interval '1 minute'
    where kind = 'browser' and digest = browser_digest;
  if tempo_waitlist_private.admit('browser-denial@example.invalid', browser_five) <> 'accepted' then
    raise exception 'Expired browser limit did not reset';
  end if;

  insert into public.waitlist_signups (email, source, approved)
  values ('already-approved@example.invalid', 'fixture', true);
  if tempo_waitlist_private.admit('already-approved@example.invalid', browser_four) <> 'accepted' then
    raise exception 'Admission disclosed an existing approval';
  end if;
  if not exists (select from public.waitlist_signups where email = 'already-approved@example.invalid'
                 and source = 'fixture' and approved) then
    raise exception 'Admission changed an existing approval';
  end if;

  select count(*) into row_count from tempo_waitlist_private.admission_buckets;
  insert into tempo_waitlist_private.admission_buckets (kind, digest, hits, expires_at)
  select 'email', pg_catalog.sha256(pg_catalog.convert_to('capacity-fixture-' || n, 'UTF8')),
    array[pg_catalog.clock_timestamp()], pg_catalog.clock_timestamp() + interval '10 minutes'
  from pg_catalog.generate_series(1, 10000 - row_count) as slots(n);
  if tempo_waitlist_private.admit('capacity-denial@example.invalid', browser_six) <> 'limited' then
    raise exception 'Full admission storage admitted a new key';
  end if;
  if (select count(*) from tempo_waitlist_private.admission_buckets) <> 10000
     or exists (select from public.waitlist_signups where email = 'capacity-denial@example.invalid') then
    raise exception 'Capacity denial changed the signup or bucket count';
  end if;
end;
$$;

rollback;
