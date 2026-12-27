-- Undo for 20261223120000_capture-tasks.sql. Keeps the data: the column is renamed, never dropped.
-- Tasks that were already saved stay. Waiting proposals with a doOn or a taskId can no longer be accepted.
create or replace function public.flow_capture(u uuid, op text, a jsonb) returns jsonb
language plpgsql volatile set search_path = pg_catalog, pg_temp as $$
begin
  if u is null then raise insufficient_privilege; end if;
  return jsonb_build_object('error','validation');
end $$;

create or replace function public.flow_proposal_task(u uuid, op text, k uuid, p jsonb) returns uuid
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  stamp bigint := floor(extract(epoch from clock_timestamp())*1000);
  parent uuid := public.flow_proposal_text(p,'parentTaskId',36)::uuid;
  project text := public.flow_proposal_text(p,'projectId',200);
  target uuid := public.flow_proposal_text(p,'taskId',36)::uuid;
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
      'projectId','projectName','parentTaskId','checklist'] <> '{}'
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
  if op = 'check' then return k; end if;
  if parent is not null then
    perform from public.tasks where user_id=u and id=parent and deleted_at is null for share;
    if not found then raise no_data_found; end if;
  end if;
  if project ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    perform from public.notes where user_id=u and id=project::uuid and page_type='project' and deleted_at is null for share;
    if not found then raise no_data_found; end if;
  end if;
  insert into public.tasks(id,user_id,title,description,status,priority,energy,time_estimate,flexibility,
    due_at,project_id,project_name,parent_task_id,checklist,created_at,updated_at)
    values(k,u,btrim(p->>'title'),p->>'description','todo',coalesce(p->>'priority','medium'),p->>'energy',
      (p->>'timeEstimate')::bigint,p->>'flexibility',(p->>'dueAt')::bigint,project,p->>'projectName',parent,
      nullif(p->'checklist','null'),stamp,stamp);
  return k;
end $$;

do $$
declare tag text := to_char(clock_timestamp(),'YYYYMMDDHH24MISSUS');
begin
  execute format('alter table public.tasks rename column do_on to %I','_to_delete_do_on_'||tag);
  execute format('alter index public.tasks_user_do_on_idx rename to %I','_to_delete_tasks_do_on_'||tag);
end $$;
