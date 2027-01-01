-- Universal chat history (Tempo prototype P06). Additive only: one new function, no table change.
-- Undo: insforge/undo/tempo_chat_history.sql
-- Service role only. Every op is scoped to the user id the server passes as u.
-- list:      a = {archived}     the user's chats (never deleted ones), archived or not, newest first, up to 200.
-- search:    a = {q, archived}  the same, only chats whose title or message text holds q (any case).
-- open:      a = {id}           one chat of this user with its user and assistant turns, oldest first (newest 200).
-- save:      a = {id?, title, user, assistant, model, intensity, provider, byok}
--            creates the chat when id is null, then adds the two turns. Saving to an archived chat brings it back.
-- archive / unarchive: a = {id} sets or clears archived_at. Nothing is ever deleted here.
create function public.chat_thread(u uuid,op text,a jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare
 c public.conversations;
 cid uuid;
 q text;
 want_archived boolean := coalesce((a->>'archived')::boolean,false);
 now_ms bigint := floor(extract(epoch from clock_timestamp())*1000)::bigint;
begin
 if u is null then raise insufficient_privilege; end if;
 if op in ('list','search') then
   q := nullif(btrim(coalesce(a->>'q','')),'');
   if op='search' and q is null then return jsonb_build_object('chats','[]'::jsonb); end if;
   if q is not null then
     q := '%'||replace(replace(replace(lower(left(q,200)),'\','\\'),'%','\%'),'_','\_')||'%';
   end if;
   return jsonb_build_object('chats',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'title',x.title,
     'updated_at',x.updated_at,'archived_at',x.archived_at) order by x.updated_at desc,x.id)
     from (select cv.id,cv.title,cv.updated_at,cv.archived_at from public.conversations cv
       where cv.user_id=u and cv.deleted_at is null
         and (cv.archived_at is not null)=want_archived
         and (q is null or lower(cv.title) like q escape '\' or exists(select 1 from public.messages m
           where m.user_id=u and m.conversation_id=cv.id and m.deleted_at is null
             and lower(coalesce(m.content,'')) like q escape '\'))
       order by cv.updated_at desc,cv.id limit 200) x),'[]'::jsonb));
 elsif op='open' then
   select * into c from public.conversations where user_id=u and id=(a->>'id')::uuid and deleted_at is null;
   if c.id is null then return jsonb_build_object('chat',null); end if;
   return jsonb_build_object('chat',jsonb_build_object('id',c.id,'title',c.title,'updated_at',c.updated_at,
     'archived_at',c.archived_at,'messages',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'role',m.role,
       'content',m.content,'model',m.model_used,'intensity',m.intensity,'byok',coalesce(m.byok,false),
       'created_at',m.created_at) order by m.created_at,m.role desc,m.id)
     from (select * from public.messages where user_id=u and conversation_id=c.id and deleted_at is null
       and role in ('user','assistant') order by created_at desc,id desc limit 200) m),'[]'::jsonb)));
 elsif op='save' then
   if coalesce(length(a->>'user'),0) not between 1 and 8000
     or coalesce(length(a->>'assistant'),0) not between 1 and 40000 then
     raise invalid_parameter_value;
   end if;
   if a->>'id' is null then
     insert into public.conversations(user_id,title,technique,created_at,updated_at)
     values(u,left(coalesce(nullif(btrim(a->>'title'),''),'New Conversation'),80),'universal',now_ms,now_ms)
     returning id into cid;
   else
     select id into cid from public.conversations where user_id=u and id=(a->>'id')::uuid and deleted_at is null;
     if cid is null then return jsonb_build_object('id',null); end if;
   end if;
   insert into public.messages(user_id,conversation_id,role,content,created_at,updated_at)
   values(u,cid,'user',a->>'user',now_ms,now_ms);
   insert into public.messages(user_id,conversation_id,role,content,model_used,intensity,provider,byok,created_at,updated_at)
   values(u,cid,'assistant',a->>'assistant',left(a->>'model',200),a->>'intensity',left(a->>'provider',60),
     coalesce((a->>'byok')::boolean,false),now_ms+1,now_ms+1);
   update public.conversations set updated_at=now_ms+1,archived_at=null where user_id=u and id=cid;
   return jsonb_build_object('id',cid);
 elsif op in ('archive','unarchive') then
   update public.conversations set archived_at=case when op='archive' then now_ms else null end
     where user_id=u and id=(a->>'id')::uuid and deleted_at is null;
   return jsonb_build_object('ok',found);
 end if;
 raise invalid_parameter_value;
end $$;
revoke execute on function public.chat_thread(uuid,text,jsonb) from public,anon,authenticated;
