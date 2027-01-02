-- Only the server knows which account and which text were shown.
create table public.first_words (
  user_id uuid not null references auth.users(id) on delete cascade,
  version text not null check (length(version) between 1 and 64),
  accepted_at timestamptz not null default clock_timestamp(),
  primary key (user_id, version)
);
alter table public.first_words enable row level security;
revoke all on public.first_words from public, anon, authenticated;

create function public.first_words(u uuid, op text, v text) returns jsonb
language plpgsql security invoker set search_path = pg_catalog, public as $$
begin
  perform 1 from public.account_gate g join auth.users p on p.id=g.user_id
    where g.user_id=u and g.approval_status='approved' and g.is_active is not false
      and g.deleted_at is null and p.email_verified for share of g;
  if not found then return '{}'; end if;
  if op = 'accept' then
    insert into public.first_words(user_id,version) values (u,v) on conflict do nothing;
  elsif op is distinct from 'read' then
    raise invalid_parameter_value;
  end if;
  return coalesce((select jsonb_build_object('owner',user_id,'version',version,
    'accepted',floor(extract(epoch from accepted_at)*1000)::bigint)
    from public.first_words where user_id=u and version=v),'{}');
end $$;
revoke all on function public.first_words(uuid,text,text) from public, anon, authenticated;
