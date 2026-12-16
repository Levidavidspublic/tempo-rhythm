-- Change future signups only. Existing gates and subscriptions keep their grants.
create or replace function public.handle_new_tempo_user()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  now_ms bigint := (extract(epoch from pg_catalog.now()) * 1000)::bigint;
begin
  insert into public.account_gate (
    user_id, email, email_verified, role, user_type, beta_access, entitlement_tier,
    is_active, approval_status, approval_updated_at, created_at, updated_at
  )
  values (
    new.id, new.email, false, 'user', 'free', 'none', 'none',
    true, 'pending', now_ms, now_ms, now_ms
  )
  on conflict do nothing;

  insert into public.profiles (user_id, name, created_at, updated_at)
  values (new.id, new.profile->>'name', now_ms, now_ms)
  on conflict do nothing;

  return new;
end;
$$;
