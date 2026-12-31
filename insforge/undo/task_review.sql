-- Preserve grants and prior day handling. Fail if the installed definitions have drifted.
do $patch$
declare
  body text := pg_get_functiondef('public.flow_add_plan(jsonb)'::regprocedure);
  before_text text;
  after_text text;
begin
  for before_text, after_text in values
    ($q$or item - array['id','title','due_at','due_on','time_estimate','project_id','do_on'] <> '{}'
      or (item ? 'do_on' and (item ? 'due_on' or public.flow_proposal_day(item,'do_on') is null))
      or (item ? 'time_estimate' and (jsonb_typeof(item->'time_estimate') <> 'number'
        or item->>'time_estimate' !~ '^[1-9][0-9]{0,3}$' or (item->>'time_estimate')::numeric > 1440))
      or (item ? 'project_id' and (jsonb_typeof(item->'project_id') <> 'string'
        or (item->>'project_id')::uuid::text <> item->>'project_id'))$q$,
     $q$or item - array['id','title','due_at','due_on'] <> '{}'$q$),
    ($q$if item ? 'project_id' then
      perform from public.notes where user_id=owner_id and id=(item->>'project_id')::uuid
        and page_type='project' and deleted_at is null for share;
      if not found then raise no_data_found; end if;
    end if;
    insert into public.tasks(id,user_id,title,status,priority,due_at,due_on,do_on,time_estimate,project_id,project_name,created_at$q$,
     $q$insert into public.tasks(id,user_id,title,status,priority,due_at,due_on,created_at$q$),
    ($q$(item->>'due_on')::date,(item->>'do_on')::date,
        (item->>'time_estimate')::bigint,item->>'project_id',
        (select title from public.notes where user_id=owner_id and id=(item->>'project_id')::uuid),stamp,stamp,digest$q$,
     $q$(item->>'due_on')::date,stamp,stamp,digest$q$),
    ($q$'medium',case when not item ? 'do_on' then (item->>'due_at')::bigint end,$q$,
     $q$'medium',(item->>'due_at')::bigint,$q$),
    ($q$and time_estimate is not distinct from (item->>'time_estimate')::bigint
        and project_id is not distinct from (item->>'project_id')
        and title = item->>'title' and case when item ? 'do_on' then do_on=(item->>'do_on')::date and due_at is null and due_on is null$q$,
     $q$and title = item->>'title' and case$q$)
  loop
    if strpos(body,before_text)=0 then raise exception 'Unexpected task review definition'; end if;
    body := replace(body,before_text,after_text);
  end loop;
  execute body;
end $patch$;
-- Retire once per saved chat reply, before inserting any siblings. A failed
-- batch rolls back this change too. Other proposal sources keep their queues.
do $patch$
declare
  body text := pg_get_functiondef('public.flow_proposal(uuid,text,jsonb)'::regprocedure);
  before_text text;
  after_text text;
begin
  for before_text, after_text in values
    ($q$if op = 'propose' then
    if a->'replaceChat' = 'true'::jsonb and a #>> '{from,area}' = 'coach' and a #>> '{from,id}' is not null then
      perform pg_advisory_xact_lock(hashtextextended(u::text || (a #>> '{from,id}'),0));
      update public.flow_proposals set status='rejected', updated_at=stamp
        where user_id=u and from_area='coach' and from_id=a #>> '{from,id}' and status='pending';
      if a->'items' = '[]'::jsonb then return '{"proposals":[]}'::jsonb; end if;
    end if;$q$,
     $q$if op = 'propose' then$q$)
  loop
    if strpos(body,before_text)=0 then raise exception 'Unexpected task review definition'; end if;
    body := replace(body,before_text,after_text);
  end loop;
  execute body;
end $patch$;
