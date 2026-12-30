-- Private by construction. No grants to the notes index, memory, or client roles.
create table public.private_journal (
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('day','week')),
  day date not null,
  words jsonb not null check (jsonb_typeof(words)='object' and octet_length(words::text)<=400000),
  revision integer not null default 1,
  primary key(user_id,kind,day),
  check (kind='day' or (extract(isodow from day)=1 and words->>'coach' is distinct from 'true'))
);
alter table public.private_journal enable row level security;
revoke all on public.private_journal from public,anon,authenticated;

create function public.flow_journal(u uuid, op text, a jsonb) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare
  k text := a->>'kind';
  d date := (a->>'day')::date;
  v integer := (a->>'revision')::integer;
  saved public.private_journal;
begin
  perform 1 from public.account_gate g join auth.users person on person.id=g.user_id
    where g.user_id=u and g.approval_status='approved' and g.is_active is not false
      and g.deleted_at is null and person.email_verified for share of g;
  if not found then return '{"error":"approval"}'; end if;

  if op='read' then
    return jsonb_build_object('entries',coalesce((select jsonb_agg(to_jsonb(j)-'user_id' order by day desc)
      from public.private_journal j where j.user_id=u and day between d and d+6),'[]'));
  elsif op='coach' then
    return jsonb_build_object('body',(select words->>'body' from public.private_journal
      where user_id=u and kind='day' and day=d and revision=v and words->'coach'='true'::jsonb));
  elsif op='write' then
    if v=0 then
      insert into public.private_journal(user_id,kind,day,words) values(u,k,d,a->'words')
        on conflict do nothing returning * into saved;
    else
      update public.private_journal set words=a->'words',revision=revision+1
        where user_id=u and kind=k and day=d and revision=v returning * into saved;
    end if;
    if not found then return '{"error":"conflict"}'; end if;
    return to_jsonb(saved)-'user_id';
  end if;
  return '{"error":"validation"}';
end $$;
revoke all on function public.flow_journal(uuid,text,jsonb) from public,anon,authenticated;
