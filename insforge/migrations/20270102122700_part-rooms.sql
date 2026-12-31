-- Only the approved session handler can write. Compare versions so a second
-- tab cannot revive a stopped job or approve a different set of words.
create table public.life_rooms (
  person uuid primary key references auth.users(id) on delete cascade,
  revision bigint not null default 1,
  body jsonb not null check (jsonb_typeof(body)='object')
);
alter table public.life_rooms enable row level security;
revoke all on public.life_rooms from public, anon, authenticated;
create policy own_rooms on public.life_rooms for select to authenticated
  using (person = (select auth.uid()));
grant select on public.life_rooms to authenticated;

create function public.life_rooms_state(u uuid, expected bigint, next_body jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare snapshot public.life_rooms; item jsonb;
begin
  if next_body is null then
    select * into snapshot from public.life_rooms where person=u;
  elsif expected=0 then
    insert into public.life_rooms(person,body) values(u,next_body)
      on conflict do nothing returning * into snapshot;
  else
    update public.life_rooms set body=next_body,revision=revision+1
      where person=u and revision=expected returning * into snapshot;
  end if;
  if not found and next_body is not null then return '{"conflict":true}'; end if;
  -- Keep the existing room directory authoritative. Older adapters may see
  -- normal titles, never the restricted talk, places or hand-over data.
  if next_body is not null then
    for item in select value from jsonb_array_elements(next_body->'rooms') loop
      if coalesce((item->>'sealed')::boolean,false) then continue; end if;
      insert into public.rooms(id,user_id,title,answer_rule,archived_at)
        values((item->>'id')::uuid,u,item->>'title','none',
          case when (item->>'archived')::boolean then now() end)
        on conflict(id) do update set title=excluded.title,
          archived_at=coalesce(rooms.archived_at,excluded.archived_at)
        where rooms.user_id=u;
      if not found then raise exception 'unavailable'; end if;
    end loop;
  end if;
  return jsonb_build_object('revision',coalesce(snapshot.revision,0),'body',snapshot.body);
end $$;
revoke execute on function public.life_rooms_state(uuid,bigint,jsonb) from public,anon,authenticated;
