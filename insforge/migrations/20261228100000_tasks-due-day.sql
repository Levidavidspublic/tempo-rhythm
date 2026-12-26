-- What the person chose for "must be done by": only a day, or a moment with an hour.
-- Undo: insforge/undo/tasks_due-day.sql
--
-- due_on is the calendar day when only a day was chosen. Null: an hour was chosen, or nothing is known.
-- Rows from before this migration stay null. Nothing is guessed or filled in.
-- due_at stays: with a day it holds the start of that day on the clock of whoever saved it.
alter table public.tasks add column due_on date;
-- A day starts between UTC+14 and UTC-12. Anything else is not the start of this day anywhere.
alter table public.tasks add constraint tasks_due_on_fits_due_at check (due_on is null or (
  due_at is not null and isfinite(due_on)
  and due_at between (due_on - date '1970-01-01')::bigint*86400000 - 50400000
    and (due_on - date '1970-01-01')::bigint*86400000 + 43200000));

-- A writer that does not know due_on (older app code, a forgotten one) moves or clears due_at and says nothing
-- about the day. Then the old day goes. A writer that names both columns is believed, also when it names the
-- same day again from another time zone. "Update of" is the only place where Postgres tells the two apart, so
-- the first trigger marks a day that was named, and the second one reads the mark. A mark is never stored.
create function public.tasks_due_day() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if tg_argv[0] = 'named' then new.due_on := 'infinity';
  elsif new.due_on = 'infinity' then new.due_on := old.due_on;
  elsif new.due_on = old.due_on and new.due_at is distinct from old.due_at then new.due_on := null;
  end if;
  return new;
end $$;
revoke execute on function public.tasks_due_day() from public, anon, authenticated;
create trigger tasks_due_day_1_named before update of due_on on public.tasks
  for each row when (new.due_on = old.due_on and new.due_at is distinct from old.due_at)
  execute function public.tasks_due_day('named');
create trigger tasks_due_day_2_keep before update on public.tasks
  for each row when (new.due_on is not null) execute function public.tasks_due_day('keep');

-- The moment to reckon with in the reader's zone: the start of the stored day there, else due_at as it is.
create function public.task_due_at(due_at bigint, due_on date, zone text) returns bigint
language sql stable set search_path = pg_catalog, pg_temp as $$
  select case when due_on is null then due_at
    else (extract(epoch from due_on::timestamp at time zone zone)*1000)::bigint end
$$;
revoke execute on function public.task_due_at(bigint,date,text) from public, anon, authenticated;

-- The functions that save or read due_at learn due_on. Each change is a small exact replacement in the function as
-- it stands, so nothing else in it can move. Text that is not there exactly once stops the whole migration.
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

-- Coach and Capture add a plan. due_on may be left out, as older app code does.
select pg_temp.patch('public.flow_add_plan(jsonb)',
  $q$or item - array['id','title','due_at'] <> '{}'$q$,
  $q$or item - array['id','title','due_at','due_on'] <> '{}'
      or (item ? 'due_on' and public.flow_proposal_day(item,'due_on') is null)$q$,
  $q$insert into public.tasks(id,user_id,title,status,priority,due_at,created_at$q$,
  $q$insert into public.tasks(id,user_id,title,status,priority,due_at,due_on,created_at$q$,
  $q$'todo','medium',(item->>'due_at')::bigint,stamp$q$,
  $q$'todo','medium',(item->>'due_at')::bigint,(item->>'due_on')::date,stamp$q$,
  $q$and title = item->>'title' and due_at = (item->>'due_at')::bigint for share$q$,
  $q$and title = item->>'title' and due_at = (item->>'due_at')::bigint
        and due_on is not distinct from (item->>'due_on')::date for share$q$);

-- A task with a project or a parent. This one names every column, so it drops an unmentioned day itself.
select pg_temp.patch('public.flow_save_linked(text,uuid,boolean,jsonb)',
  $q$'due_at','completed_at','project_id'$q$,
  $q$'due_at','due_on','completed_at','project_id'$q$,
  $q$    t := jsonb_populate_record(t,p_fields);$q$,
  $q$    if p_fields ? 'due_at' and not p_fields ? 'due_on' and (p_fields->>'due_at')::bigint is distinct from t.due_at
      then t.due_on := null; end if;
    t := jsonb_populate_record(t,p_fields);$q$,
  $q$due_at=t.due_at,$q$,
  $q$due_at=t.due_at,due_on=t.due_on,$q$,
  $q$        due_at,completed_at,project_id$q$,
  $q$        due_at,due_on,completed_at,project_id$q$,
  $q$          t.due_at,t.completed_at$q$,
  $q$          t.due_at,t.due_on,t.completed_at$q$);

-- A card that becomes a task.
select pg_temp.patch('public.flow_proposal_task(uuid,text,uuid,jsonb)',
  $q$'projectId','projectName','parentTaskId','checklist','doOn','taskId'] <> '{}'$q$,
  $q$'projectId','projectName','parentTaskId','checklist','doOn','dueOn','taskId'] <> '{}'
    or (public.flow_proposal_day(p,'dueOn') is not null and p->>'dueAt' is null)$q$,
  $q$    due_at,do_on,project_id$q$,
  $q$    due_at,due_on,do_on,project_id$q$,
  $q$(p->>'dueAt')::bigint,day,project$q$,
  $q$(p->>'dueAt')::bigint,(p->>'dueOn')::date,day,project$q$);

-- A task written in a page. A time in the page itself is an hour. Without one, the page's day is only a day.
select pg_temp.patch('public.flow_pages(uuid,text,jsonb,text)',
  E'\n  due bigint;\n',
  E'\n  due bigint;\n  due_day date;\n',
  $q$(a->>'dueAt')::bigint) end;$q$,
  $q$(a->>'dueAt')::bigint) end;
      due_day := case when due is not null and data->>'scheduledAt' is null then (a->>'dueOn')::date end;$q$,
  $q$insert into public.tasks(user_id,title,status,priority,due_at,completed_at$q$,
  $q$insert into public.tasks(user_id,title,status,priority,due_at,due_on,completed_at$q$,
  $q$'medium',due,$q$,
  $q$'medium',due,due_day,$q$);

-- What Capture compares a new card with.
select pg_temp.patch('public.flow_capture(uuid,text,jsonb)',
  $q$'dueAt',x.due_at)$q$, $q$'dueAt',x.due_at,'dueOn',x.due_on)$q$,
  $q$select id,title,status,do_on,due_at,updated_at$q$, $q$select id,title,status,do_on,due_at,due_on,updated_at$q$);

-- Today, and the morning message: the day in the person's own zone.
select pg_temp.patch('public.flow_today(uuid,text,jsonb)',
  $q$'dueAt',due_at,'timeEstimate'$q$, $q$'dueAt',due_at,'dueOn',due_on,'timeEstimate'$q$,
  $q$public.task_day_bucket(do_on,due_at,d,task_zone)$q$,
  $q$public.task_day_bucket(do_on,public.task_due_at(due_at,due_on,task_zone),d,task_zone)$q$,
  $q$priority,created_at,id,due_at
$q$, $q$priority,created_at,id,public.task_due_at(due_at,due_on,task_zone) as due_at
$q$);
select pg_temp.patch('public.reach_morning(uuid,date,text,bigint)',
  $q$public.task_day_bucket(t.do_on,t.due_at,day,zone)$q$,
  $q$public.task_day_bucket(t.do_on,public.task_due_at(t.due_at,t.due_on,zone),day,zone)$q$);

-- What a connected assistant reads. With a day there is no dueAtMs, so no hour can be read into it.
-- Assistants still save a moment. The triggers above then drop the day.
select pg_temp.patch('public.connect_task(public.tasks)',
  $q$'dueAtMs',t.due_at,$q$,
  $q$'dueAtMs',case when t.due_on is null then t.due_at end,'dueOn',t.due_on,$q$);
select pg_temp.patch('public.connect_mcp(text,text,jsonb)',
  $q$(not a?'dueFrom' or due_at >= $q$,
  $q$(not a?'dueFrom' or public.task_due_at(due_at,due_on,zone) >= $q$,
  $q$(not a?'dueTo' or due_at < $q$,
  $q$(not a?'dueTo' or public.task_due_at(due_at,due_on,zone) < $q$,
  $q$ lim integer; items jsonb;$q$,
  $q$ zone text; lim integer; items jsonb;$q$,
  $q$ lim := coalesce((a->>'limit')::int,50);$q$,
  $q$ lim := coalesce((a->>'limit')::int,50);
 zone := coalesce((select time_zone from public.user_preferences where user_id=u and deleted_at is null),'UTC');$q$,
  $q$and deleted_at is null and due_at >= (a->>'startMs')::bigint
       and due_at < (a->>'endMs')::bigint)$q$,
  $q$and deleted_at is null and case when due_on is not null then due_on=(a->>'date')::date
         else due_at >= (a->>'startMs')::bigint and due_at < (a->>'endMs')::bigint end)$q$);

drop function pg_temp.patch(regprocedure,text[]);
