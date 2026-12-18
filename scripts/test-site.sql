-- Optional preview provisioning only. Never run as a shared migration.
-- Owner provisions exactly one independently verified marker. No seed, reset or refund.
begin;
create schema preview_private;
revoke all on schema preview_private from public, anon, authenticated;
create table preview_private.allocation (
  singleton boolean primary key default true check (singleton),
  marker text not null,
  held integer not null default 0 check (held between 0 and 2500000),
  approved_maximum integer check (approved_maximum between 1 and 2500000)
);
create table preview_private.holds (
  operation uuid primary key,
  model text not null,
  maximum integer not null check (maximum between 1 and 2500000),
  reserved_at timestamptz not null default now()
);
revoke all on all tables in schema preview_private from public, anon, authenticated;

create function public.preview_binding_probe(p_role text, p_nonce uuid) returns text
language sql stable strict security definer set search_path = pg_catalog, pg_temp as $$
  select encode(sha256(convert_to(marker || '|' || p_role || '|' || p_nonce::text, 'UTF8')), 'hex')
  from preview_private.allocation
  where singleton and p_role in ('client','auth','data','admin')
$$;
create function public.preview_budget_available() returns integer
language sql stable security definer set search_path = pg_catalog, pg_temp as $$
  select 2500000 - held from preview_private.allocation where singleton and marker = 'tempo-flow'
$$;
create function public.preview_reserve(p_operation uuid, p_model text, p_maximum integer)
returns boolean language plpgsql strict security definer set search_path = pg_catalog, pg_temp as $$
begin
  if p_model <> 'mistral-medium-3-5-26-04' or p_maximum not between 1 and 2500000 then return false; end if;
  -- Concurrent UPDATEs serialize and re-evaluate the remaining balance under the row lock.
  update preview_private.allocation set held = held + p_maximum
    where singleton and marker = 'tempo-flow' and approved_maximum = p_maximum
      and held <= 2500000 - p_maximum;
  if not found then return false; end if;
  insert into preview_private.holds(operation, model, maximum) values(p_operation, p_model, p_maximum);
  return true;
exception when unique_violation then
  -- The enclosing block, including its increment, has rolled back.
  return false;
end;
$$;
revoke all on function public.preview_binding_probe(text,uuid), public.preview_budget_available(),
  public.preview_reserve(uuid,text,integer) from public, anon, authenticated;
grant execute on function public.preview_binding_probe(text,uuid) to anon, project_admin;
grant execute on function public.preview_budget_available(), public.preview_reserve(uuid,text,integer)
  to project_admin;
commit;
