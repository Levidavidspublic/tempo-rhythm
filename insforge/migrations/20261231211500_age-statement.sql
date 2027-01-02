-- Undo: insforge/undo/age_statement.sql. Server only. The undo keeps the three tables, so a second start goes on from them.
-- One fact per person: they said "I am at least 13 years old", and when. No birth date and no age.
-- A row without a time belongs to someone who closed the question. They are not asked again.
create table if not exists public.age_statements (
  user_id uuid primary key references auth.users(id) on delete cascade,
  confirmed_at timestamptz
);
-- The yes of a sign-up, kept before the code is sent. The key is a keyed fingerprint of the email, made on the server.
create table if not exists public.age_signups (
  key text primary key check (key ~ '^[0-9a-f]{64}$'),
  stated_at timestamptz not null
);
-- Who was here before this step. Written once, also when the step is taken back and comes again.
create table if not exists public.age_start (
  only_one boolean primary key default true check (only_one),
  starts_at bigint not null
);
insert into public.age_start(starts_at) values(floor(extract(epoch from now())*1000)::bigint) on conflict do nothing;
alter table public.age_statements enable row level security;
alter table public.age_signups enable row level security;
alter table public.age_start enable row level security;
revoke all on public.age_statements, public.age_signups, public.age_start from public, anon, authenticated;

-- May this account be let in, and may its email get a code without the statement? Yes with the statement, yes for
-- everyone who was here before this step, and yes for everyone who is in already.
create function public.age_settled(u uuid) returns boolean
language sql stable set search_path = pg_catalog, pg_temp as $$
  select exists(select from public.age_statements where user_id=u and confirmed_at is not null)
    or not exists(select from public.account_gate where user_id=u and approval_status is distinct from 'approved'
      and created_at >= (select starts_at from public.age_start))
$$;

create function public.age_statement(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  who uuid;
  stated timestamptz;
begin
  if u is null then raise insufficient_privilege; end if;
  -- The server's own work, before and after a sign-in code. No account has this id.
  if u = '00000000-0000-0000-0000-000000000000' then
    if op = 'known' then
      return jsonb_build_object('known',exists(select from auth.users x
        where lower(x.email)=lower(btrim(a->>'email')) and public.age_settled(x.id)));
    elsif op = 'state' then
      -- The code goes out only when this is saved.
      delete from public.age_signups where stated_at < now()-interval '1 day';
      insert into public.age_signups as s(key,stated_at) values(a->>'key',clock_timestamp())
        on conflict (key) do update set stated_at=excluded.stated_at;
      return jsonb_build_object('saved',true);
    elsif op = 'arrive' then
      who := (a->>'id')::uuid;
      if who is null then raise invalid_parameter_value; end if;
      -- Only the yes that was saved before the code counts, and only when this same sign-in gave it.
      if a->'stated' = 'true'::jsonb and not public.access_is_agent(who) then
        delete from public.age_signups where key=a->>'key' and stated_at >= now()-interval '1 day' returning stated_at into stated;
        if found then
          insert into public.age_statements as s(user_id,confirmed_at) values(who,stated)
            on conflict (user_id) do update set confirmed_at=excluded.confirmed_at where s.confirmed_at is null;
        end if;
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

-- An admin's yes is kept for the email, as before. The account itself opens only with the statement, like it already
-- opens only with a checked email. The undo turns these replacements round.
do $$
declare
  base text := pg_get_functiondef('public.access_delete_base(uuid,text,jsonb)'::regprocedure);
  people text := pg_get_functiondef('public.access_people()'::regprocedure);
  decide text := pg_get_functiondef('public.flow_decide_approval(uuid,text)'::regprocedure);
  was text;
  becomes text;
begin
  for was, becomes in values
    ($s$where x.id=g.user_id and x.email_verified) then 'approved'$s$,
     $s$where x.id=g.user_id and x.email_verified and public.age_settled(x.id)) then 'approved'$s$),
    ($s$and x.id=t.user_id and x.email_verified and t.approval_status='pending'$s$,
     $s$and x.id=t.user_id and x.email_verified and public.age_settled(x.id) and t.approval_status='pending'$s$)
  loop
    if strpos(base,was)=0 then raise exception 'unexpected access functions'; end if;
    base := replace(base,was,becomes);
  end loop;
  for was, becomes in values
    ($s$when not x.email_verified and exists$s$, $s$when not (x.email_verified and public.age_settled(x.id)) and exists$s$),
    ($s$else 'waiting' end,x.email_verified,g.created_at$s$,
     $s$else 'waiting' end,x.email_verified and public.age_settled(x.id),g.created_at$s$)
  loop
    if strpos(people,was)=0 then raise exception 'unexpected people list'; end if;
    people := replace(people,was,becomes);
  end loop;
  was := 'if target.approval_status = p_status then raise unique_violation; end if;';
  if strpos(decide,was)=0 then raise exception 'unexpected approval function'; end if;
  execute base;
  execute people;
  execute replace(decide,was,was||$s$
  if p_status = 'approved' and not public.age_settled(p_id) then raise insufficient_privilege; end if;$s$);
end $$;
revoke all on function public.age_settled(uuid), public.age_statement(uuid,text,jsonb) from public, anon, authenticated;
