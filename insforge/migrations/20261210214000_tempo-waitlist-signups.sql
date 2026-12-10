-- Public waitlist joins. Anyone may add a pending email. Approval stays with project_admin.

create table if not exists public.waitlist_signups (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  email text not null,
  source text,
  imported_from text,
  approved boolean not null default false,
  approved_at timestamp with time zone,
  approved_by text,
  created_at timestamp with time zone not null default pg_catalog.now(),
  constraint waitlist_signups_email_key unique (email)
);

create unique index if not exists waitlist_signups_email_key
  on public.waitlist_signups (email);

alter table public.waitlist_signups enable row level security;

revoke all on table public.waitlist_signups from public, anon, authenticated;

grant insert (email, source, approved) on table public.waitlist_signups to anon;

do $$
begin
  if exists (select from pg_catalog.pg_roles where rolname = 'project_admin') then
    grant select, insert, update on table public.waitlist_signups to project_admin;
  end if;
  if not exists (
    select 1
    from pg_policy pol
    join pg_class cls on cls.oid = pol.polrelid
    join pg_namespace ns on ns.oid = cls.relnamespace
    where ns.nspname = 'public'
      and cls.relname = 'waitlist_signups'
      and pol.polname = 'waitlist_signups_join'
  ) then
    create policy waitlist_signups_join on public.waitlist_signups
      for insert to anon
      with check (
        approved = false
        and approved_at is null
        and approved_by is null
        and imported_from is null
        and source = 'coming-soon'
        and email = pg_catalog.lower(email)
        and pg_catalog.char_length(email) between 5 and 254
        and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
      );
  end if;
end;
$$;
