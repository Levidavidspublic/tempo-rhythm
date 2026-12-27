-- Empty their head (docs/contracts/tempo-wave.md sections 4 and 6). Additive only.
-- Undo: insforge/undo/capture_tasks.sql
-- The day to do a task, separate from due_at. A plain date in the person's own calendar.
alter table public.tasks add column do_on date;
create index tasks_user_do_on_idx on public.tasks (user_id, do_on);

-- The task proposal of 20261223100000_lead-proposals.sql, with two more payload fields:
--   doOn:   the day to do it, YYYY-MM-DD.
--   taskId: a task that already exists. The payload is then exactly {taskId, title, checklist}. Accept adds
--           these steps to that task, and undo takes the same steps out again.
create or replace function public.flow_proposal_task(u uuid, op text, k uuid, p jsonb) returns uuid
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  stamp bigint := floor(extract(epoch from clock_timestamp())*1000);
  parent uuid := public.flow_proposal_text(p,'parentTaskId',36)::uuid;
  project text := public.flow_proposal_text(p,'projectId',200);
  day date := public.flow_proposal_day(p,'doOn');
  target uuid := public.flow_proposal_text(p,'taskId',36)::uuid;
  t public.tasks%rowtype;
  steps jsonb;
begin
  if op = 'undo' and target is not null then
    -- Takes out only the steps this proposal added. Everything else in the task stays.
    update public.tasks x set updated_at=greatest(x.updated_at+1,stamp),checklist=(
        select jsonb_agg(s.value order by s.ordinality)
          from jsonb_array_elements(case when jsonb_typeof(x.checklist)='array' then x.checklist else '[]' end) with ordinality s
          where not exists(select from jsonb_array_elements(p->'checklist') e where e->'id' = s.value->'id'))
      where x.user_id=u and x.id=target and x.deleted_at is null;
    return target;
  end if;
  if op = 'undo' then
    update public.tasks set deleted_at=stamp,updated_at=greatest(updated_at+1,stamp)
      where user_id=u and id=k and deleted_at is null;
    return k;
  end if;
  -- These three only need the right type. The calls raise when it is wrong.
  perform public.flow_proposal_text(p,'description',20000),public.flow_proposal_text(p,'projectName',500),
    public.flow_proposal_int(p,'dueAt');
  if p - array['title','description','priority','energy','timeEstimate','flexibility','dueAt',
      'projectId','projectName','parentTaskId','checklist','doOn','taskId'] <> '{}'
    or (target is not null and (p - array['taskId','title','checklist'] <> '{}'
      or jsonb_typeof(p->'checklist') is distinct from 'array'))
    or public.flow_proposal_text(p,'title',500,true) is null
    or coalesce(public.flow_proposal_text(p,'priority',6),'medium') not in ('low','medium','high')
    or coalesce(public.flow_proposal_text(p,'energy',6),'medium') not in ('low','medium','high')
    or coalesce(public.flow_proposal_text(p,'flexibility',7),'fixed') not in ('fixed','elastic')
    or coalesce(public.flow_proposal_int(p,'timeEstimate'),1) not between 1 and 1440
    or coalesce(jsonb_typeof(p->'checklist'),'null') not in ('null','array')
    then raise invalid_parameter_value; end if;
  if jsonb_typeof(p->'checklist') = 'array' and (jsonb_array_length(p->'checklist') > 100 or exists(
    select from jsonb_array_elements(p->'checklist') s where jsonb_typeof(s) <> 'object'
      or s - array['id','text','completed'] <> '{}' or jsonb_typeof(s->'id') is distinct from 'string'
      or jsonb_typeof(s->'text') is distinct from 'string' or jsonb_typeof(s->'completed') is distinct from 'boolean'
      or length(s->>'text') > 500))
    then raise invalid_parameter_value; end if;
  if target is not null and (jsonb_array_length(p->'checklist') = 0
    or (select count(distinct s->>'id') from jsonb_array_elements(p->'checklist') s) <> jsonb_array_length(p->'checklist'))
    then raise invalid_parameter_value; end if;
  if op = 'check' then return k; end if;
  if target is not null then
    select * into t from public.tasks where user_id=u and id=target and deleted_at is null for update;
    if not found then raise no_data_found; end if;
    -- The card names the task. A task with another name now is not the one the person said yes to.
    if btrim(t.title) <> btrim(p->>'title') then raise serialization_failure; end if;
    steps := case when jsonb_typeof(t.checklist)='array' then t.checklist else '[]' end;
    if exists(select from jsonb_array_elements(steps) s join jsonb_array_elements(p->'checklist') e on s->'id' = e->'id')
      then raise unique_violation; end if;
    if jsonb_array_length(steps) + jsonb_array_length(p->'checklist') > 100 then raise invalid_parameter_value; end if;
    update public.tasks set checklist=steps || (p->'checklist'),updated_at=greatest(updated_at+1,stamp)
      where user_id=u and id=target;
    return target;
  end if;
  if parent is not null then
    perform from public.tasks where user_id=u and id=parent and deleted_at is null for share;
    if not found then raise no_data_found; end if;
  end if;
  if project ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    perform from public.notes where user_id=u and id=project::uuid and page_type='project' and deleted_at is null for share;
    if not found then raise no_data_found; end if;
  end if;
  insert into public.tasks(id,user_id,title,description,status,priority,energy,time_estimate,flexibility,
    due_at,do_on,project_id,project_name,parent_task_id,checklist,created_at,updated_at)
    values(k,u,btrim(p->>'title'),p->>'description','todo',coalesce(p->>'priority','medium'),p->>'energy',
      (p->>'timeEstimate')::bigint,p->>'flexibility',(p->>'dueAt')::bigint,day,project,p->>'projectName',parent,
      nullif(p->'checklist','null'),stamp,stamp);
  return k;
end $$;

-- Reads only: what the server needs before it asks the AI. Saving goes through flow_proposal.
create or replace function public.flow_capture(u uuid, op text, a jsonb) returns jsonb
language plpgsql stable set search_path = pg_catalog, pg_temp as $$
declare
  t public.tasks%rowtype;
begin
  if u is null then raise insufficient_privilege; end if;
  if op = 'split' then
    return jsonb_build_object(
      'timeZone',(select time_zone from public.user_preferences where user_id=u and deleted_at is null),
      'projects',(select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'title',x.title) order by x.updated_at desc),'[]')
        from (select id,title,updated_at from public.notes where user_id=u and page_type='project' and deleted_at is null
          order by updated_at desc limit 50) x));
  elsif op = 'break_down' then
    select * into t from public.tasks where user_id=u and id=(a->>'taskId')::uuid and deleted_at is null;
    if not found then return jsonb_build_object('error','missing'); end if;
    return jsonb_build_object('title',t.title,'description',t.description,
      'checklist',case when jsonb_typeof(t.checklist)='array' then t.checklist else '[]' end);
  end if;
  return jsonb_build_object('error','validation');
exception
  when invalid_text_representation then return jsonb_build_object('error','validation');
end $$;
