\set ON_ERROR_STOP on
begin;
set local role project_admin;
select set_config('test.a', :'owner_id', true), set_config('test.b', :'other_id', true) \gset
do $$
declare u uuid:=current_setting('test.a'); b uuid:=current_setting('test.b');
 a jsonb:=jsonb_build_object('job','chat','id',gen_random_uuid(),'provider','custom','model','sample','version',1);
begin
 perform public.ai_key(u,'add',a||'{"base_url":"https://example.org","label":"Example","models":["sample"],"sealed":"invented","hint":"demo"}');
 assert public.answer_settings(b,'choose',a)->>'stale'='true';
 assert public.answer_settings(u,'choose',a)#>>'{choices,chat,provider}'='custom';
 assert public.answer_settings(b,'list','{}')->'choices'='{}'::jsonb;
 assert public.answer_settings(u,'catalog',a||'{"models":["sample"]}') -> 'fresh' ? (a->>'id');
 perform public.ai_key(u,'remove',a);
 assert public.answer_settings(u,'list','{}')#>>'{choices,chat,provider}'='missing';
 assert public.answer_settings(u,'choose','{"job":"chat","model":"deep"}')#>>'{choices,chat,provider}'='tempo';
 insert into public.harness_runs(id,user_id,goal,plan,status,pause_reason,created_at,updated_at)
  values((a->>'id')::uuid,u,'Example','[{"action":"order","text":"Put the steps in order"}]','paused','Your key: Busy',1,1);
 assert public.answer_settings(b,'resume_tempo',a)->>'error'='stale';
 assert public.answer_settings(u,'resume_tempo',a)#>>'{run,status}'='running';
 update public.harness_runs set lease=(a->>'id')::uuid where id=(a->>'id')::uuid;
 a:=a||jsonb_build_object('lease',a->>'id');
 assert public.answer_settings(u,'claim_choice',a)#>>'{choices,agents,provider}'='tempo';
 assert public.answer_settings(u,'claim_choice',a)#>>'{choices,agents,provider}' is null;
 assert not has_function_privilege('authenticated','public.answer_settings(uuid,text,jsonb)','execute');
end $$;
rollback;

begin;
update auth.users set email_verified=true where id=:'owner_id';
set local role project_admin;
select set_config('test.a', :'owner_id', true), set_config('test.b', :'other_id', true) \gset
do $$
declare
 u uuid:=current_setting('test.a'); b uuid:=current_setting('test.b');
 k uuid:=gen_random_uuid(); cid uuid; rid uuid; jid uuid; card uuid;
 src jsonb:=jsonb_build_object('provider','custom','model','sample','label','Another address · sample · Studio',
    'key',jsonb_build_object('id',k,'version',1,'label','Studio'));
begin
 update public.account_gate set approval_status='approved' where user_id=u;
 perform public.ai_key(u,'add',jsonb_build_object('id',k)||'{"provider":"custom","base_url":"https://example.org","label":"Studio","models":["sample"],"sealed":"invented","hint":"demo"}');
 assert public.answer_settings(u,'resolve',src->'key')#>>'{key,label}'='Studio';
 cid:=(public.answer_write(u,'chat_thread','save','{"user":"Hi","assistant":"Hello","model":"sample","intensity":"fast","provider":"custom","byok":true}',src)->>'id')::uuid;
 rid:=(public.room(u,'create','{"title":"Studio"}')#>>'{room,id}')::uuid;
 perform public.room(u,'add_agent',jsonb_build_object('room',rid,'handle','writer','kind','builtin','display_name','Writer'));
 perform public.answer_write(u,'room','post',jsonb_build_object('room',rid,'sender_kind','agent','sender_handle','writer','body','Hello'),src);
 card:=(public.answer_write(u,'flow_proposal','propose','{"from":{"area":"capture","id":null},"items":[{"kind":"task","title":"Walk","payload":{"title":"Walk"},"confidence":1}]}',src)#>>'{proposals,0,id}')::uuid;
 jid:=(public.answer_write(u,'flow_jobs','start','{"goal":"Garden","plan":[{"action":"order","text":"Put the steps in order"}]}',src)#>>'{run,id}')::uuid;
 perform public.ai_key(u,'remove',src->'key');
 assert public.answer_settings(u,'history',jsonb_build_object('id',cid))->'sources' @> jsonb_build_object(
   (select id from public.messages where conversation_id=cid and role='assistant'),src);
 assert public.answer_settings(b,'history',jsonb_build_object('id',cid))->'sources'='{}'::jsonb;
 assert public.room(u,'get',jsonb_build_object('room',rid))#>'{messages,0,answer_source}'=src;
 assert public.flow_proposal(u,'list','{"from":{"area":"capture"}}')->'proposals' @> jsonb_build_array(jsonb_build_object('id',card,'answeredBy',src->>'label'));
 assert public.flow_jobs(u,'get',jsonb_build_object('id',jid))#>'{run,answers,plan}'=src;
 update public.harness_runs set status='running',lease=k where id=jid;
 perform public.answer_write(u,'flow_jobs','_save',jsonb_build_object('id',jid,'lease',k,'result','Buy soil'),src);
 perform public.answer_write(u,'flow_jobs','_finish',jsonb_build_object('id',jid,'lease',k,'body','Buy soil'),
   '{"label":"Tempo · Quick","provider":"tempo","model":"example"}');
 assert public.flow_jobs(u,'get',jsonb_build_object('id',jid))#>'{run,answers,1}'=src;
 assert public.flow_jobs(u,'get',jsonb_build_object('id',jid))#>>'{run,answers,draft,label}'='Tempo · Quick';
 assert not has_function_privilege('authenticated','public.answer_write(uuid,text,text,jsonb,jsonb)','execute');
 assert not has_function_privilege('anon','public.answer_write(uuid,text,text,jsonb,jsonb)','execute');
end $$;
rollback;
