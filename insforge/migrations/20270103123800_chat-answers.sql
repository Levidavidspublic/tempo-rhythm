do $$
begin
  if to_regprocedure('public.chat_before_answers(uuid,text,jsonb)') is null then
    alter function public.chat_thread(uuid,text,jsonb) rename to chat_before_answers;
  end if;
end $$;

create or replace function public.chat_thread(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare
  result jsonb;
  saved public.messages;
  token uuid;
  cid uuid;
  stamp bigint;
  lease bigint := 660000;
  claimed boolean := false;
  req public.chat_requests;
begin
  if op is distinct from 'begin' and op is distinct from 'finish' then
    return public.chat_before_answers(u,op,a);
  end if;
  result := public.chat_before_answers(u,op,a);
  if u is null or result->>'id' is null then return result; end if;
  token := (a->>'turn')::uuid;
  cid := (result->>'id')::uuid;
  stamp := floor(extract(epoch from clock_timestamp())*1000);
  if op='begin' and result->>'answer' is null and token is not null then
    select * into req from public.chat_requests
      where user_id=u and conversation_id=cid and request_key=token::text and deleted_at is null;
    if not found then
      begin
        insert into public.chat_requests(
          user_id,conversation_id,request_key,payload_digest,sequence,status,
          agent_prompt_message_id,generation_epoch,created_at,updated_at,generation_lease_expires_at_ms)
        values(
          u,cid,token::text,encode(sha256(convert_to(coalesce(a->>'user',''),'UTF8')),'hex'),
          pg_backend_pid(),'running',coalesce(result->>'question',token::text),1,stamp,stamp,stamp+lease);
        claimed := true;
      exception when unique_violation then
        select * into req from public.chat_requests
          where user_id=u and conversation_id=cid and request_key=token::text and deleted_at is null;
      end;
    end if;
    if not claimed and req.id is not null then
      if req.status='completed' then
        result := public.chat_before_answers(u,'begin',a);
      elsif req.sequence=pg_backend_pid() and req.status='running'
        and coalesce(req.generation_lease_expires_at_ms,0) >= stamp then
        claimed := true;
      elsif req.status='running' and coalesce(req.generation_lease_expires_at_ms,0) < stamp then
        update public.chat_requests set status='running', sequence=pg_backend_pid(),
          generation_epoch=generation_epoch+1, updated_at=stamp,
          generation_lease_expires_at_ms=stamp+lease
          where id=req.id and user_id=u and status='running'
            and coalesce(generation_lease_expires_at_ms,0) < stamp
          returning * into req;
        if found then claimed := true; end if;
      end if;
    end if;
    if result->>'answer' is null then
      result := result || jsonb_build_object('claimed', claimed);
    end if;
  end if;
  if op='finish' and token is not null then
    update public.chat_requests set status='completed', updated_at=stamp,
      agent_result_message_id=coalesce((
        select id::text from public.messages
          where user_id=u and conversation_id=cid and coach_turn=token
            and role='assistant' and deleted_at is null), agent_result_message_id)
      where user_id=u and conversation_id=cid and request_key=token::text and deleted_at is null;
  end if;
  if a->>'answers'='true' and result->>'answer' is not null then
    select * into saved from public.messages
      where user_id=u and conversation_id=cid and coach_turn=token
        and role='assistant' and deleted_at is null;
    if found then
      if op='finish' and result->>'replayed'='false' then
        update public.messages set sources=a->'sources', artifact=a->'artifact'
          where id=saved.id and user_id=u;
        select * into saved from public.messages where id=saved.id and user_id=u;
      end if;
      result := result || jsonb_build_object(
        'answerId',saved.id,'vote',saved.answer_vote,'sources',saved.sources,'artifact',saved.artifact);
    end if;
  end if;
  return result;
end $$;

revoke execute on function public.chat_thread(uuid,text,jsonb) from public,anon,authenticated;
revoke execute on function public.chat_before_answers(uuid,text,jsonb) from public,anon,authenticated;

create or replace function public.part_answers(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare
  m public.messages;
  result jsonb;
  cid uuid;
  question text;
begin
  if u is null then raise insufficient_privilege; end if;
  if op='save' then
    result := public.chat_thread(u,'save',a);
    cid := (result->>'id')::uuid;
    if cid is null then return result; end if;
    update public.messages set sources=a->'sources', artifact=a->'artifact'
      where user_id=u and conversation_id=cid and role='assistant'
        and xmin=pg_current_xact_id()::text::xid and content=a->>'assistant'
      returning id into strict m.id;
    return result || jsonb_build_object('answerId',m.id);
  elsif op='list' then
    return jsonb_build_object('extras',coalesce((select jsonb_agg(x) from (
      select b.id,b.artifact,b.sources,b.answer_vote as vote
      from public.messages b join public.conversations c on c.id=b.conversation_id
      where c.user_id=u and b.user_id=u and c.id=(a->>'id')::uuid and c.deleted_at is null
        and b.role='assistant' and b.deleted_at is null
      order by b.created_at desc,b.id desc limit 200) x),'[]'::jsonb));
  end if;
  select b.* into m from public.messages b join public.conversations c on c.id=b.conversation_id
    where c.user_id=u and b.user_id=u and b.id=(a->>'id')::uuid and c.deleted_at is null
      and b.role='assistant' and b.deleted_at is null;
  if not found then return '{"ok":false}'; end if;
  if op='vote' then
    update public.messages set answer_vote=nullif((a->>'vote')::smallint,0),answer_reason=a->>'reason'
      where user_id=u and id=m.id and deleted_at is null;
    return jsonb_build_object('ok',found);
  elsif op='sources' then
    if m.coach_turn is not null then
      select content into question from public.messages
        where user_id=u and conversation_id=m.conversation_id and role='user'
          and deleted_at is null and coach_turn=m.coach_turn limit 1;
    else
      select content into question from public.messages
        where user_id=u and conversation_id=m.conversation_id and role='user'
          and deleted_at is null and created_at=m.created_at-1 limit 1;
    end if;
    return jsonb_build_object('ok',true,'question',question,'chat',m.conversation_id,'sources',
      coalesce((select jsonb_agg(chip || jsonb_build_object('date',coalesce(s.created_at,c.created_at),
        'url',(select l.url from public.source_links l where l.user_id=u and l.source_id=s.id limit 1)))
        from jsonb_array_elements(nullif(m.sources,'null')) chip
        left join public.sources s on s.user_id=u and s.id::text=chip->>'id' and chip->>'kind' in ('file','link')
        left join public.conversations c on c.user_id=u and c.id::text=chip->>'id' and c.deleted_at is null
          and chip->>'kind'='chat'),'[]'::jsonb));
  end if;
  raise invalid_parameter_value;
end $$;

revoke all on function public.part_answers(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.part_answers(uuid,text,jsonb) to project_admin;
