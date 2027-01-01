-- Link anything with @. The words "@Name" stay plain in a page, a task or a Coach message.
-- This table only remembers what a name of this person points to.
-- Undo: insforge/undo/links.sql. It closes the part and keeps this table, so the names come back with a new apply.
create table if not exists public.part_links (
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (length(name) between 1 and 90),
  kind text not null check (kind in ('task','page','goal','habit','run','crew')),
  target uuid not null,
  made timestamptz not null default clock_timestamp(),
  primary key (user_id, name)
);
create index if not exists part_links_target on public.part_links(user_id, target);
alter table public.part_links enable row level security;
revoke all on public.part_links from public, anon, authenticated;

-- A name that reads the same in Markdown and in plain text.
create function public.part_link_name(title text) returns text
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select btrim(left(btrim(regexp_replace(coalesce(title, ''), '[][\\*_`~<>&|#@[:space:][:cntrl:]]+', ' ', 'g')), 80))
$$;
revoke all on function public.part_link_name(text) from public, anon, authenticated;

-- Everything this person can link to. Private pages live in a schema of their own and never come here.
create function public.part_link_targets(u uuid)
returns table(kind text, id uuid, title text, aside boolean, at bigint)
language sql stable security invoker set search_path = pg_catalog, pg_temp as $$
  select 'task', t.id, t.title, t.status in ('done','cancelled'), t.updated_at
    from public.tasks t where t.user_id = u and t.deleted_at is null
  union all select 'page', n.id, n.title, false, n.updated_at
    from public.notes n where n.user_id = u and n.deleted_at is null
  union all select 'goal', g.id, g.title, g.status is distinct from 'active', g.updated_at
    from public.goals g where g.user_id = u and g.deleted_at is null
  union all select 'habit', h.id, h.name, false, h.updated_at
    from public.habits h where h.user_id = u and h.deleted_at is null
  union all select 'run', r.id, r.goal, r.status in ('stopped','done'), r.updated_at
    from public.harness_runs r where r.user_id = u and r.parent is null
  -- A job that was given to a connected agent.
  union all select 'crew', c.id, c.brief->>'goal', c.state in ('completed','failed','canceled'),
      floor(extract(epoch from c.created) * 1000)::bigint
    from public.crew_tasks c where c.uid = u
$$;
revoke all on function public.part_link_targets(uuid) from public, anon, authenticated;

create function public.part_links(u uuid, op text, a jsonb) returns jsonb
language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
declare
  q text := lower(btrim(a->>'query'));
  k text := a->>'kind';
  item uuid := (a->>'id')::uuid;
  word text := a->>'name';
  base text;
  result jsonb;
begin
  perform 1 from public.account_gate g join auth.users person on person.id = g.user_id
    where g.user_id = u and g.approval_status = 'approved' and g.is_active is not false
    and g.deleted_at is null and person.email_verified and coalesce(g.legacy_convex_id, '') not like 'agent:%';
  if not found then return '{"error":"approval"}'; end if;

  if op = 'find' then
    if coalesce(q, '') = '' or length(q) > 60 then return '{"error":"validation"}'; end if;
    select jsonb_agg(jsonb_build_object('kind', m.kind, 'id', m.id, 'title', m.title, 'name', coalesce(
        -- The name this item already has, or the first one that is still free.
        (select l.name from public.part_links l where l.user_id = u and l.kind = m.kind and l.target = m.id
          and l.name ~ ('^' || regexp_replace(m.base, '([^[:alnum:][:space:]])', '\\\1', 'g') || '( \([0-9]+\))?$')
          order by length(l.name), l.name limit 1),
        (select c.name from generate_series(1, 50) n
          cross join lateral (select m.base || case when n = 1 then '' else ' (' || n || ')' end as name) c
          where not exists (select from public.part_links l where l.user_id = u and l.name = c.name)
          order by n limit 1))) order by m.place) into result
      from (
        select s.*, row_number() over (order by s.aside, s.rank, s.at desc, s.id) as place from (
          select t.kind, t.id, t.title, t.aside, t.at, public.part_link_name(t.title) as base,
            case when starts_with(lower(t.title), q) or starts_with(lower(public.part_link_name(t.title)), q) then 0
              when position(' ' || q in lower(t.title)) > 0 then 1 else 2 end as rank
            from public.part_link_targets(u) t
            where position(q in lower(t.title)) > 0 or position(q in lower(public.part_link_name(t.title))) > 0
        ) s where s.base <> '' order by s.aside, s.rank, s.at desc, s.id limit 6
      ) m;
    return jsonb_build_object('matches', coalesce(result, '[]'));
  end if;

  if op = 'pick' then
    select public.part_link_name(t.title) into base from public.part_link_targets(u) t where t.kind = k and t.id = item;
    if base is null or base = '' then return '{"error":"missing"}'; end if;
    if word is null or not (word = base or (starts_with(word, base) and substr(word, length(base) + 1) ~ '^ \([0-9]{1,2}\)$'))
      then return '{"error":"conflict"}'; end if;
    perform pg_advisory_xact_lock(hashtextextended('part_links:' || u::text, 0));
    if (select count(*) from public.part_links l where l.user_id = u) >= 2000
      and not exists (select from public.part_links l where l.user_id = u and l.name = word)
      then return '{"error":"limit"}'; end if;
    insert into public.part_links(user_id, name, kind, target) values (u, word, k, item) on conflict do nothing;
    if not exists (select from public.part_links l where l.user_id = u and l.name = word and l.kind = k and l.target = item)
      then return '{"error":"conflict"}'; end if;
    return '{}';
  end if;

  if op = 'names' then
    -- A name whose item is gone comes back without the item, and is drawn as plain words.
    select jsonb_agg(jsonb_build_object('name', l.name, 'kind', case when t.id is null then null else l.kind end, 'id', t.id)) into result
      from public.part_links l left join public.part_link_targets(u) t on t.kind = l.kind and t.id = l.target
      where l.user_id = u;
    return jsonb_build_object('names', coalesce(result, '[]'));
  end if;

  if op = 'mentions' then
    if k is null or item is null then return '{"error":"validation"}'; end if;
    if not exists (select from public.part_link_targets(u) t where t.kind = k and t.id = item) then
      return '{"names":[],"places":[]}';
    end if;
    with mine as (
      select '@' || l.name as word from public.part_links l where l.user_id = u and l.kind = k and l.target = item
    ), places as (
      select 'task' as kind, t.id, t.title, t.description as words, t.updated_at as at, false as sure from public.tasks t
        where t.user_id = u and t.deleted_at is null and exists (select from mine where position(mine.word in t.description) > 0)
      union all
      select 'page', n.id, n.title, n.body, n.updated_at,
          k = 'page' and exists (select from public.note_links b where b.from_note = n.id and b.to_note = item)
        from public.notes n where n.user_id = u and n.deleted_at is null
        and (exists (select from mine where position(mine.word in n.body) > 0)
          or (k = 'page' and exists (select from public.note_links b where b.from_note = n.id and b.to_note = item)))
      union all
      select 'talk', c.id, c.title, string_agg(m.content, E'\n'), max(m.created_at), false
        from public.conversations c join public.messages m on m.conversation_id = c.id
        where c.user_id = u and m.user_id = u and c.deleted_at is null and m.deleted_at is null and m.role = 'user'
        and exists (select from mine where position(mine.word in m.content) > 0) group by c.id
    )
    select jsonb_agg(jsonb_build_object('kind', p.kind, 'id', p.id, 'title', p.title, 'words', p.words, 'sure', p.sure)
      order by p.at desc, p.id) into result
      from (select * from places where not (places.kind = k and places.id = item) order by at desc, id limit 200) p;
    return jsonb_build_object('places', coalesce(result, '[]'),
      'names', coalesce((select jsonb_agg(jsonb_build_object('name', l.name, 'mine', l.kind = k and l.target = item))
        from public.part_links l where l.user_id = u), '[]'));
  end if;
  return '{"error":"validation"}';
exception when invalid_text_representation then return '{"error":"validation"}';
end $$;
revoke all on function public.part_links(uuid, text, jsonb) from public, anon, authenticated;
