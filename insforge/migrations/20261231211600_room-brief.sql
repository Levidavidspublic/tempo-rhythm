-- A yes to a change of the room brief and the change itself are one step: both are saved, or neither.
-- And what already waits is not put up a second time, also when two rounds end at the same moment.
-- Additive: the function before this one stays, with its grants, for the undo (insforge/undo/room_brief.sql).
--   approval:     a = {id}  one card of this person, answered or not, with its room and the newest brief.
--   approvals:    with a.briefs, every waiting brief card of a.room as {id, payload}, not only the first hundred.
--   approval_add: with a.seen (ids of the waiting brief cards the caller knows) and a.version (of the brief):
--                 {approval:null, error:'again'} when either has moved on.
--   decide:       with a.brief = {version, purpose?, roles?, decisions?, open_questions?}: the approval of a brief card.
--                 Only the fields that are given are written. With a.rest (the payload that is left), the card keeps
--                 waiting with just that, one revision further.
--                 A yes or a no to a brief card names the a.revision the person saw (the first is 1, and none means 1).
--                 {ok:false, error:'changed'} when the card is another one by now.
--                 {ok:false, error:'no_room' | 'already_decided'} or {ok:false, conflict:true, brief}, and the card still waits.
alter function public.room(uuid,text,jsonb) rename to room_before_brief;

create function public.room(u uuid,op text,a jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare
  card public.room_approvals;
  rid uuid;
  written jsonb;
  revision integer;
begin
  if u is null or not public.connect_allowed(u) then raise insufficient_privilege; end if;
  if op='approval' then
    return coalesce((select jsonb_build_object('approval',to_jsonb(c)-'user_id',
        'room',(select to_jsonb(r)-'user_id' from public.rooms r where r.user_id=u and r.id=c.room_id),
        'brief',(select to_jsonb(b)-'user_id' from public.room_briefs b where b.user_id=u and b.room_id=c.room_id))
      from public.room_approvals c where c.user_id=u and c.id=(a->>'id')::uuid),
      '{"approval":null,"room":null,"brief":null}');
  end if;

  if op='approvals' and a ? 'briefs' then
    return jsonb_build_object('approvals',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'payload',c.payload)
      order by c.created_at,c.id) from public.room_approvals c where c.user_id=u and c.room_id=(a->>'room')::uuid
      and c.status='pending' and c.payload ? 'briefSuggestion'),'[]'));
  end if;

  if op='approval_add' and a ? 'seen' then
    rid := (a->>'room')::uuid;
    perform 1 from public.rooms where user_id=u and id=rid and archived_at is null for no key update;
    if not found then return '{"approval":null,"error":"no_room"}'; end if;
    if exists(select from public.room_approvals p where p.user_id=u and p.room_id=rid and p.status='pending'
         and p.payload ? 'briefSuggestion' and not a->'seen' ? p.id::text)
       or not exists(select from public.room_briefs b where b.user_id=u and b.room_id=rid
         and b.version=(a->>'version')::int) then
      return '{"approval":null,"error":"again"}';
    end if;
    insert into public.room_approvals(user_id,room_id,reason,payload)
      values(u,rid,a->>'reason',a->'payload') returning * into card;
    return jsonb_build_object('approval',to_jsonb(card)-'user_id');
  end if;

  if op='decide' and not a ? 'brief' then
    select coalesce((payload->>'revision')::int,1) into revision from public.room_approvals
      where user_id=u and id=(a->>'id')::uuid and status='pending' and payload ? 'briefSuggestion' for update;
    if found and revision<>coalesce((a->>'revision')::int,1) then return '{"ok":false,"error":"changed"}'; end if;
  end if;

  if op='decide' and a ? 'brief' then
    if a->>'decision' is distinct from 'approved' then raise invalid_parameter_value; end if;
    select room_id into rid from public.room_approvals where user_id=u and id=(a->>'id')::uuid;
    perform 1 from public.rooms where user_id=u and id=rid and archived_at is null for no key update;
    if not found then return '{"ok":false,"error":"no_room"}'; end if;
    select coalesce((payload->>'revision')::int,1) into revision from public.room_approvals
      where user_id=u and id=(a->>'id')::uuid and status='pending' and payload ? 'briefSuggestion' for update;
    if not found then return '{"ok":false,"error":"already_decided"}'; end if;
    if revision<>coalesce((a->>'revision')::int,1) then return '{"ok":false,"error":"changed"}'; end if;
    if a->'brief' ?| array['purpose','roles','decisions','open_questions'] then
      written := public.room_before_brief(u,'brief_put',a->'brief'||jsonb_build_object('room',rid));
      if written->>'ok' is distinct from 'true' then return written; end if;
    elsif not exists(select from public.room_briefs b where b.user_id=u and b.room_id=rid
        and b.version=(a#>>'{brief,version}')::int) then
      return jsonb_build_object('ok',false,'conflict',true,'brief',(select to_jsonb(b)-'user_id'
        from public.room_briefs b where b.user_id=u and b.room_id=rid));
    end if;
    if a ? 'rest' then
      if not a->'rest' ? 'briefSuggestion' then raise invalid_parameter_value; end if;
      update public.room_approvals set payload=a->'rest'||jsonb_build_object('revision',revision+1)
        where user_id=u and id=(a->>'id')::uuid returning * into card;
      return jsonb_build_object('ok',true,'approval',to_jsonb(card)-'user_id');
    end if;
    return public.room_before_brief(u,'decide',a-'brief');
  end if;
  return public.room_before_brief(u,op,a);
end $$;
revoke execute on function public.room(uuid,text,jsonb) from public,anon,authenticated;
