-- Tasks and links that were made stay. The entry points go back to what they were.
-- A yes that had not reached its agent waits again, because nobody else would go on with it.
update public.room_approvals set status='pending',decided_at=null where status='approved' and turn_id is not null;
do $$
declare
  edit record;
  body text;
begin
  for edit in select * from (values
    ('public.room_before_brief(uuid,text,jsonb)'::regprocedure,
      $old$    update public.room_agents set turns=turns||jsonb_build_object(tid,clock_timestamp()+lease)
      where user_id=u and room_id=rid and deleted_at is null and handle=a->>'handle'
        and turns->>tid is not null;
    return jsonb_build_object('ok',found);
$old$,
      $new$    if a ? 'start' then
      -- One worker takes the turn. It may ask twice, and it may follow one that gave up before it asked the agent.
      update public.room_agents set turns=turns||jsonb_build_object(tid,clock_timestamp()+lease),
        owners=owners||jsonb_build_object(tid,jsonb_build_object('by',a->>'worker'))
        where user_id=u and room_id=rid and deleted_at is null and handle=a->>'handle' and turns->>tid is not null
          and owners->tid->>'asked' is null
          and (owners->tid->>'by' is null or owners->tid->>'by' in (a->>'worker',a->>'from'));
      return jsonb_build_object('ok',found);
    elsif a ? 'release' then
      -- A yes whose agent was not asked: its turn ends and its card waits again.
      update public.room_agents set turns=turns-tid,owners=owners-tid,updated_at=clock_timestamp(),
        status=case when turns-tid='{}' then a->>'release' else 'working' end
        where user_id=u and room_id=rid and deleted_at is null and handle=a->>'handle' and turns ? tid
          and owners->tid->>'asked' is null and coalesce(owners->tid->>'by',a->>'worker')=a->>'worker'
          and exists(select from public.room_approvals where user_id=u and room_id=rid and turn_id=tid::uuid);
      if not found then return '{"ok":false}'; end if;
      update public.room_approvals set status='pending',decided_at=null,turn_id=null
        where user_id=u and room_id=rid and turn_id=tid::uuid;
      return '{"ok":true}';
    end if;
    update public.room_agents set turns=turns||jsonb_build_object(tid,clock_timestamp()+lease),
      owners=case when a->>'worker' is null then owners
        else owners||jsonb_build_object(tid,jsonb_build_object('by',a->>'worker','asked',true)) end
      where user_id=u and room_id=rid and deleted_at is null and handle=a->>'handle'
        and turns->>tid is not null and owners->tid->>'by' is not distinct from a->>'worker';
    if not found then return '{"ok":false}'; end if;
    if a->>'worker' is not null then
      update public.room_approvals set turn_id=null where user_id=u and room_id=rid and turn_id=tid::uuid;
    end if;
    return '{"ok":true}';
$new$),
    ('public.room_before_brief(uuid,text,jsonb)'::regprocedure,
      $old$      return '{"ok":false,"error":"stopped"}';
    end if;
    if op='set_status' then return '{"ok":true}'; end if;
  elsif op='set_status' and a->>'from_status'='waiting' then
$old$,
      $new$      return '{"ok":false,"error":"stopped"}';
    end if;
    update public.room_approvals set turn_id=null where user_id=u and room_id=rid and turn_id=tid::uuid;
    if op='set_status' then return '{"ok":true}'; end if;
  elsif op='set_status' and a->>'from_status'='waiting' then
$new$),
    ('public.room_before_brief(uuid,text,jsonb)'::regprocedure,
      $old$        and turns ? tid and (a->>'phase' is distinct from 'callback' or kind='webhook')
$old$,
      $new$        and turns ? tid and (a->>'phase' is distinct from 'callback' or kind='webhook')
        and (a->>'phase' is not distinct from 'callback' or coalesce(owners->tid->>'by',a->>'worker') is not distinct from a->>'worker')
$new$),
    ('public.room_before_brief(uuid,text,jsonb)'::regprocedure,
      $old$    update public.room_agents set turns=turns-tid,updated_at=clock_timestamp(),
$old$,
      $new$    update public.room_agents set turns=turns-tid,owners=owners-tid,updated_at=clock_timestamp(),
$new$),
    ('public.room_before_brief(uuid,text,jsonb)'::regprocedure,
      $old$    return coalesce(result,'{"ok":false}');
$old$,
      $new$    if result is not null and a->>'worker' is not null then
      update public.room_approvals set turn_id=null where user_id=u and room_id=rid and turn_id=tid::uuid;
    end if;
    return coalesce(result,'{"ok":false}');
$new$),
    ('public.room_before_brief(uuid,text,jsonb)'::regprocedure,
      $old$          then clock_timestamp()+lease end)
      where user_id=u and room_id=rid and deleted_at is null and handle=a->>'handle'
$old$,
      $new$          then clock_timestamp()+lease end),
      owners=case when tid is null or a->>'worker' is null then owners
        else owners||jsonb_build_object(tid,jsonb_build_object('by',a->>'worker','asked',true)) end
      where user_id=u and room_id=rid and deleted_at is null and handle=a->>'handle'
        and coalesce(owners->tid->>'by'=a->>'worker',true)
$new$),
    ('public.pages_task_changed()'::regprocedure,
      $old$  replacement := E'```json tempo\n' || payload::text || E'\n```' || coalesce(substring(link.source from E'(\r?\n)$'),'');
$old$,
      $new$  replacement := '```json tempo' || parts[1] || payload::text || parts[1] || '```' || coalesce(parts[4],'');
$new$),
    ('public.pages_task_changed()'::regprocedure,
      $old$  payload := substring(link.source from '(?s)^[^\n]*\n(.*)\n```')::jsonb;
$old$,
      $new$  -- The lines of a block may end in LF, CRLF or CR. What is written back ends as it did.
  parts := regexp_match(link.source,'^[^\r\n]*(\r\n|\r|\n)(.*)(\r\n|\r|\n)```[\t ]*(\r\n|\r|\n)?$');
  payload := parts[2]::jsonb;
$new$),
    ('public.pages_task_changed()'::regprocedure,
      $old$  body_text text;
$old$,
      $new$  body_text text;
  parts text[];
$new$),
    ('public.room_before_brief(uuid,text,jsonb)'::regprocedure,
      $old$    return jsonb_build_object('message',to_jsonb(receipt)-'user_id');
$old$,
      $new$    -- What needs a yes first gets its card together with the message, so a retry never finds one without the other.
    with made as (insert into public.room_approvals(user_id,room_id,message_id,reason,payload)
      select u,rid,receipt.id,c->>'reason',c->'payload' from jsonb_array_elements(a->'cards') c returning *)
      select coalesce(jsonb_agg(to_jsonb(made)-'user_id'),'[]') into result from made;
    return jsonb_build_object('message',to_jsonb(receipt)-'user_id','cards',result);
$new$),
    ('public.room_before_brief(uuid,text,jsonb)'::regprocedure,
      $old$      turns=coalesce(g.turns,'{}')||jsonb_build_object(x.value,clock_timestamp()+lease)
$old$,
      $new$      turns=coalesce(g.turns,'{}')||jsonb_build_object(x.value,clock_timestamp()+lease),
      owners=g.owners||jsonb_build_object(x.value,null)
$new$),
    ('public.room_before_brief(uuid,text,jsonb)'::regprocedure,
      $old$set turns=turns-t.key, updated_at=clock_timestamp(),$old$,
      $new$set turns=turns-t.key, owners=owners-t.key, updated_at=clock_timestamp(),$new$),
    ('public.room_before_brief(uuid,text,jsonb)'::regprocedure,
      $old$  if op not in ('get','post',$old$,
      $new$  if op in ('get','approvals') then perform public.room_cards_back(u); end if;
  if op='decide' and a ? 'turn' then return public.room_yes(u,a); end if;
  if op not in ('get','post',$new$),
    ('public.connect_needs_you(uuid,jsonb)'::regprocedure,
      $old$ return jsonb_build_object('jobs',coalesce($old$,
      $new$ if a ? 'id' then
   return jsonb_build_object('job',(select jsonb_build_object('id',j.id,'state',j.state)
     from public.connect_jobs j where j.user_id=u and j.id=(a->>'id')::uuid));
 end if;
 return jsonb_build_object('jobs',coalesce($new$),
    ('public.flow_proposal_page(uuid,text,uuid,jsonb)'::regprocedure,
      $old$    revision=coalesce(revision,0)+1,updated_at=greatest(updated_at+1,stamp) where user_id=u and id=note;
$old$,
      $new$    revision=coalesce(revision,0)+1,updated_at=greatest(updated_at+1,stamp) where user_id=u and id=note;
  perform public.move_note_tasks(u,note,case op when 'undo' then p->>'before' else p->>'after' end);
$new$),
    ('public.connect_mcp(text,text,jsonb)'::regprocedure,
      $old$   update public.notes set title=coalesce(a->>'title',title),body=coalesce(a->>'body',body),$old$,
      $new$   perform public.connect_note_tasks(u,(a->>'noteId')::uuid,a,false);
   update public.notes set title=coalesce(a->>'title',title),body=coalesce(a->>'body',body),$new$),
    ('public.connect_mcp(text,text,jsonb)'::regprocedure,
      $old$     returning * into n;
   return jsonb_build_object('note',public.connect_note(n));$old$,
      $new$     returning * into n;
   perform public.connect_note_tasks(u,n.id,a,true);
   return jsonb_build_object('note',public.connect_note(n));$new$)
  ) edits(fn,replacement,original) loop
    body := pg_get_functiondef(edit.fn);
    if length(body)-length(replace(body,edit.original,'')) <> length(edit.original) then
      raise exception 'Unexpected definition of %',edit.fn;
    end if;
    execute replace(body,edit.original,edit.replacement);
  end loop;
end $$;
drop function public.room_cards_back(uuid);
drop function public.room_yes(uuid,jsonb);
drop function public.move_note_tasks(uuid,uuid,text);
drop function public.connect_note_tasks(uuid,uuid,jsonb,boolean);
drop function public.live_task_blocks(text);
alter table public.room_approvals drop column turn_id;
alter table public.room_agents drop column owners;
