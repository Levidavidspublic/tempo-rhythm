-- Shared tasks remain the source of titles, status and checklist steps.
alter table if exists public.repeat_slots_undo rename to repeat_slots;
create table if not exists public.repeat_slots (
  user_id uuid not null,
  task_id uuid primary key,
  series jsonb check (jsonb_typeof(series)='object' and octet_length(series::text)<4096),
  position integer,
  foreign key(user_id,task_id) references public.tasks(user_id,id) on delete cascade
);
alter table public.repeat_slots enable row level security;
revoke all on public.repeat_slots from public,anon,authenticated;

create function public.flow_repeat(u uuid, op text, a jsonb) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare
  k uuid := (a->>'id')::uuid;
  t public.tasks;
  stamp bigint := public.access_ms();
  s jsonb := nullif(a->'series','null');
  wanted uuid[];
  old_order uuid[];
begin
  perform 1 from public.account_gate g join auth.users person on person.id=g.user_id
    where g.user_id=u and g.approval_status='approved' and g.is_active is not false
      and g.deleted_at is null and person.email_verified for update of g;
  if not found then return '{"error":"approval"}'; end if;

  if op='order' then
    select array_agg(task.id order by r.position nulls last, task.created_at desc,task.id)
      into old_order from public.tasks task left join public.repeat_slots r
      on r.user_id=u and r.task_id=task.id
      where task.user_id=u and task.deleted_at is null and task.status!='cancelled'
        and task.repeat_cfg_id is null and not exists(select from public.page_tasks p where p.task_id=task.id);
    select array(select jsonb_array_elements_text(a->'order')::uuid) into wanted;
    if to_jsonb(old_order) is distinct from a->'before' or cardinality(old_order)<>cardinality(wanted)
      or not old_order <@ wanted or old_order is null then return '{"error":"stale"}'; end if;
    insert into public.repeat_slots(user_id,task_id,position)
      select u,x,n from unnest(wanted) with ordinality as items(x,n)
      on conflict(task_id) do update set position=excluded.position where repeat_slots.user_id=u;
  elsif op in ('create','save','undoCreate') then
    if s ? 'waitingFor' and jsonb_typeof(s->'waitingFor') not in ('null','string') then
      return '{"error":"validation"}';
    end if;
    if op='create' then
      insert into public.tasks(user_id,id,title,status,priority,created_at,updated_at)
        values(u,k,a->>'title','todo','medium',stamp,stamp) on conflict do nothing;
      if not found then return '{"error":"stale"}'; end if;
    end if;
    select * into t from public.tasks where user_id=u and id=k and deleted_at is null
      and status!='cancelled' and repeat_cfg_id is null for update;
    if not found or (op<>'create' and t.updated_at is distinct from (a->>'version')::bigint)
      or exists(select from public.page_tasks p where p.task_id=k)
      then return '{"error":"stale"}'; end if;
    stamp:=greatest(stamp,t.updated_at+1);
    if op='undoCreate' then
      update public.tasks set deleted_at=stamp,updated_at=stamp where user_id=u and id=k;
    else
      -- A waiting tick and its Undo carry the project change with the
      -- schedule. An ordinary save without that change keeps the hold.
      update public.tasks set title=a->>'title',status=a->>'status',
        waiting_for=case when op='save' and s ? 'waitingFor' then s->>'waitingFor'
                         when op='save' and t.status='done' and s is not null and a->>'status'='todo' then null
                         else t.waiting_for end,
        checklist=nullif(a->'steps','null'),completed_at=(a->>'completedAt')::bigint,
        due_at=(a->>'dueAt')::bigint,due_on=(a->>'dueOn')::date,updated_at=stamp
        where user_id=u and id=k;
      insert into public.repeat_slots(user_id,task_id,series) values(u,k,s - 'waitingFor')
        on conflict(task_id) do update set series=excluded.series where repeat_slots.user_id=u;
    end if;
  elsif op<>'list' then return '{"error":"validation"}'; end if;

  return jsonb_build_object('tasks',coalesce((select jsonb_agg(jsonb_build_object(
    'id',task.id,'version',task.updated_at,'title',task.title,'status',task.status,
    'waitingFor',task.waiting_for,'steps',coalesce(task.checklist,'[]'),'completedAt',task.completed_at,
    'dueAt',task.due_at,'dueOn',task.due_on,'series',r.series)
    order by r.position nulls last,task.created_at desc,task.id)
    from public.tasks task left join public.repeat_slots r on r.task_id=task.id and r.user_id=u
    where task.user_id=u and task.deleted_at is null and task.status!='cancelled'
      and task.repeat_cfg_id is null and not exists(select from public.page_tasks p where p.task_id=task.id)),'[]'));
end $$;
revoke all on function public.flow_repeat(uuid,text,jsonb) from public,anon,authenticated;
