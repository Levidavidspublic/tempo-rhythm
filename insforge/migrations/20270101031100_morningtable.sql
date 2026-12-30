create table public.morning_tables (
  person uuid not null references auth.users(id) on delete cascade,
  local_day date not null,
  revision bigint not null default 1,
  body jsonb not null,
  primary key(person,local_day),
  check (body @> '{"turns":6,"cents":25}' and jsonb_array_length(body->'members')=3
    and (body->>'count')::int between 0 and 6 and (body->>'used')::int between 0 and 250000)
);
create unique index morning_one_active on public.morning_tables(person)
  where body->>'state' is distinct from 'ended';
create unique index morning_talk_id on public.morning_tables(person,(body->>'id'));
alter table public.morning_tables enable row level security;
revoke all on public.morning_tables from public,anon,authenticated;

create function public.morning_table(u uuid,a jsonb) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare
  zone text;
  d date;
  r public.morning_tables;
  b jsonb := a->'talk';
  stop_id text := a->>'stopId';
  expected bigint := (a->>'revision')::bigint;
begin
  perform 1 from public.account_gate g join auth.users h on h.id=g.user_id
    where g.user_id=u and g.approval_status='approved' and g.is_active is not false
      and g.deleted_at is null and h.email_verified and coalesce(g.legacy_convex_id,'') not like 'agent:%'
    for share of g;
  if not found then return '{"missing":true}'; end if;
  select coalesce((select time_zone from public.user_preferences where user_id=u and deleted_at is null),
    (select name from pg_timezone_names where name=a->>'browserZone'),'UTC') into zone;
  d := (clock_timestamp() at time zone zone)::date;
  if a ? 'day' and a->>'day' is distinct from d::text then return '{"missing":true}'; end if;
  if stop_id is not null then
    select * into r from public.morning_tables where person=u and body->>'id'=stop_id;
    if not found then return '{"missing":true}'; end if;
    if expected is not null then
      if expected<=0 or b->>'state' is distinct from 'ended' or b->>'id' is distinct from stop_id
        then return '{"missing":true}'; end if;
      update public.morning_tables set revision=revision+1,body=b
        where person=u and body->>'id'=stop_id and revision=expected returning * into r;
    end if;
  elsif expected=0 then
    insert into public.morning_tables(person,local_day,body) values(u,d,b)
      on conflict do nothing returning * into r;
  elsif expected>0 then
    update public.morning_tables set revision=revision+1,body=b
      where person=u and local_day=d and revision=expected and body->>'id'=b->>'id'
      returning * into r;
  else
    select * into r from public.morning_tables where person=u
      and (local_day=d or (not (a ? 'day') and body->>'state' is distinct from 'ended'))
      order by (body->>'state' is distinct from 'ended') desc limit 1;
  end if;
  if expected is not null and r.person is null then return '{"conflict":true}'; end if;
  return jsonb_build_object('day',d,'zone',zone,'earlier',coalesce(r.local_day<>d,false),'talk',r.body,'revision',r.revision);
end $$;
revoke execute on function public.morning_table(uuid,jsonb) from public,anon,authenticated;
