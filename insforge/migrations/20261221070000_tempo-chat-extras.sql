-- OpenUI saved with the chat (Tempo prototype P11). Additive only: one new function, no table change.
-- Undo: insforge/undo/tempo_chat_extras.sql
-- Needs 20261221030000_tempo-chat-meta.sql (messages.artifact, messages.sources) and
-- 20261221035000_tempo-chat-history.sql (chat_thread) first.
-- chat_extras(u, op, a), service role only, scoped to the user id the server passes as u:
--   set:  a = {id, artifact?, sources?}  puts an OpenUI artifact ({kind:'openui', program, fallback})
--         and the answer's source chips on the newest assistant answer of this user's chat.
--         Returns {ok, message_id}. Another user's chat, or a chat with no answer, gives ok=false.
--   list: a = {id}  {extras: [{id, artifact, sources}]} for the answers of this user's chat that have
--         an artifact or chips, oldest first (newest 200).
-- Nothing is ever deleted here.
create or replace function public.chat_extras(u uuid,op text,a jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare
 cid uuid;
 mid public.messages.id%type;
 art jsonb := a->'artifact';
 src jsonb := a->'sources';
begin
 if u is null then raise insufficient_privilege; end if;
 if a->>'id' is not null then
   select id into cid from public.conversations
     where user_id=u and id=(a->>'id')::uuid and deleted_at is null;
 end if;
 if op='set' then
   if art is not null and jsonb_typeof(art)='null' then art := null; end if;
   if src is not null and jsonb_typeof(src)='null' then src := null; end if;
   if art is not null and (jsonb_typeof(art)<>'object' or art->>'kind' is distinct from 'openui'
       or coalesce(length(art->>'program'),0) not between 1 and 6000 or length(art::text) > 20000) then
     raise invalid_parameter_value;
   end if;
   if src is not null and (jsonb_typeof(src)<>'array' or jsonb_array_length(src) > 8
       or length(src::text) > 8000) then
     raise invalid_parameter_value;
   end if;
   if cid is null then return jsonb_build_object('ok',false); end if;
   select id into mid from public.messages
     where user_id=u and conversation_id=cid and role='assistant' and deleted_at is null
     order by created_at desc,id desc limit 1;
   if mid is null then return jsonb_build_object('ok',false); end if;
   update public.messages set artifact=art, sources=src where id=mid and user_id=u;
   return jsonb_build_object('ok',true,'message_id',mid);
 elsif op='list' then
   if cid is null then return jsonb_build_object('extras','[]'::jsonb); end if;
   return jsonb_build_object('extras',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,
     'artifact',m.artifact,'sources',m.sources) order by m.created_at,m.id)
     from (select * from public.messages
       where user_id=u and conversation_id=cid and deleted_at is null and role='assistant'
         and (artifact is not null or sources is not null)
       order by created_at desc,id desc limit 200) m),'[]'::jsonb));
 end if;
 raise invalid_parameter_value;
end $$;
revoke execute on function public.chat_extras(uuid,text,jsonb) from public,anon,authenticated;
