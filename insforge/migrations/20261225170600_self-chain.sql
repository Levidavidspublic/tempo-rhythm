-- The whole chain of a corrected fact (goal 16, S6). Undo: insforge/undo/self_2-chain.sql
-- Two functions of 20261223140000_coach-memory.sql, with the same inputs and outputs. Two things are new:
-- 1. by, in coach_gone, is the live fact at the end of the chain of corrections: A to B to C gives C for both A and B. So
--    the guard (apps/web/lib/ai/retired-guard.ts) excuses C from the wording of A and of B, and from no other one.
--    now is the text of that fact, for a text of the person that repeats it.
--    When the last fact of the chain is forgotten, by is null for all of them.
-- 2. A fact that went away because its whole import was taken back counts as never there. A wrong import can hold a line
--    such as "work". As a forgotten fact that would hold back everything the person has that says "work".
create or replace function public.coach_retired(u uuid) returns table(said text[], live text[], msg uuid, msg_said text)
language sql stable set search_path = pg_catalog, pg_temp as $$
  with mine as materialized (
    select w said,coalesce(nullif(regexp_replace(translate(w,'*`',''),'[.!?…,;:[:space:]]+$',''),''),w) core,
      translate(w,E'’‘ʼ“”',E'\'\'\'""') soft,translate(w,E'’‘ʼ“”*_`\\',E'\'\'\'""') plain,f.deleted_at,f.source_message_id src
    from public.memories f cross join lateral (select public.coach_wording(f.content) w) x where f.user_id=u and f.room_id is null
      and not exists (select from public.self_items i where i.kind='memory' and i.ref=f.id and i.hidden)
  )
  select case when not back.again then array[o.said,o.core] end,
    array(select l.said from mine l where l.deleted_at is null and (position(q in l.soft) > 0 or position(q in l.plain) > 0)
      order by length(l.said) desc),m.id,
    case when m.id is not null and not back.again then public.coach_wording(m.content) end
  from mine o cross join lateral (select exists(select from mine l where l.deleted_at is null and l.said=o.said) again) back
  cross join lateral (select translate(o.core,E'’‘ʼ“”',E'\'\'\'""') q) loose
  left join public.messages m on m.id=o.src and m.user_id=u
  where o.deleted_at is not null and (m.id is not null or not back.again)
$$;

create or replace function public.coach_gone(u uuid) returns jsonb
language sql stable set search_path = pg_catalog, pg_temp as $$
  with recursive next(id,by) as (
    select o.id,o.superseded_by from public.memories o where o.user_id=u and o.room_id is null and o.deleted_at is not null and o.superseded_by is not null
    union
    select x.id,n.superseded_by from next x join public.memories n on n.id=x.by and n.user_id=u and n.room_id is null
      where n.deleted_at is not null and n.superseded_by is not null
  ), latest as (
    select x.id,n.id by,n.content now from next x join public.memories n on n.id=x.by and n.user_id=u and n.room_id is null and n.deleted_at is null
  )
  select jsonb_build_object(
    'gone',coalesce(jsonb_agg(jsonb_build_object('said',o.content,'source',m.content,'by',l.by,'now',l.now)) filter (where o.deleted_at is not null),'[]'),
    'live',coalesce(jsonb_agg(o.content) filter (where o.deleted_at is null),'[]'))
  from public.memories o left join public.messages m on m.id=o.source_message_id and m.user_id=u
    left join latest l on l.id=o.id
  where o.user_id=u and o.room_id is null
    and not exists (select from public.self_items i where i.kind='memory' and i.ref=o.id and i.hidden)
$$;
