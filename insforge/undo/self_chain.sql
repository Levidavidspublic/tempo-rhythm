-- Undo for 20261225170600_self-chain.sql. Puts the two functions of 20261223140000_coach-memory.sql back. No data changes.
create or replace function public.coach_retired(u uuid) returns table(said text[], live text[], msg uuid, msg_said text)
language sql stable set search_path = pg_catalog, pg_temp as $$
  with mine as materialized (
    select w said,coalesce(nullif(regexp_replace(translate(w,'*`',''),'[.!?…,;:[:space:]]+$',''),''),w) core,
      translate(w,E'’‘ʼ“”',E'\'\'\'""') soft,translate(w,E'’‘ʼ“”*_`\\',E'\'\'\'""') plain,deleted_at,source_message_id src
    from public.memories cross join lateral (select public.coach_wording(content) w) x where user_id=u and room_id is null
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
  select jsonb_build_object(
    'gone',coalesce(jsonb_agg(jsonb_build_object('said',o.content,'source',m.content,'by',n.id)) filter (where o.deleted_at is not null),'[]'),
    'live',coalesce(jsonb_agg(o.content) filter (where o.deleted_at is null),'[]'))
  from public.memories o left join public.messages m on m.id=o.source_message_id and m.user_id=u
    left join public.memories n on n.id=o.superseded_by and n.user_id=u and n.deleted_at is null and n.room_id is null
  where o.user_id=u and o.room_id is null
$$;
