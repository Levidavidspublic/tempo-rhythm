-- Optional Play. Only the approved session route may change this row.
create table public.play_books (
  user_id uuid primary key references auth.users(id) on delete cascade,
  version int not null default 0,
  data jsonb check (jsonb_typeof(data)='object' and octet_length(data::text)<=524288)
);
alter table public.play_books enable row level security;
create policy own_book on public.play_books for select to authenticated
  using (user_id = (select auth.uid()) and (select public.flow_ready()));
revoke all on public.play_books from public, anon, authenticated;

create function public.flow_play(u uuid, op text, a jsonb) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare b public.play_books;
begin
  if op = 'read' then
    select * into b from public.play_books where user_id=u;
    if not found then return '{"version":0}'; end if;
  elsif op in ('save','reset') then
    insert into public.play_books(user_id) values(u) on conflict do nothing;
    -- Keep only a version after reset. An older tab cannot resurrect a deleted book.
    update public.play_books set version=version+1,
      data=case when op='save' then a->'data' end
      where user_id=u and version=(a->>'version')::int returning * into b;
    if not found then return '{"error":"stale"}'; end if;
  else return '{"error":"validation"}'; end if;
  return to_jsonb(b)-'user_id';
end $$;
revoke all on function public.flow_play(uuid,text,jsonb) from public,anon,authenticated;
