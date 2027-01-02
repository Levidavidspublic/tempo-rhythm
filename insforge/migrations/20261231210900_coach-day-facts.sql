-- Undo: insforge/undo/coach_day-facts.sql. Server only, same grants and owner scope.
-- Read stored quiet times without creating or changing notification settings.
create or replace function public.flow_coach(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare reply jsonb;
begin
  if op = 'day_facts' then
    if u is null then raise insufficient_privilege; end if;
    reply := public.flow_today(u,'range',a);
    if reply ? 'error' then return reply; end if;
    return reply || jsonb_build_object(
      'quietFrom',(select to_char(quiet_from,'HH24:MI') from public.outreach_settings where user_id=u),
      'quietTo',(select to_char(quiet_to,'HH24:MI') from public.outreach_settings where user_id=u));
  end if;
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

-- A bare "Remember this" refers to an earlier turn. Prefer the actual words over
-- the request to remember them, still within this owner, chat and proposal time.
create or replace function public.coach_source(u uuid, proposal uuid) returns uuid
language sql stable set search_path = pg_catalog, pg_temp as $$
  select m.id from public.flow_proposals p join public.messages m on m.user_id=u and m.conversation_id::text=p.from_id
  where p.user_id=u and p.id=proposal and p.kind='memory' and p.from_area='coach'
    and m.role='user' and m.created_at <= p.created_at
  order by (position((p.payload->>'content') in m.content) > 0) desc nulls last,
    m.created_at desc,m.id desc limit 1
$$;
