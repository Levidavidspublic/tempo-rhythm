-- Undo with insforge/undo/saved_records.sql. Retain the first version for Undo.
do $$
declare
  body text := pg_get_functiondef('public.self_save(uuid,jsonb)'::regprocedure);
  original text := $q$values(k,u,'skill',s.id,was,jsonb_build_object('description',s.description,'body',s.body));$q$;
begin
  if strpos(body,original)=0 then raise exception 'Unexpected skill import'; end if;
  execute replace(body,original,$q$values(k,u,'skill',s.id,was,jsonb_build_object('description',s.description,'body',s.body))
      on conflict(import_id,kind,ref) do update set after=excluded.after;$q$);
end $$;

-- The original dashboard migration creates a new, empty table on reapply.
do $$
begin
  if to_regclass('public.saved_dashboards_undo') is not null then
    insert into public.saved_dashboards select * from public.saved_dashboards_undo;
    drop table public.saved_dashboards_undo;
  end if;
end $$;

do $$
declare
  edit record;
  body text;
begin
  for edit in select * from (values
    ('public.flow_dashboards(uuid,text,jsonb)'::regprocedure,
      $old$'undoable',exists($old$,
      $new$'undoable',b.previous is not null and exists($new$),
    ('public.flow_dashboards(uuid,text,jsonb)'::regprocedure,
      $old$'undoable',op='accept'$old$,
      $new$'undoable',op='accept' and d.previous is not null$new$),
    ('public.dashboard_message(text,text,jsonb)'::regprocedure,
      $old$  select * into t from public.mcp_tokens where token_hash=h$old$,
      $new$  -- Lock the gate first, then recheck the token under its row lock.
  perform from public.account_gate g join public.mcp_tokens m on m.user_id=g.user_id
    where m.token_hash=h and m.name like 'A2A:%' and m.deleted_at is null and m.revoked_at is null
    for share of g;
  if not found then return '{"status":401}'; end if;
  select * into t from public.mcp_tokens where token_hash=h$new$)
  ) edits(fn,original,replacement) loop
    body := pg_get_functiondef(edit.fn);
    if length(body)-length(replace(body,edit.original,'')) <> length(edit.original) then
      raise exception 'Unexpected definition of %',edit.fn;
    end if;
    execute replace(body,edit.original,edit.replacement);
  end loop;
end $$;

do $$
declare
  edit record;
  body text;
begin
  for edit in select * from (values
    ('public.access_agent_reset(uuid)'::regprocedure,
      $old$  perform public.access_agent_seed(u);$old$,
      $new$  update public.sources set archived_at=public.access_ms() where user_id=u and archived_at is null;
  perform public.access_agent_seed(u);$new$),
    ('public.flow_access(uuid,text,jsonb)'::regprocedure,
      $old$  if op = 'remove_address' then$old$,
      $new$  if op = 'remove_address' then
    perform pg_advisory_xact_lock(hashtextextended('access.email:'||mail,0));$new$),
    ('public.calendar_guard()'::regprocedure,
      $old$    if new.status<>'planned' then return new; end if;$old$,
      $new$    if new.status<>'planned' then return new; end if;
    if tg_op='UPDATE' and (old.starts_at_ms,old.ends_at_ms,old.deleted_at,old.status)
      is not distinct from (new.starts_at_ms,new.ends_at_ms,new.deleted_at,new.status) then return new; end if;$new$)
  ) edits(fn,original,replacement) loop
    body := pg_get_functiondef(edit.fn);
    if length(body)-length(replace(body,edit.original,'')) <> length(edit.original) then
      raise exception 'Unexpected definition of %',edit.fn;
    end if;
    execute replace(body,edit.original,edit.replacement);
  end loop;
end $$;

do $$
declare
  edit record;
  body text;
begin
  for edit in select * from (values
    ('public.connect_mcp(text,text,jsonb)'::regprocedure,
      $old$   return jsonb_build_object('note',public.connect_note(n));
 elsif op='calendar_list' then$old$,
      $new$   if a->>'body' is not null then
     -- The server codec ignores quoted examples and counts Unicode characters.
     update public.page_tasks p set start_pos=0 where p.user_id=u and p.note_id=n.id;
     update public.page_tasks p set start_pos=x.start_pos,source=x.source
       from (select link->>'id' as block_id,(link->>'start')::int as start_pos,link->>'source' as source
         from jsonb_array_elements(a->'links') link) x
       where p.user_id=u and p.note_id=n.id and p.block_id=x.block_id
         and x.start_pos>0 and substr(n.body,x.start_pos,length(x.source))=x.source;
   end if;
   return jsonb_build_object('note',public.connect_note(n));
 elsif op='calendar_list' then$new$)
  ) edits(fn,original,replacement) loop
    body := pg_get_functiondef(edit.fn);
    if length(body)-length(replace(body,edit.original,'')) <> length(edit.original) then
      raise exception 'Unexpected definition of %',edit.fn;
    end if;
    execute replace(body,edit.original,edit.replacement);
  end loop;
end $$;
