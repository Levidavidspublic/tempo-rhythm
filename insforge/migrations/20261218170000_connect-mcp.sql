-- Server-only entry points. Run in one transaction as project_admin.
create function public.connect_allowed(u uuid) returns boolean language sql stable
set search_path = pg_catalog,pg_temp as $$
 select exists(select from public.account_gate g join auth.users a on a.id=g.user_id
   where g.user_id=u and a.email_verified and g.approval_status='approved'
     and coalesce(g.is_active,true) and g.deleted_at is null)
$$;

create function public.connect_tokens(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path = pg_catalog,pg_temp as $$
declare stamp bigint := floor(extract(epoch from clock_timestamp())*1000);
begin
 perform from public.account_gate where user_id=u for update;
 if not public.connect_allowed(u) then raise insufficient_privilege; end if;
 if op='create' then
   if (select count(*) from public.mcp_tokens where user_id=u and revoked_at is null and deleted_at is null)>=10
     then return '{"full":true}'; end if;
   insert into public.mcp_tokens(user_id,name,prefix,token_hash,created_at,updated_at)
     values(u,a->>'name',a->>'prefix',a->>'hash',stamp,stamp);
 elsif op='revoke' then
   update public.mcp_tokens set revoked_at=stamp,updated_at=stamp
     where user_id=u and id=(a->>'id')::uuid and revoked_at is null and deleted_at is null;
   if not found then raise no_data_found; end if;
 elsif op<>'list' then raise invalid_parameter_value;
 end if;
 return jsonb_build_object('tokens',coalesce((select jsonb_agg(jsonb_build_object(
   'id',id,'name',name,'lastUsed',last_used_at) order by created_at desc)
   from public.mcp_tokens where user_id=u and revoked_at is null and deleted_at is null),'[]'));
end $$;

create function public.connect_task(t public.tasks) returns jsonb language sql immutable
set search_path = pg_catalog,pg_temp as $$
 select jsonb_build_object('id',t.id,'title',t.title,'notes',t.description,'status',t.status,
 'priority',t.priority,'energy',t.energy,'dueAtMs',t.due_at,'completedAtMs',t.completed_at,'updatedAtMs',t.updated_at)
$$;
create function public.connect_note(n public.notes) returns jsonb language sql immutable
set search_path = pg_catalog,pg_temp as $$
 select jsonb_build_object('id',n.id,'title',n.title,'body',n.body,'pinned',n.pinned,'updatedAtMs',n.updated_at)
$$;

create function public.connect_mcp(h text, op text, a jsonb) returns jsonb
language plpgsql set search_path = pg_catalog,pg_temp as $$
declare
 k public.mcp_tokens; u uuid; stamp bigint := floor(extract(epoch from clock_timestamp())*1000);
 t public.tasks; n public.notes; e public.calendar_events; d public.day_plans;
 lim integer; items jsonb; tid uuid; ids uuid[] := '{}';
begin
 select * into k from public.mcp_tokens where token_hash=h and deleted_at is null and revoked_at is null for update;
 if not found then return '{"status":401}'; end if;
 u := k.user_id;
 if not public.connect_allowed(u) then return '{"status":403}'; end if;
 if k.window_start_ms is null or stamp-k.window_start_ms>=60000 then
   k.window_count:=0; k.window_start_ms:=stamp;
 elsif k.window_count>=120 then return '{"status":429}';
 end if;
 update public.mcp_tokens set window_count=k.window_count+1,window_start_ms=k.window_start_ms,
   last_used_at=stamp,updated_at=stamp where id=k.id;
 -- A tool error rolls back that tool only, retaining the rate counter.
 begin
 lim := coalesce((a->>'limit')::int,50);
 if op='auth' then return '{}';
 elsif op='tasks_list' then
   select jsonb_agg(public.connect_task(x)) into items from (
    select * from public.tasks where user_id=u and deleted_at is null and
      case a->>'status' when 'all' then true when 'done' then status='done' else status in ('todo','in_progress') end
      and (not a?'dueFrom' or due_at >= (a->>'dueFrom')::bigint)
      and (not a?'dueTo' or due_at < (a->>'dueTo')::bigint)
    order by updated_at desc,id limit lim) x;
   return jsonb_build_object('tasks',coalesce(items,'[]'));
 elsif op='task_create' then
   insert into public.tasks(user_id,title,description,status,priority,energy,due_at,created_at,updated_at)
   values(u,a->>'title',a->>'notes','todo',coalesce(a->>'priority','medium'),a->>'energy',
      (a->>'dueAtMs')::bigint,stamp,stamp) returning * into t;
   return jsonb_build_object('task',public.connect_task(t));
 elsif op='task_update' then
   update public.tasks set title=coalesce(a->>'title',title),description=coalesce(a->>'notes',description),
     due_at=case when a?'dueAtMs' then (a->>'dueAtMs')::bigint else due_at end,
     status=case a->>'completed' when 'true' then 'done' when 'false' then 'todo' else status end,
     completed_at=case a->>'completed' when 'true' then stamp when 'false' then null else completed_at end,
     updated_at=greatest(stamp,updated_at+1)
     where user_id=u and id=(a->>'taskId')::uuid and deleted_at is null returning * into strict t;
   return jsonb_build_object('task',public.connect_task(t));
 elsif op='notes_list' then
   select jsonb_agg(public.connect_note(x)) into items from (select * from public.notes where user_id=u
     and deleted_at is null and (pinned or (a->>'pinnedOnly')::boolean is not true)
     order by updated_at desc,id limit lim) x;
   return jsonb_build_object('notes',coalesce(items,'[]'));
 elsif op='note_create' then
   insert into public.notes(user_id,title,body,created_at,updated_at) values(u,a->>'title',coalesce(a->>'body',''),stamp,stamp)
     returning * into n;
   return jsonb_build_object('note',public.connect_note(n));
 elsif op='note_update' then
   update public.notes set title=coalesce(a->>'title',title),body=coalesce(a->>'body',body),
     pinned=coalesce((a->>'pinned')::boolean,pinned),updated_at=greatest(stamp,updated_at+1),
     revision=coalesce(revision,0)+1 where user_id=u and id=(a->>'noteId')::uuid and deleted_at is null
     returning * into strict n;
   return jsonb_build_object('note',public.connect_note(n));
 elsif op='calendar_list' then
   select jsonb_agg(jsonb_build_object('id',id,'title',title,'startsAtMs',starts_at_ms) order by starts_at_ms)
     into items from public.calendar_events where user_id=u and deleted_at is null
     and starts_at_ms >= (a->>'fromMs')::bigint and starts_at_ms < (a->>'toMs')::bigint;
   return jsonb_build_object('events',coalesce(items,'[]'));
 elsif op in ('calendar_create','calendar_update') then
   if op='calendar_create' then
     insert into public.calendar_events(user_id,title,starts_at_ms,created_at,updated_at)
       values(u,a->>'title',(a->>'startsAtMs')::bigint,stamp,stamp) returning * into e;
   else
     update public.calendar_events set title=coalesce(a->>'title',title),
       ends_at_ms=ends_at_ms+(coalesce((a->>'startsAtMs')::bigint,starts_at_ms)-starts_at_ms),
       starts_at_ms=coalesce((a->>'startsAtMs')::bigint,starts_at_ms),updated_at=greatest(stamp,updated_at+1)
       where user_id=u and id=(a->>'eventId')::uuid and starts_at_ms is not null and deleted_at is null returning * into strict e;
   end if;
   return jsonb_build_object('event',jsonb_build_object('id',e.id,'title',e.title,'startsAtMs',e.starts_at_ms));
 elsif op='today_plan_get' then
   select * into d from public.day_plans where user_id=u and local_date=(a->>'date')::date and deleted_at is null;
   return jsonb_build_object('date',a->>'date','timezone',a->>'timezone',
     'plan',case when d.id is not null then jsonb_build_object('status',d.status,'intention',d.intention,
       'energy',d.energy,'reflection',d.reflection) end,
     'topTasks',coalesce((select jsonb_agg(public.connect_task(x) order by array_position(d.top_task_ids,x.id))
       from public.tasks x where user_id=u and deleted_at is null and x.id=any(d.top_task_ids)),'[]'),
     'tasksDue',coalesce((select jsonb_agg(public.connect_task(x) order by due_at)
       from public.tasks x where user_id=u and deleted_at is null and due_at >= (a->>'startMs')::bigint
       and due_at < (a->>'endMs')::bigint),'[]'));
 elsif op='brain_dump' then
   if (a->>'accept')::boolean then
     for items in select value from jsonb_array_elements(a->'plan') loop
       insert into public.tasks(user_id,title,priority,status,created_at,updated_at)
        values(u,items->>'title',items->>'priority','todo',stamp,stamp) returning id into tid;
       ids:=array_append(ids,tid);
     end loop;
   end if;
   return jsonb_build_object('plan',a->'plan','accepted',cardinality(ids)>0,'taskIds',ids);
 end if;
 raise invalid_parameter_value;
 exception when no_data_found or data_exception or integrity_constraint_violation then return '{"failed":true}';
 end;
end $$;

revoke execute on function public.connect_allowed(uuid),public.connect_task(public.tasks),public.connect_note(public.notes),
 public.connect_tokens(uuid,text,jsonb),public.connect_mcp(text,text,jsonb) from public,anon,authenticated;
