-- Additive admission primitive. The existing preview writer and its grants are kept until a
-- separately reviewed, server-only caller is available. This schema is not an HTTP RPC surface.
create schema tempo_waitlist_private;
revoke all on schema tempo_waitlist_private from public, anon, authenticated;

create table tempo_waitlist_private.admission_buckets (
  kind text not null check (kind in ('email', 'browser')),
  digest bytea not null check (pg_catalog.octet_length(digest) = 32),
  hits timestamptz[] not null,
  expires_at timestamptz not null,
  primary key (kind, digest),
  check (pg_catalog.cardinality(hits) between 1 and case when kind = 'email' then 3 else 5 end)
);

create table tempo_waitlist_private.admission_gate (
  singleton boolean primary key check (singleton),
  turn boolean not null
);
insert into tempo_waitlist_private.admission_gate (singleton, turn) values (true, false);

revoke all on table tempo_waitlist_private.admission_buckets from public, anon, authenticated;
revoke all on table tempo_waitlist_private.admission_gate from public, anon, authenticated;

create index waitlist_admission_expiry on tempo_waitlist_private.admission_buckets (expires_at);

-- Callers must have already validated the signed browser cookie; only its UUID reaches SQL.
-- Do not grant this function or private schema to a public API role.
create function tempo_waitlist_private.admit(p_email text, p_browser_id uuid)
returns text
language plpgsql
security invoker
set search_path = pg_catalog
as $$
declare
  target_email bytea;
  target_browser bytea;
  current_timepoint timestamptz;
  earliest_hit timestamptz;
  email_window timestamptz[];
  browser_window timestamptz[];
  new_buckets integer;
begin
  if p_email is null or p_browser_id is null or p_email <> pg_catalog.lower(p_email)
     or pg_catalog.char_length(p_email) not between 5 and 254
     or p_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    return 'invalid';
  end if;

  target_email := pg_catalog.sha256(pg_catalog.convert_to(p_email, 'UTF8'));
  target_browser := pg_catalog.sha256(pg_catalog.convert_to(p_browser_id::text, 'UTF8'));

  -- Serialize this low-volume queue so the two limits, storage cap, and pending insert share
  -- one transaction. Updating the same row forces a stale-snapshot caller to retry instead
  -- of inserting against an out-of-date capacity count. Sample the clock after acquiring it.
  update tempo_waitlist_private.admission_gate set turn = not turn where singleton;
  if not found then
    raise exception 'Waitlist admission gate is missing';
  end if;
  current_timepoint := pg_catalog.clock_timestamp();
  earliest_hit := current_timepoint - interval '10 minutes';

  delete from tempo_waitlist_private.admission_buckets where expires_at <= current_timepoint;

  select coalesce(pg_catalog.array_agg(hit order by hit), '{}'::timestamptz[])
    into email_window
    from tempo_waitlist_private.admission_buckets as bucket
    cross join lateral pg_catalog.unnest(bucket.hits) as found(hit)
    where bucket.kind = 'email' and bucket.digest = target_email and hit > earliest_hit;

  select coalesce(pg_catalog.array_agg(hit order by hit), '{}'::timestamptz[])
    into browser_window
    from tempo_waitlist_private.admission_buckets as bucket
    cross join lateral pg_catalog.unnest(bucket.hits) as found(hit)
    where bucket.kind = 'browser' and bucket.digest = target_browser and hit > earliest_hit;

  if pg_catalog.cardinality(email_window) >= 3 or pg_catalog.cardinality(browser_window) >= 5 then
    return 'limited';
  end if;

  new_buckets := (pg_catalog.cardinality(email_window) = 0)::integer
    + (pg_catalog.cardinality(browser_window) = 0)::integer;
  if new_buckets > 0 and
     (select pg_catalog.count(*) from tempo_waitlist_private.admission_buckets) + new_buckets > 10000 then
    return 'limited';
  end if;

  insert into tempo_waitlist_private.admission_buckets (kind, digest, hits, expires_at)
  values
    ('email', target_email, pg_catalog.array_append(email_window, current_timepoint), current_timepoint + interval '10 minutes'),
    ('browser', target_browser, pg_catalog.array_append(browser_window, current_timepoint), current_timepoint + interval '10 minutes')
  on conflict (kind, digest) do update set hits = excluded.hits, expires_at = excluded.expires_at;

  -- A retry cannot distinguish an existing pending or approved signup from a new pending row.
  insert into public.waitlist_signups (email, source, approved)
  values (p_email, 'coming-soon', false)
  on conflict (email) do nothing;
  return 'accepted';
end;
$$;

revoke all on function tempo_waitlist_private.admit(text, uuid) from public, anon, authenticated;
