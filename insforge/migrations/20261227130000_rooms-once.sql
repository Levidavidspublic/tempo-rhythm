-- Keep the original operation (and its grants) intact for the undo.
alter function public.room(uuid,text,jsonb) rename to room_before_once;
alter table public.room_messages add column request_id uuid;
create unique index room_one_send on public.room_messages(user_id,room_id,request_id)
  where request_id is not null;
-- One entry per open turn. A null deadline means an accepted webhook.
-- Before the first tracked call a legacy callback can still omit its ID.
alter table public.room_agents add column turns jsonb;
update public.room_agents set turns=jsonb_build_object(id::text,
  case when kind<>'webhook' then clock_timestamp()+interval '55 seconds' end)
  where status='working' and deleted_at is null;

create function public.room(u uuid,op text,a jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare
  rid uuid;
  tid text := (a->>'turn_id')::uuid::text;
  t record;
  req uuid;
  receipt public.room_messages;
  result jsonb;
  stopped text[] := '{}';
  wanted text[];
  lease constant interval := interval '55 seconds'; -- allow for the screen's two-second poll
begin
  if u is null or not public.connect_allowed(u) then raise insufficient_privilege; end if;
  if op not in ('get','post','set_status','approval_add','heartbeat','stop','remove_agent') then
    return public.room_before_once(u,op,a);
  end if;
  rid := coalesce(a->>'room',a->>'id')::uuid;
  -- Snapshot Stop before blocking so a later question survives the wait.
  if op='stop' then
    select array_agg(k) into wanted from public.room_agents g, jsonb_object_keys(g.turns) k
      where g.user_id=u and g.room_id=rid and g.deleted_at is null
        and (a->>'handle' is null or g.handle=a->>'handle') and (tid is null or k=tid);
  end if;
  -- Same order as flow_rooms: agents first, then room. Allow concurrent FK checks.
  perform 1 from public.room_agents where user_id=u and room_id=rid and deleted_at is null
    order by id for update;
  perform 1 from public.rooms where user_id=u and id=rid
    and (op='get' or archived_at is null) for no key update;
  if not found then
    if op='stop' then return '{"turns":[]}'; end if;
    if op='heartbeat' then return '{"ok":false}'; end if;
    return public.room_before_once(u,op,a);
  end if;

  -- A turn ends once. Keep the agent working until the last one ends.
  for t in select g.id,g.handle,e.key,e.value::timestamptz<=clock_timestamp() as expired
    from public.room_agents g, jsonb_each_text(g.turns) e
    where g.user_id=u and g.room_id=rid and g.deleted_at is null
  loop
    if t.expired or t.key=any(wanted) then
      update public.room_agents set turns=turns-t.key, updated_at=clock_timestamp(),
        status=case when turns-t.key<>'{}' then 'working' when t.expired then 'offline' else 'idle' end
        where user_id=u and id=t.id and turns ? t.key;
      if t.expired then
        insert into public.room_messages(user_id,room_id,sender_kind,verb,body)
          values(u,rid,'system','report','@'||t.handle||' did not answer. You can ask again.');
      else
        stopped := array_append(stopped,t.key);
      end if;
    end if;
  end loop;
  -- Removal may be seen by a heartbeat before an answer reaches us.
  -- Tell the room here, once, even when the worker never returns.
  if op='remove_agent' then
    update public.room_agents set turns='{}',status='idle'
      where user_id=u and room_id=rid and deleted_at is null and handle=a->>'handle' and turns<>'{}';
    if found then
      perform public.room_before_once(u,'post',jsonb_build_object('room',rid,'sender_kind','system',
        'verb','report','body','@'||(a->>'handle')||' was removed before it answered.'));
    end if;
    return public.room_before_once(u,op,a);
  end if;
  if op='get' then return public.room_before_once(u,op,a); end if;
  if op='stop' then
    if cardinality(stopped)>0 then
      perform public.room_before_once(u,'post',jsonb_build_object('room',rid,'sender_kind','system',
        'verb','report','body',coalesce('Stopped @'||(a->>'handle')||'.','Stopped.')));
    end if;
    return jsonb_build_object('turns',stopped);
  end if;

  if op='post' and a->>'sender_kind'='human' and a->>'request_id' is not null then
    req := (a->>'request_id')::uuid;
    select * into receipt from public.room_messages
      where user_id=u and room_id=rid and request_id=req;
    if found then
      if receipt.body is distinct from a->>'body' or receipt.verb<>coalesce(a->>'verb','chat')
        or receipt.task_id is distinct from (a->>'task_id')::uuid then
        return '{"error":"request_conflict"}';
      end if;
      return jsonb_build_object('message',to_jsonb(receipt)-'user_id','replayed',true);
    end if;
    result := public.room_before_once(u,op,a);
    update public.room_messages set request_id=req
      where user_id=u and room_id=rid and id=(result#>>'{message,id}')::uuid returning * into receipt;
    -- Publish working with the message so even an immediate retry sees what to poll.
    update public.room_agents g set status='working',updated_at=clock_timestamp(),
      turns=coalesce(g.turns,'{}')||jsonb_build_object(x.value,clock_timestamp()+lease)
      from jsonb_each_text(a->'turns') x
      where g.user_id=u and g.room_id=rid and g.id=x.key::uuid and g.deleted_at is null;
    return jsonb_build_object('message',to_jsonb(receipt)-'user_id');
  end if;

  if op='heartbeat' then
    update public.room_agents set turns=turns||jsonb_build_object(tid,clock_timestamp()+lease)
      where user_id=u and room_id=rid and deleted_at is null and handle=a->>'handle'
        and turns->>tid is not null;
    return jsonb_build_object('ok',found);
  elsif op='set_status' and a->>'status'='working' then
    update public.room_agents set status='working',updated_at=clock_timestamp(),
      turns=coalesce(turns,'{}')||jsonb_build_object(coalesce(tid,id::text),
        case when kind<>'webhook' or (tid is not null and a->>'phase' is distinct from 'callback')
          then clock_timestamp()+lease end)
      where user_id=u and room_id=rid and deleted_at is null and handle=a->>'handle'
        and (a->>'agent_id' is null or id=(a->>'agent_id')::uuid)
        and (a->>'phase' is distinct from 'callback' or (kind='webhook' and turns ? tid))
      returning jsonb_build_object('ok',true,'agent',to_jsonb(room_agents)-'user_id'-'deleted_at') into result;
    return coalesce(result,'{"ok":false}');
  elsif tid is not null then
    -- Commit the answer and retire just its turn in the same transaction.
    update public.room_agents set turns=turns-tid,updated_at=clock_timestamp(),
      status=case when turns-tid='{}' then coalesce(a->>'status','idle') else 'working' end
      where user_id=u and room_id=rid and deleted_at is null and handle=a->>'handle'
        and turns ? tid and (a->>'phase' is distinct from 'callback' or kind='webhook')
        and (a->>'sender_kind' is distinct from 'agent' or handle=a->>'sender_handle');
    if not found then
      -- A claimed job has a real result even after Stop, expiry or removal.
      if a->>'phase'='job' then
        return public.room_before_once(u,op,a||'{"sender_kind":"system","sender_handle":null}');
      end if;
      return '{"ok":false,"error":"stopped"}';
    end if;
    if op='set_status' then return '{"ok":true}'; end if;
  elsif op='set_status' and a->>'from_status'='waiting' then
    -- A decline that raced a new turn must not clear the newer working status.
    update public.room_agents set status='idle',updated_at=clock_timestamp()
      where user_id=u and room_id=rid and deleted_at is null and handle=a->>'handle' and status='waiting';
    return jsonb_build_object('ok',found);
  elsif op='set_status' or a->>'phase'='callback' then
    -- Untagged status updates belong to the pre-upgrade turn only.
    update public.room_agents set turns=turns-id::text,status=a->>'status',updated_at=clock_timestamp()
      where user_id=u and room_id=rid and deleted_at is null and handle=a->>'handle'
        and (turns is null or turns-id::text='{}' and (turns ? id::text or op='set_status'))
        and (a->>'phase' is distinct from 'callback' or kind='webhook');
    if not found then return '{"ok":false,"error":"stopped"}'; end if;
    if op='set_status' then return '{"ok":true}'; end if;
  end if;
  return public.room_before_once(u,op,a);
end $$;
revoke execute on function public.room(uuid,text,jsonb) from public,anon,authenticated;
