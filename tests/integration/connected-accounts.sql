-- Run with psql -X -v ON_ERROR_STOP=1 against an empty disposable Postgres database.
begin;
create role anon;
create role authenticated;
create schema auth;
create table auth.users(id uuid primary key,email text,email_verified boolean default true);
create table public.account_gate(user_id uuid,approval_status text default 'approved',is_active boolean,deleted_at bigint);
create function seed_gate() returns trigger language plpgsql as $$
begin
  if new.email is not null then insert into account_gate(user_id) values(new.id); end if;
  return new;
end $$;
create trigger seed_gate after insert on auth.users for each row execute function seed_gate();
\ir ../../insforge/migrations/20261127160000_tempo-connections.sql
-- Gate fixture from connect-mcp. The rest of that migration needs unrelated task and note tables.
create function public.connect_allowed(u uuid) returns boolean language sql stable
set search_path = pg_catalog,pg_temp as $$
 select exists(select from public.account_gate g join auth.users a on a.id=g.user_id
   where g.user_id=u and a.email_verified and g.approval_status='approved'
     and coalesce(g.is_active,true) and g.deleted_at is null)
$$;
\ir ../../insforge/migrations/20261218170100_connect-executor.sql
\ir ../../insforge/migrations/20261231210200_connected-accounts.sql
\ir ../../insforge/migrations/20261231210300_account-reconnect.sql

\ir ../../insforge/migrations/20261231210500_account-retry.sql
\set browser_setup true
\ir ../../insforge/tests/20261231210200_connected-accounts.sql
rollback;
