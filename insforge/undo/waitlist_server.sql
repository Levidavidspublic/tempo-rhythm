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
grant insert (email, source, approved) on public.waitlist_signups to anon;
grant insert on public.waitlist_signups to anon;
