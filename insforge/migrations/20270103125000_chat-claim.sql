-- A chat turn is answered by one request at a time. Each request brings a random claim number of its own.
-- Database connections are shared, so their number cannot say who holds a turn.
alter table public.chat_requests add column claim uuid;

create or replace function public.chat_thread(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare
  result jsonb;
  saved public.messages;
  token uuid := (a->>'turn')::uuid;
  mine uuid := (a->>'claim')::uuid;
  cid uuid;
  stamp bigint := floor(extract(epoch from clock_timestamp())*1000);
  lease bigint := least(greatest(coalesce((a->>'lease')::numeric,660000),1000),660000);
  holder public.chat_requests;
begin
  if op='release' then
    -- Only the holder gives a turn back, and never one that has an answer.
    if u is null or token is null or mine is null then raise insufficient_privilege; end if;
    update public.chat_requests set status='failed',claim=null,generation_lease_expires_at_ms=null,
      updated_at=greatest(updated_at,stamp)
      where user_id=u and request_key=token::text and claim=mine and status='running';
    return jsonb_build_object('released',found);
  elsif op='waiting' then
    -- Whoever waits asks here. It writes nothing.
    if u is null or token is null then raise insufficient_privilege; end if;
    return jsonb_build_object('waiting',exists(select from public.chat_requests
      where user_id=u and request_key=token::text and status='running'
        and claim is distinct from mine and coalesce(generation_lease_expires_at_ms,0)>=stamp));
  end if;
  result := public.chat_before_answers(u,op,a);
  if (op is distinct from 'begin' and op is distinct from 'finish')
    or u is null or result->>'id' is null then return result; end if;
  cid := (result->>'id')::uuid;
  -- The step below holds a lock on this turn until the transaction ends, so two requests never decide at once.
  if op='begin' and result->>'answer' is null and mine is not null then
    select * into holder from public.chat_requests
      where user_id=u and conversation_id=cid and request_key=token::text for update;
    if not found then
      insert into public.chat_requests(
        user_id,conversation_id,request_key,payload_digest,sequence,status,claim,
        agent_prompt_message_id,generation_epoch,created_at,updated_at,generation_lease_expires_at_ms)
      values(
        u,cid,token::text,encode(sha256(convert_to(a->>'user','UTF8')),'hex'),0,'running',mine,
        result->>'question',1,stamp,stamp,stamp+lease);
      result := result || '{"claimed":true}';
    elsif holder.status='running' and holder.claim is distinct from mine
      and coalesce(holder.generation_lease_expires_at_ms,0)>=stamp then
      result := result || '{"claimed":false}';
    else
      update public.chat_requests set status='running',claim=mine,generation_epoch=generation_epoch+1,
        updated_at=greatest(updated_at,stamp),generation_lease_expires_at_ms=stamp+lease
        where id=holder.id;
      result := result || '{"claimed":true}';
    end if;
  end if;
  if op='finish' and result->>'answer' is not null then
    update public.chat_requests set status='completed',claim=null,generation_lease_expires_at_ms=null,
      updated_at=greatest(updated_at,stamp),
      agent_result_message_id=coalesce((
        select id::text from public.messages
          where user_id=u and conversation_id=cid and coach_turn=token
            and role='assistant' and deleted_at is null), agent_result_message_id)
      where user_id=u and conversation_id=cid and request_key=token::text and status<>'completed';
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
