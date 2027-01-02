-- Sealed response to one rotation, recoverable for the same 30s as the local retry.
create table public.session_handoff (
  lookup text primary key check (lookup ~ '^[0-9a-f]{64}$'),
  owner_id uuid not null references auth.users(id) on delete cascade,
  sealed text not null check (length(sealed) between 40 and 32768),
  until_at timestamptz not null default (clock_timestamp() + interval '30 seconds')
);
create index session_handoff_owner on public.session_handoff(owner_id, until_at);
alter table public.session_handoff enable row level security;
revoke all on public.session_handoff from public, anon, authenticated;

create function public.session_retry(k text, u uuid, v text) returns jsonb
language plpgsql security invoker set search_path = pg_catalog, public as $$
begin
  if u is not null then
    delete from public.session_handoff where owner_id = u and until_at <= clock_timestamp();
    insert into public.session_handoff(lookup, owner_id, sealed) values(k,u,v)
      on conflict (lookup) do nothing;
  end if;
  return coalesce((select jsonb_build_object('sealed', sealed) from public.session_handoff
    where lookup = k and until_at > clock_timestamp()), '{}'::jsonb);
end $$;
revoke execute on function public.session_retry(text,uuid,text) from public, anon, authenticated;
