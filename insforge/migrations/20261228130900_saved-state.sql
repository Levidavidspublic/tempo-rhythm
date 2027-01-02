-- Preserve the existing function owners, privileges and unrelated operations.
-- Undo: insforge/undo/saved_state.sql
-- Reserve and record must charge the UTC day captured before waiting for locks.
create or replace function public.access_agent_spent(u uuid, charge_day date) returns numeric
language sql stable set search_path = pg_catalog, pg_temp as $$
  select coalesce((select sum(cost_usd) from public.ai_usage
      where user_id=u and day=charge_day and not byok),0)
    + coalesce((select sum(usd) from public.ai_holds
      where user_id=u and day=charge_day and closed_at is null),0)
$$;
revoke execute on function public.access_agent_spent(uuid,date) from public,anon,authenticated;

do $$
declare
  edit record;
  body text;
begin
  for edit in select * from (values
    ('public.flow_self(uuid,text,jsonb)'::regprocedure,
      $old$select * into strict s from public.connect_skills where user_id=u and id=k and deleted_at is null;$old$,
      $new$select * into strict s from public.connect_skills where user_id=u and id=k and enabled and deleted_at is null;$new$),
    ('public.self_save(uuid,jsonb)'::regprocedure,
      $old$insert into public.self_imports(id,user_id,created_at) values(k,u,stamp) on conflict(id) do nothing;$old$,
      $new$-- Under the per-person lock, give Undo a strict predecessor order.
  select greatest(stamp,max(created_at)+1) into stamp from public.self_imports where user_id=u;
  insert into public.self_imports(id,user_id,created_at) values(k,u,stamp) on conflict(id) do nothing;$new$),
    ('public.flow_habits(uuid,text,jsonb)'::regprocedure,
      $old$'done',id is not null,'seen'$old$,
      $new$'done',id is not null and coalesce(total,1)>0,'seen'$new$),
    ('public.updates_person_base(uuid,bigint)'::regprocedure,
      $old$continue when g.answered >= g.began;$old$,
      $new$continue when g.answered >= g.began and not exists(
          select from public.room_agents a where a.user_id=u and a.id=g.agent and a.turns-a.id::text<>'{}'::jsonb);$new$),
    ('public.source_context(uuid,text,jsonb)'::regprocedure,
      $old$left(m.content,1500) as content$old$,
      $new$case when length(m.content)<=1200 then m.content else left(ts_headline('simple'::regconfig,m.content,tq,
              'StartSel="", StopSel="", MaxWords=80, MinWords=20'),1200) end as content$new$),
    ('public.ai_budget(text,jsonb)'::regprocedure,
      $old$public.access_agent_spent(who) + want$old$,
      $new$public.access_agent_spent(who,today) + want$new$),
    ('public.ai_budget(text,jsonb)'::regprocedure,
      $old$public.access_agent_spent(who) + cost$old$,
      $new$public.access_agent_spent(who,today) + cost$new$)
  ) edits(fn,original,replacement) loop
    body := pg_get_functiondef(edit.fn);
    if length(body)-length(replace(body,edit.original,'')) <> length(edit.original) then
      raise exception 'Unexpected definition of %',edit.fn;
    end if;
    execute replace(body,edit.original,edit.replacement);
  end loop;
end $$;
