\set ON_ERROR_STOP on
begin;
select set_config('test.a', :'owner_id', true), set_config('test.b', :'other_id', true) \gset
update auth.users set email_verified=true where id in (:'owner_id',:'other_id');
update public.account_gate set approval_status='approved',is_active=true where user_id in (:'owner_id',:'other_id');
set local role project_admin;
do $$
declare
 a uuid:=current_setting('test.a')::uuid;
 b uuid:=current_setting('test.b')::uuid;
 room uuid:=gen_random_uuid();
 task uuid;
 gone uuid;
 client uuid;
 link uuid:=gen_random_uuid();
 r jsonb;
 clean jsonb;
begin
 if has_function_privilege('anon','public.part_agentroom(uuid,text,jsonb)','execute') or
    has_function_privilege('authenticated','public.part_agentroom(uuid,text,jsonb)','execute') then raise exception 'open'; end if;
 clean:=public.part_agentroom(b,'read','{}');
 insert into public.rooms(id,user_id,title) values(room,a,'Garden');
 insert into public.room_agents(user_id,room_id,handle,display_name,kind,connection_ref) values
   (a,room,'moss','Moss','builtin',null),(a,room,'fern','Fern','webhook','PRIVATE-REFERENCE');
 insert into public.room_messages(user_id,room_id,sender_kind,sender_handle,body) values(a,room,'agent','fern','Hello');
 insert into public.tasks(user_id,title,status,priority,created_at,updated_at) values(a,'Water herbs','todo','medium',1,1) returning id into task;
 insert into public.tasks(user_id,title,status,priority,created_at,updated_at,deleted_at) values(a,'Removed','todo','medium',1,1,2) returning id into gone;
 insert into public.oauth_clients(issuer,redirect_uri,client_id,key_version,token_endpoint_auth_method,
   authorization_endpoint,token_endpoint,code_challenge_s256,created_at,updated_at)
   values('https://agentroom.invalid','https://agentroom.invalid/back','x',1,'none','https://agentroom.invalid/a','https://agentroom.invalid/t',true,1,1)
   returning id into client;
 insert into public.connections(id,user_id,provider,status,mcp_url,issuer,client_row_id,connected_at,created_at,updated_at)
   values(link,a,'executor','connected','https://agentroom.invalid/PRIVATE-ADDRESS','https://agentroom.invalid',client,5,5,5);
 insert into public.connect_jobs(user_id,task_id,connection_id,path,input,state,result,request_id,updated_at) values
   (a,task,link,'tools.mail.read','{"q":"Water herbs"}','done','Older',null,now()-interval '2 days'),
   (a,task,link,'tools.mail.read','{"q":"Water herbs"}','done','Newest',null,now()-interval '1 day'),
   (a,task,link,'tools.mail.read','{"q":"Water herbs"}','needs you','Send it?','PRIVATE-REQUEST',now()),
   (a,task,link,'tools.slow.read','{}','running',null,null,now()-interval '11 minutes'),
   (a,task,link,'tools.quick.read','{}','running',null,null,now()),
   (a,gone,link,'tools.gone.read','{}','done','Removed',null,now());
 r:=public.part_agentroom(a,'read','{}');
 if r#>>'{connection,status}' is distinct from 'connected' or r#>>'{connection,since}' is distinct from '5' then raise exception 'connection %',r; end if;
 if jsonb_path_query_first(r,'$.rooms[*] ? (@.handle=="fern")')->>'outside' is distinct from 'true'
   or jsonb_path_query_first(r,'$.rooms[*] ? (@.handle=="fern")')->>'seen' is null
   or jsonb_path_query_first(r,'$.rooms[*] ? (@.handle=="moss")')->>'outside' is distinct from 'false'
   or jsonb_path_query_first(r,'$.rooms[*] ? (@.handle=="moss")')->>'seen' is not null then raise exception 'rooms %',r; end if;
 if jsonb_path_query_first(r,'$.calls[*] ? (@.path=="tools.mail.read" && @.state=="done")')->>'result' is distinct from 'Newest'
   or jsonb_path_query_first(r,'$.calls[*] ? (@.state=="needs you")')->>'total' is distinct from '1' then raise exception 'latest %',r; end if;
 if jsonb_path_query_first(r,'$.calls[*] ? (@.path=="tools.slow.read")')->>'state' is distinct from 'unknown'
   or jsonb_path_query_first(r,'$.calls[*] ? (@.path=="tools.quick.read")')->>'state' is distinct from 'running' then raise exception 'late %',r; end if;
 if r::text like '%Removed%' then raise exception 'removed task'; end if;
 if r::text like '%PRIVATE%' or r::text like '%agentroom.invalid%' then raise exception 'secret'; end if;
 -- A second person, with the same functions at the same moment, sees no row of the first.
 if public.part_agentroom(b,'read','{}') is distinct from clean then raise exception 'other person'; end if;
 -- Work together, only looked at. The day's money, a late job and the job that waits for it stay as they are.
 r:=public.part_agentroom(a,'crew','{}');
 if r is distinct from '{"open":0,"tasks":[],"agents":[],"events":[]}' or exists(select from public.crew_people where uid=a) then raise exception 'first look %',r; end if;
 insert into public.crew_people(uid,cap,reserved,day) values(a,500,70,current_date-1),(b,0,0,null);
 insert into public.crew_agents(uid,id,name,kind,digest,delegate) values(a,link,'Reader','outside','PRIVATE-DIGEST',false),(a,room,'Gone','outside',null,false),
   (b,task,'Other','outside','PRIVATE-OTHER',false);
 insert into public.crew_tasks(uid,id,parent,worker,path,brief,state,due,answer,nonce) values
   (a,gone,null,link,array[link],'{"goal":"Waits","file":"PRIVATE-FILE"}','waiting',now()+interval '1 day',null,null),
   (a,client,gone,link,array[link],'{"goal":"Late"}','working',now()-interval '1 minute',null,'PRIVATE-NONCE'),
   (a,room,null,link,array[link],'{"goal":"Open"}','working','infinity',null,null),
   (a,task,null,link,array[link],'{"goal":"Ready"}','completed',now()-interval '1 day','Seven',null),
   (b,link,null,task,array[task],'{"goal":"Of b"}','working','infinity',null,null);
 insert into public.crew_events(uid,actor,action,task,detail) values(a,link,'finish',task,'{"x":"PRIVATE-DETAIL"}'),(b,task,'finish',link,'{}');
 select jsonb_build_array((select jsonb_agg(p order by uid) from public.crew_people p),(select jsonb_agg(g order by id) from public.crew_agents g),
   (select jsonb_agg(t order by id) from public.crew_tasks t),(select jsonb_agg(e order by seq) from public.crew_events e)) into clean;
 r:=public.part_agentroom(a,'crew','{}');
 if clean is distinct from (select jsonb_build_array((select jsonb_agg(p order by uid) from public.crew_people p),(select jsonb_agg(g order by id) from public.crew_agents g),
   (select jsonb_agg(t order by id) from public.crew_tasks t),(select jsonb_agg(e order by seq) from public.crew_events e))) then raise exception 'a read wrote'; end if;
 if (select provolatile from pg_catalog.pg_proc where oid='public.part_agentroom(uuid,text,jsonb)'::regprocedure)<>'s' then raise exception 'may write'; end if;
 if r->>'open' is distinct from '1' or jsonb_array_length(r->'agents')<>1 or r#>>'{agents,0,name}' is distinct from 'Reader'
   or r#>>'{tasks,0,brief,goal}' is distinct from 'Open' or jsonb_array_length(r->'tasks')<>4 or r#>>'{events,0,actor}' is distinct from link::text
   or (select count(*) from jsonb_array_elements(r->'tasks') t where t->>'state'='failed' and t#>>'{brief,goal}' in ('Late','Waits'))<>2
   or jsonb_path_query_first(r,'$.tasks[*] ? (@.state=="completed")')->>'answer' is distinct from 'Seven' then raise exception 'board %',r; end if;
 if r::text like '%PRIVATE%' or r::text like '%Of b%' or r::text like '%Other%' then raise exception 'too much %',r; end if;
 r:=public.part_agentroom(b,'crew','{}');
 if r->>'open' is distinct from '1' or r#>>'{tasks,0,brief,goal}' is distinct from 'Of b' or r::text like '%Reader%' then raise exception 'board of b %',r; end if;
 -- More open jobs than are shown: the number says so.
 insert into public.crew_tasks(uid,worker,path,brief,state,due) select b,task,array[task],'{}','working','infinity' from generate_series(1,100);
 r:=public.part_agentroom(b,'crew','{}');
 if r->>'open' is distinct from '101' or jsonb_array_length(r->'tasks')<>100 then raise exception 'cut'; end if;
 if public.part_agentroom(a,'write','{}')->>'error' is distinct from 'validation' then raise exception 'operation'; end if;
 update public.account_gate set is_active=false where user_id=a;
 if public.part_agentroom(a,'read','{}') is distinct from '{"error":"approval"}' or public.part_agentroom(a,'crew','{}') is distinct from '{"error":"approval"}' then raise exception 'inactive'; end if;
 update public.account_gate set is_active=true where user_id=a;
 begin
   perform public.part_agentroom(null,'read','{}');
   raise exception 'nobody';
 exception when insufficient_privilege then null;
 end;
end $$;
-- The same account and the same rows, now marked as an agent: only itself.
insert into public.agent_accounts(user_id,password_hash,seen_at,created_at,updated_at)
 values(:'owner_id','scrypt$1$1$1$a$a',7,1,1) on conflict(user_id) do update set seen_at=7;
do $$ begin
 if public.part_agentroom(current_setting('test.a')::uuid,'crew','{}') is distinct from '{"self":{"seen":7}}' then raise exception 'agent account crew'; end if;
 if public.part_agentroom(current_setting('test.a')::uuid,'read','{}') is distinct from '{"self":{"seen":7}}'
   then raise exception 'agent account %',public.part_agentroom(current_setting('test.a')::uuid,'read','{}'); end if;
end $$;
rollback;
