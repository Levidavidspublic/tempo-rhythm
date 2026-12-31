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
alter table public.chat_requests drop column claim;
