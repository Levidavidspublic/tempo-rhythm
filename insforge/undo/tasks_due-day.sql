-- Undo for 20261228100000_tasks-due-day.sql. The two can follow each other any number of times.
-- due_at was always written too, so every task keeps its moment. It can show an hour again, as before.
-- The chosen days are written down in a table that nothing reads and only its owner, project_admin, can open.
-- A later migration does not bring them back. The rows go with their task, and so with the account.
create table if not exists public.tasks_due_day_undone (
  task_id uuid not null,
  user_id uuid not null,
  due_on date not null,
  due_at bigint not null,
  undone_at timestamptz not null default now(),
  primary key (task_id, undone_at),
  foreign key (user_id, task_id) references public.tasks (user_id, id) on delete cascade
);
alter table public.tasks_due_day_undone enable row level security;
revoke all on public.tasks_due_day_undone from public, anon, authenticated;
insert into public.tasks_due_day_undone(task_id,user_id,due_on,due_at)
  select id,user_id,due_on,due_at from public.tasks where due_on is not null;

drop trigger tasks_due_day_1_named on public.tasks;
drop trigger tasks_due_day_2 on public.tasks;
drop function public.tasks_due_day_named();
drop function public.tasks_due_day();
alter table public.tasks drop constraint tasks_due_on_has_due_at;
alter table public.tasks drop column due_on;

-- The same replacements as in the migration, the other way round.
create function pg_temp.patch(f regprocedure, variadic edits text[]) returns void
language plpgsql as $$
declare
  body text := pg_get_functiondef(f);
begin
  for i in 1..cardinality(edits) by 2 loop
    if (length(body)-length(replace(body,edits[i],'')))/length(edits[i]) <> 1 then
      raise exception '% does not hold this text exactly once: %', f, edits[i];
    end if;
    body := replace(body,edits[i],edits[i+1]);
  end loop;
  execute body;
end $$;

select pg_temp.patch('public.flow_add_plan(jsonb)',
  $q$and title = item->>'title' and case when item ? 'due_on' then due_on = (item->>'due_on')::date
          else due_on is null and due_at = (item->>'due_at')::bigint end for share$q$,
  $q$and title = item->>'title' and due_at = (item->>'due_at')::bigint for share$q$,
  $q$'todo','medium',(item->>'due_at')::bigint,(item->>'due_on')::date,stamp$q$,
  $q$'todo','medium',(item->>'due_at')::bigint,stamp$q$,
  $q$insert into public.tasks(id,user_id,title,status,priority,due_at,due_on,created_at$q$,
  $q$insert into public.tasks(id,user_id,title,status,priority,due_at,created_at$q$,
  $q$or item - array['id','title','due_at','due_on'] <> '{}'
      or (item ? 'due_on' and public.flow_proposal_day(item,'due_on') is null)$q$,
  $q$or item - array['id','title','due_at'] <> '{}'$q$);
select pg_temp.patch('public.flow_save_linked(text,uuid,boolean,jsonb)',
  $q$          t.due_at,t.due_on,t.completed_at$q$,
  $q$          t.due_at,t.completed_at$q$,
  $q$        due_at,due_on,completed_at,project_id$q$,
  $q$        due_at,completed_at,project_id$q$,
  $q$due_at=t.due_at,due_on=t.due_on,$q$,
  $q$due_at=t.due_at,$q$,
  $q$    if p_fields ? 'due_at' and not p_fields ? 'due_on' then t.due_on := null; end if;
    t := jsonb_populate_record(t,p_fields);$q$,
  $q$    t := jsonb_populate_record(t,p_fields);$q$,
  $q$'due_at','due_on','completed_at','project_id'$q$,
  $q$'due_at','completed_at','project_id'$q$);
select pg_temp.patch('public.flow_proposal_task(uuid,text,uuid,jsonb)',
  $q$(p->>'dueAt')::bigint,(p->>'dueOn')::date,day,project$q$,
  $q$(p->>'dueAt')::bigint,day,project$q$,
  $q$    due_at,due_on,do_on,project_id$q$,
  $q$    due_at,do_on,project_id$q$,
  $q$'projectId','projectName','parentTaskId','checklist','doOn','dueOn','taskId'] <> '{}'
    or (public.flow_proposal_day(p,'dueOn') is not null and p->>'dueAt' is null)$q$,
  $q$'projectId','projectName','parentTaskId','checklist','doOn','taskId'] <> '{}'$q$);
select pg_temp.patch('public.flow_pages(uuid,text,jsonb,text)',
  $q$'medium',due,due_day,$q$,
  $q$'medium',due,$q$,
  $q$insert into public.tasks(user_id,title,status,priority,due_at,due_on,completed_at$q$,
  $q$insert into public.tasks(user_id,title,status,priority,due_at,completed_at$q$,
  $q$(a->>'dueAt')::bigint) end;
      due_day := case when due is not null and data->>'scheduledAt' is null then (a->>'dueOn')::date end;$q$,
  $q$(a->>'dueAt')::bigint) end;$q$,
  E'\n  due bigint;\n  due_day date;\n',
  E'\n  due bigint;\n');
select pg_temp.patch('public.flow_capture(uuid,text,jsonb)',
  $q$select id,title,status,do_on,due_at,due_on,updated_at$q$,
  $q$select id,title,status,do_on,due_at,updated_at$q$,
  $q$'dueAt',x.due_at,'dueOn',x.due_on)$q$,
  $q$'dueAt',x.due_at)$q$);
select pg_temp.patch('public.flow_today(uuid,text,jsonb)',
  $q$priority,created_at,id,public.task_due_at(due_at,due_on,task_zone) as due_at
$q$,
  $q$priority,created_at,id,due_at
$q$,
  $q$public.task_day_bucket(do_on,public.task_due_at(due_at,due_on,task_zone),d,task_zone)$q$,
  $q$public.task_day_bucket(do_on,due_at,d,task_zone)$q$,
  $q$'dueAt',due_at,'dueOn',due_on,
        'dueDay',coalesce(due_on,(to_timestamp(due_at/1000.0) at time zone task_zone)::date),'timeEstimate'$q$,
  $q$'dueAt',due_at,'timeEstimate'$q$);
select pg_temp.patch('public.reach_morning(uuid,date,text,bigint)',
  $q$public.task_day_bucket(t.do_on,public.task_due_at(t.due_at,t.due_on,zone),day,zone)$q$,
  $q$public.task_day_bucket(t.do_on,t.due_at,day,zone)$q$);
select pg_temp.patch('public.connect_task(public.tasks)',
  $q$'dueAtMs',case when t.due_on is null then t.due_at end,'dueOn',t.due_on,$q$,
  $q$'dueAtMs',t.due_at,$q$);
select pg_temp.patch('public.connect_mcp(text,text,jsonb)',
  $q$and deleted_at is null and case when due_on is not null then due_on=(a->>'date')::date
         else due_at >= (a->>'startMs')::bigint and due_at < (a->>'endMs')::bigint end)$q$,
  $q$and deleted_at is null and due_at >= (a->>'startMs')::bigint
       and due_at < (a->>'endMs')::bigint)$q$,
  $q$ lim := coalesce((a->>'limit')::int,50);
 zone := coalesce((select time_zone from public.user_preferences where user_id=u and deleted_at is null),'UTC');$q$,
  $q$ lim := coalesce((a->>'limit')::int,50);$q$,
  $q$ zone text; lim integer; items jsonb;$q$,
  $q$ lim integer; items jsonb;$q$,
  $q$(not a?'dueTo' or public.task_due_at(due_at,due_on,zone) < $q$,
  $q$(not a?'dueTo' or due_at < $q$,
  $q$(not a?'dueFrom' or public.task_due_at(due_at,due_on,zone) >= $q$,
  $q$(not a?'dueFrom' or due_at >= $q$,
  $q$due_at=case when a?'dueAtMs' then (a->>'dueAtMs')::bigint else due_at end,
     due_on=case when a?'dueAtMs' then null else due_on end,$q$,
  $q$due_at=case when a?'dueAtMs' then (a->>'dueAtMs')::bigint else due_at end,$q$);

drop function pg_temp.patch(regprocedure,text[]);
drop function public.task_due_at(bigint,date,text);
