-- Undo: insforge/undo/age_statement.sql. Server only.
-- One fact per person: they said "I am at least 13 years old", and when. No birth date and no age.
-- A row without a time belongs to someone who closed the question. They are not asked again.
create table public.age_statements (
  user_id uuid primary key references auth.users(id) on delete cascade,
  confirmed_at timestamptz
);
alter table public.age_statements enable row level security;
revoke all on public.age_statements from public, anon, authenticated;

-- May this account go on without the statement? Yes for everyone who was here before this step, and for everyone an
-- admin already decided about. A new account that waits needs the statement.
do $$
begin
  execute format($body$
    create function public.age_settled(u uuid) returns boolean
    language sql stable set search_path = pg_catalog, pg_temp as $f$
      select exists(select from public.age_statements where user_id=u and confirmed_at is not null)
        or not exists(select from public.account_gate where user_id=u
          and approval_status='pending' and created_at >= %s)
    $f$
  $body$, floor(extract(epoch from now())*1000)::bigint);
end $$;

create function public.age_statement(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  who uuid;
begin
  if u is null then raise insufficient_privilege; end if;
  -- The server's own work, before and after a sign-in code. No account has this id.
  if u = '00000000-0000-0000-0000-000000000000' then
    if op = 'known' then
      return jsonb_build_object('known',exists(select from auth.users x
        where lower(x.email)=lower(btrim(a->>'email')) and public.age_settled(x.id)));
    elsif op = 'arrive' then
      who := (a->>'id')::uuid;
      if who is null then raise invalid_parameter_value; end if;
      if a->'stated' = 'true'::jsonb and not public.access_is_agent(who) then
        insert into public.age_statements as s(user_id,confirmed_at) values(who,clock_timestamp())
          on conflict (user_id) do update set confirmed_at=excluded.confirmed_at where s.confirmed_at is null;
      end if;
      return jsonb_build_object('settled',public.age_settled(who));
    end if;
    raise invalid_parameter_value;
  end if;

  perform from public.account_gate g join auth.users x on x.id=g.user_id
    where g.user_id=u and g.approval_status='approved' and coalesce(g.is_active,true)
      and g.deleted_at is null and x.email_verified for share of g;
  if not found then return jsonb_build_object('error','approval'); end if;
  if public.access_is_agent(u) then return jsonb_build_object('ask',false); end if;
  if op = 'age_confirm' then
    insert into public.age_statements as s(user_id,confirmed_at) values(u,clock_timestamp())
      on conflict (user_id) do update set confirmed_at=excluded.confirmed_at where s.confirmed_at is null;
  elsif op = 'age_close' then
    insert into public.age_statements(user_id) values(u) on conflict do nothing;
  elsif op is distinct from 'age' then
    return jsonb_build_object('error','validation');
  end if;
  return jsonb_build_object('ask',not exists(select from public.age_statements where user_id=u));
end $$;
revoke all on function public.age_settled(uuid), public.age_statement(uuid,text,jsonb) from public, anon, authenticated;
