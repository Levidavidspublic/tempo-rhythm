-- Only user choices persist. Rebuild the graph from current rows on each visit.
create table public.life_domains (
  user_id uuid primary key default auth.uid(),
  revision integer not null check (revision > 0),
  choices jsonb not null check (jsonb_typeof(choices) = 'object'
    and jsonb_typeof(choices->'domains') = 'array'
    and jsonb_typeof(choices->'assigned') = 'object'
    and octet_length(choices::text) <= 2000000)
);
alter table public.life_domains enable row level security;
revoke all on public.life_domains from public, anon, authenticated;
grant select, insert, update (revision, choices) on public.life_domains to authenticated;
create policy own_domains on public.life_domains to authenticated
  using (user_id = (select auth.uid()) and public.account_is_active())
  with check (user_id = (select auth.uid()) and public.account_is_active());

-- Labels only. Never return room conversations, agent configuration or source text.
create function public.domain_labels(expected_user uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
declare
  owner_id uuid := auth.uid();
begin
  if owner_id is null or expected_user is distinct from owner_id
     or public.account_is_active() is not true then
    raise insufficient_privilege;
  end if;
  return (
    with visible as (
      select id, title from public.rooms where user_id=owner_id and archived_at is null
    ), labels as (
      select 'room' as kind, id, title, null::uuid as parent from visible
      union all
      select 'agent', a.id, a.display_name, r.id from public.room_agents a
        join visible r on r.id=a.room_id where a.user_id=owner_id and a.deleted_at is null
      union all
      select 'source', id, name, null::uuid from public.sources
        where user_id=owner_id and archived_at is null
    )
    select coalesce(jsonb_agg(to_jsonb(l) order by kind,title,id),'[]'::jsonb) from labels l
  );
end $$;
revoke all on function public.domain_labels(uuid) from public, anon, authenticated;
grant execute on function public.domain_labels(uuid) to authenticated;
