-- No public relation, search index, change feed, archive or general export.
-- Roll back access without losing entries: DROP FUNCTION public.flow_private(uuid,text,jsonb);
-- After an owner-approved export only, drop private_pages.entries then its empty schema.
create schema if not exists private_pages;
revoke all on schema private_pages from public, anon, authenticated;
create table if not exists private_pages.entries (
  owner_id uuid not null references auth.users(id) on delete cascade,
  id uuid not null,
  rev integer not null default 1,
  kind text not null check (kind in ('page','log')),
  day date not null,
  title text not null,
  body text not null,
  tags text not null,
  score smallint check (score between 0 and 5),
  primary key (owner_id,id)
);
alter table private_pages.entries enable row level security;
revoke all on private_pages.entries from public, anon, authenticated;

-- Only the server can call this. u comes from the authenticated session.
create function public.flow_private(u uuid, op text, a jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  entry private_pages.entries;
  source public.notes;
  stamp bigint := public.reach_ms(clock_timestamp());
  due bigint := (a->>'due')::bigint;
  k uuid := (a->>'id')::uuid;
  v integer := (a->>'rev')::integer;
begin
  if u is null then raise insufficient_privilege; end if;
  -- A one-off scheduled message. Never attach an entry id, date, title or text.
  if op='remind' then
    if due is null or due<=stamp or due>stamp+93600000 then return '{"error":"validation"}'; end if;
    insert into public.coach_outreach(user_id,kind,due_at,body,once_key,created_at,updated_at)
      values(u,'job',due,'You asked for a reminder','reminder:'||due,stamp,stamp)
      on conflict (user_id,once_key) do nothing;
    return '{"scheduled":true}';
  end if;
  if op = 'open' then
    return jsonb_build_object('entries',coalesce((
      select jsonb_agg(to_jsonb(e)-'owner_id' order by day desc,id)
      from private_pages.entries e where owner_id=u
    ),'[]'::jsonb));
  end if;
  if op = 'move' then
    select * into source from public.notes where user_id=u and id=k and deleted_at is null
      and title=a->>'title' and body=a->>'body' for update;
    if not found then return '{"error":"missing"}'; end if;
    -- Never leave a task, proposal or linked page behind with a copy of the text.
    if exists(select from public.tasks where user_id=u and project_id=k::text)
      or exists(select from public.page_tasks where user_id=u and note_id=k)
      or exists(select from public.note_links where from_note=k or to_note=k)
      or exists(select from public.flow_proposals where user_id=u and
        (saved_id=k or from_id=k::text or payload->>'noteId'=k::text))
      then return '{"error":"conflict"}'; end if;
    insert into private_pages.entries(owner_id,id,kind,day,title,body,tags)
      values(u,k,case when source.page_type in ('daily','journal') then 'log' else 'page' end,
      coalesce(source.date,(a->>'day')::date),source.title,source.body,'') returning * into entry;
    delete from public.notes where user_id=u and id=k;
  elsif op='save' and v=0 then
    insert into private_pages.entries(owner_id,id,kind,day,title,body,tags,score)
      values(u,k,a->>'kind',(a->>'day')::date,a->>'title',a->>'body',a->>'tags',(a->>'score')::smallint)
      returning * into entry;
  elsif op='save' then
    update private_pages.entries set rev=rev+1, day=(a->>'day')::date, title=a->>'title',
      body=a->>'body', tags=a->>'tags', score=(a->>'score')::smallint
      where owner_id=u and id=k and rev=v returning * into entry;
  elsif op='erase' and a->'yes'='true'::jsonb then
    delete from private_pages.entries where owner_id=u and id=k and rev=v;
    if found then return '{"erased":true}'; end if;
  elsif op='coach' then
    select * into entry from private_pages.entries where owner_id=u and id=k and rev=v;
  else
    return '{"error":"validation"}';
  end if;
  if entry.id is null then return '{"error":"conflict"}'; end if;
  return jsonb_build_object('entry',to_jsonb(entry)-'owner_id');
exception when foreign_key_violation or unique_violation then
  return '{"error":"conflict"}';
end $$;
revoke execute on function public.flow_private(uuid,text,jsonb) from public, anon, authenticated;
