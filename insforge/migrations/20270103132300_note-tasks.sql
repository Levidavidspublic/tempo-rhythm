-- Undo with insforge/undo/note_tasks.sql.
-- A task block that comes in through an assistant gets its task in the same transaction, as in the editor.
-- The page writer takes the locks, finds the task of each block and refreshes every position in the new text.
create function public.connect_note_tasks(u uuid, nid uuid, a jsonb, fresh boolean) returns void
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  n public.notes;
  items jsonb;
begin
  if a#>'{links,0,block}' is null then return; end if;
  -- Same order as the page writer: the owner, then the tasks, then the note.
  perform pg_advisory_xact_lock(hashtextextended(u::text, 127));
  perform t.id from public.tasks t join public.page_tasks p on p.task_id=t.id
    where t.user_id=u and (p.note_id=nid or
      (p.start_pos=0 and p.block_id in (select link->>'id' from jsonb_array_elements(a->'links') link)))
    order by t.id for update of t;
  select * into strict n from public.notes where user_id=u and id=nid and deleted_at is null for update;
  select jsonb_agg(link || jsonb_build_object('existing',not fresh and strpos(n.body,link->>'id')>0) order by place)
    into items from jsonb_array_elements(a->'links') with ordinality as entries(link,place);
  if public.flow_pages(u,'save_tasks',jsonb_build_object('noteId',nid,'title',coalesce(a->>'title',n.title),
      'body',a->>'body','tasks',items),n.body)->>'saved' is distinct from 'true' then raise no_data_found; end if;
end $$;
revoke execute on function public.connect_note_tasks(uuid,uuid,jsonb,boolean) from public, anon, authenticated;

-- A suggestion for a page replaces its text as well. Each linked block keeps its task and gets its new place.
-- A block that is gone, was changed or stands there twice waits at zero, and the next page save links it by its ID.
create function public.move_note_tasks(u uuid, nid uuid, new_body text) returns void
language sql set search_path = pg_catalog, pg_temp as $$
  update public.page_tasks p set start_pos=case
      when length(new_body)-length(replace(new_body,p.source,''))=length(p.source) then strpos(new_body,p.source)
      else 0 end
    where p.user_id=u and p.note_id=nid
$$;
revoke execute on function public.move_note_tasks(uuid,uuid,text) from public, anon, authenticated;

-- A turn that a send reserved stays listed here until one worker starts it. A retry can then ask that agent.
alter table public.room_agents add column unstarted jsonb not null default '{}';

do $$
declare
  edit record;
  body text;
begin
  for edit in select * from (values
    ('public.connect_mcp(text,text,jsonb)'::regprocedure,
      $old$     returning * into n;
   return jsonb_build_object('note',public.connect_note(n));$old$,
      $new$     returning * into n;
   perform public.connect_note_tasks(u,n.id,a,true);
   return jsonb_build_object('note',public.connect_note(n));$new$),
    ('public.connect_mcp(text,text,jsonb)'::regprocedure,
      $old$   update public.notes set title=coalesce(a->>'title',title),body=coalesce(a->>'body',body),$old$,
      $new$   perform public.connect_note_tasks(u,(a->>'noteId')::uuid,a,false);
   update public.notes set title=coalesce(a->>'title',title),body=coalesce(a->>'body',body),$new$),
    ('public.room_before_brief(uuid,text,jsonb)'::regprocedure,
      $old$      turns=coalesce(g.turns,'{}')||jsonb_build_object(x.value,clock_timestamp()+lease)
      from$old$,
      $new$      turns=coalesce(g.turns,'{}')||jsonb_build_object(x.value,clock_timestamp()+lease),
      unstarted=(select coalesce(jsonb_object_agg(k,true),'{}') from jsonb_object_keys(g.unstarted) k
        where g.turns ? k)||jsonb_build_object(x.value,true)
      from$new$),
    ('public.room_before_brief(uuid,text,jsonb)'::regprocedure,
      $old$set turns=turns||jsonb_build_object(tid,clock_timestamp()+lease)
      where user_id=u and room_id=rid and deleted_at is null and handle=a->>'handle'
        and turns->>tid is not null;$old$,
      $new$set turns=turns||jsonb_build_object(tid,clock_timestamp()+lease),unstarted=unstarted-tid
      where user_id=u and room_id=rid and deleted_at is null and handle=a->>'handle'
        and turns->>tid is not null and (a->'start' is null or unstarted ? tid);$new$),
    ('public.flow_proposal_page(uuid,text,uuid,jsonb)'::regprocedure,
      $old$    revision=coalesce(revision,0)+1,updated_at=greatest(updated_at+1,stamp) where user_id=u and id=note;
$old$,
      $new$    revision=coalesce(revision,0)+1,updated_at=greatest(updated_at+1,stamp) where user_id=u and id=note;
  perform public.move_note_tasks(u,note,case op when 'undo' then p->>'before' else p->>'after' end);
$new$)
  ) edits(fn,original,replacement) loop
    body := pg_get_functiondef(edit.fn);
    if length(body)-length(replace(body,edit.original,'')) <> length(edit.original) then
      raise exception 'Unexpected definition of %',edit.fn;
    end if;
    execute replace(body,edit.original,edit.replacement);
  end loop;
end $$;
