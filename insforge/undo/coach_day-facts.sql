-- Undo: insforge/undo/coach_open-tasks.sql. The Coach knows the person's list (apps/web/lib/ai/coach-day.ts).
-- One more read of flow_coach, only for our own server code: apps/web/lib/server/ops/flow/coach.ts does not let it through.
-- A task is checked whole (docs/specs/tempo-wave/dose.md, B), so its text and checklist come too. Only titles go to a model.
-- All open tasks, also those of a later day, with what the order of the Today screen looks at (lib/today/order.ts). What was
-- finished in the last two days comes too, because one that the person chose for today keeps its place there.
create or replace function public.flow_coach(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare reply jsonb;
begin
  if op = 'open_tasks' then
    if u is null then raise insufficient_privilege; end if;
    return jsonb_build_object('tasks',coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'title',t.title,'description',t.description,'checklist',t.checklist,'status',t.status,
        'priority',t.priority,'flexibility',t.flexibility,'createdAt',t.created_at,'completedAt',t.completed_at,
        -- due_on is a column of tasks_due-day.sql, that may come before or after this one.
        'doOn',t.do_on,'dueAt',t.due_at,'dueOn',to_jsonb(t)->'due_on') order by t.created_at,t.id)
      from public.tasks t where t.user_id=u and t.deleted_at is null and (t.status in ('todo','in_progress')
        or (t.status='done' and t.completed_at > extract(epoch from clock_timestamp())*1000-172800000))),'[]'));
  end if;
  reply := public.coach_ops(u,op,a);
  if op = 'remember' and reply ? 'memory' then
    update public.self_items set mine=true where user_id=u and kind='memory' and ref=(reply#>>'{memory,id}')::uuid;
  end if;
  return reply;
end $$;

create or replace function public.coach_source(u uuid, proposal uuid) returns uuid
language sql stable set search_path = pg_catalog, pg_temp as $$
  select m.id from public.flow_proposals p join public.messages m on m.user_id=u and m.conversation_id::text=p.from_id
  where p.user_id=u and p.id=proposal and p.kind='memory' and p.from_area='coach'
    and m.role='user' and m.created_at <= p.created_at
  order by m.created_at desc,m.id desc limit 1
$$;
