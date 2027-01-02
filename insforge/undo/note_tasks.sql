-- Tasks and links that were made stay. The entry points go back to what they were.
-- pages_task_changed stays as it is now: see the step.
-- Nobody begins a turn from here on, in the order in which the room functions lock.
lock table public.room_agents, public.room_messages, public.room_approvals in access exclusive mode;
-- A yes that had not reached its agent waits again, because nobody else would go on with it.
update public.room_approvals set status='pending',decided_at=null where status='approved' and turn_id is not null and not turn_asked;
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
      -- One worker takes the turn. It may say so twice, but not after it went on to ask. Another one can follow it only
      -- by its name in from: a server names a worker that gave up and is known to have asked nobody.
      update public.room_agents set turns=turns||jsonb_build_object(tid,clock_timestamp()+lease),
        owners=owners||jsonb_build_object(tid,jsonb_build_object('by',a->>'worker'))
        where user_id=u and room_id=rid and deleted_at is null and handle=a->>'handle' and turns->>tid is not null
          and a->>'worker' is not null and (owners->tid->>'by' is null or owners->tid->>'by'=a->>'from'
            or (owners->tid->>'by'=a->>'worker' and owners->tid->>'asked' is null));
      if not found then return '{"ok":false}'; end if;
      perform public.room_turn_went(u,rid,tid,null);
      return '{"ok":true}';
    elsif a ? 'release' then
      -- Nobody was asked: the turn of this yes ends, and the card waits again. Once it is asked, a yes is never given back.
      update public.room_agents set turns=turns-tid,owners=owners-tid,updated_at=clock_timestamp(),
        status=case when turns-tid='{}' then a->>'release' else 'working' end
        where user_id=u and room_id=rid and deleted_at is null and handle=a->>'handle' and turns ? tid
          and coalesce(owners->tid->>'by',a->>'worker')=a->>'worker' and owners->tid->>'asked' is null
          and exists(select from public.room_approvals where user_id=u and room_id=rid and turn_id=tid::uuid and not turn_asked);
      if not found then return '{"ok":false}'; end if;
      perform public.room_turn_went(u,rid,tid,'notice');
      return '{"ok":true}';
    end if;
    update public.room_agents set turns=turns||jsonb_build_object(tid,clock_timestamp()+lease),
      owners=case when a->>'worker' is null then owners
        else owners||jsonb_build_object(tid,jsonb_build_object('by',a->>'worker','asked',true)) end
      where user_id=u and room_id=rid and deleted_at is null and handle=a->>'handle'
        and turns->>tid is not null and owners->tid->>'by' is not distinct from a->>'worker';
    if not found then return '{"ok":false}'; end if;
    if a->>'worker' is not null then perform public.room_turn_went(u,rid,tid,'asked'); end if;
    return '{"ok":true}';
$new$),
    ('public.room_before_brief(uuid,text,jsonb)'::regprocedure,
      $old$  return public.room_before_once(u,op,a);
end $old$,
      $new$  result := public.room_before_once(u,op,a);
  if tid is not null then
    -- A turn ends only together with what was saved for it. Else nothing happened, and its worker can still say so.
    if result->>'message' is null and result->>'approval' is null then raise no_data_found; end if;
    perform public.room_turn_went(u,rid,tid,case when op='approval_add' or a->>'sender_kind'='agent' then 'answered' else 'notice' end);
  end if;
  return result;
end $new$),
    ('public.room_before_brief(uuid,text,jsonb)'::regprocedure,
      $old$        and turns ? tid and (a->>'phase' is distinct from 'callback' or kind='webhook')
$old$,
      $new$        and turns ? tid and (a->>'phase' is distinct from 'callback' or kind='webhook')
        and (a->>'phase' is not distinct from 'callback' or owners->tid->>'by' is not distinct from a->>'worker'
          or (owners->tid->>'by' is null and op='post' and a->>'sender_kind'='system'))
$new$),
    ('public.room_before_brief(uuid,text,jsonb)'::regprocedure,
      $old$    update public.room_agents set turns=turns-tid,updated_at=clock_timestamp(),
$old$,
      $new$    update public.room_agents set turns=turns-tid,owners=owners-tid,updated_at=clock_timestamp(),
$new$),
    ('public.room_before_brief(uuid,text,jsonb)'::regprocedure,
      $old$          then clock_timestamp()+lease end)
      where user_id=u and room_id=rid and deleted_at is null and handle=a->>'handle'
$old$,
      $new$          then clock_timestamp()+lease end),
      owners=case when tid is null or a->>'worker' is null then owners
        else owners||jsonb_build_object(tid,jsonb_build_object('by',a->>'worker','asked',true)) end
      where user_id=u and room_id=rid and deleted_at is null and handle=a->>'handle'
        and (tid is null or turns is null or not turns ? tid or owners->tid->>'by' is not distinct from a->>'worker')
$new$),
    ('public.room_before_brief(uuid,text,jsonb)'::regprocedure,
      $old$    return jsonb_build_object('message',to_jsonb(receipt)-'user_id');
$old$,
      $new$    -- What needs a yes first gets its card together with the message, so a retry never finds one without the other.
    -- An agent that left in the meantime has no turn. That is said with the message, so the send is never left open.
    insert into public.room_messages(user_id,room_id,sender_kind,verb,body)
      select u,rid,'system','report','@'||g.handle||' was removed before it answered.'
      from jsonb_each_text(a->'turns') x join public.room_agents g on g.id=x.key::uuid and g.user_id=u and g.room_id=rid
      where g.deleted_at is not null;
    update public.room_messages set turns=(select jsonb_object_agg(x.value,case when g.deleted_at is not null then 'notice' end)
      from jsonb_each_text(a->'turns') x left join public.room_agents g on g.id=x.key::uuid and g.user_id=u and g.room_id=rid)
      where id=receipt.id;
    with made as (insert into public.room_approvals(user_id,room_id,message_id,reason,payload)
      select u,rid,receipt.id,c->>'reason',c->'payload' from jsonb_array_elements(a->'cards') c returning *)
      select coalesce(jsonb_agg(to_jsonb(made)-'user_id'),'[]') into result from made;
    return jsonb_build_object('message',to_jsonb(receipt)-'user_id'-'turns','cards',result);
$new$),
    ('public.room_before_brief(uuid,text,jsonb)'::regprocedure,
      $old$      return jsonb_build_object('message',to_jsonb(receipt)-'user_id','replayed',true);
$old$,
      $new$      return jsonb_build_object('message',to_jsonb(receipt)-'user_id'-'turns','replayed',true)
        ||case when receipt.turns is null then '{}' else jsonb_build_object('turns',receipt.turns) end;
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
      $old$    update public.room_agents set turns='{}',status='idle'
$old$,
      $new$    perform public.room_turn_went(u,rid,k,'notice') from public.room_agents g, jsonb_object_keys(g.turns) k
      where g.user_id=u and g.room_id=rid and g.deleted_at is null and g.handle=a->>'handle';
    update public.room_agents set turns='{}',owners='{}',status='idle'
$new$),
    ('public.room_before_brief(uuid,text,jsonb)'::regprocedure,
      $old$e.value::timestamptz<=clock_timestamp() as expired
$old$,
      $new$e.value::timestamptz<=clock_timestamp()
      -- What the person ends now, by Stop or by removing the agent, is not told as run out.
      and e.key<>all(coalesce(wanted,'{}')) and not (op='remove_agent' and g.handle=a->>'handle') as expired
$new$),
    ('public.room_before_brief(uuid,text,jsonb)'::regprocedure,
      $old$    if t.expired or t.key=any(wanted) then
$old$,
      $new$    if t.expired or t.key=any(wanted) then
      perform public.room_turn_went(u,rid,t.key,case when t.expired then 'expired' else 'stopped' end);
$new$),
    ('public.room_before_brief(uuid,text,jsonb)'::regprocedure,
      $old$        and (a->>'handle' is null or g.handle=a->>'handle') and (tid is null or k=tid);
$old$,
      $new$        and (a->>'handle' is null or g.handle=a->>'handle') and (tid is null or k=tid)
        and (a->'turns' is null or a->'turns' ? k);
$new$),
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
drop function public.capture_breakdown(uuid,text,jsonb);
drop function public.room_cards_back(uuid);
drop function public.room_yes(uuid,jsonb);
drop function public.room_turn_went(uuid,uuid,text,text);
drop function public.move_note_tasks(uuid,uuid,text);
drop function public.connect_note_tasks(uuid,uuid,jsonb,boolean);
drop function public.live_task_blocks(text);
alter table public.room_approvals drop column turn_id, drop column turn_asked;
alter table public.room_messages drop column turns;
alter table public.room_agents drop column owners;
