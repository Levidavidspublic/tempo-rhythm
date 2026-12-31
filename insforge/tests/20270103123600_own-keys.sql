begin;
update auth.users set email_verified=true where id=:'owner_id';
update public.account_gate set approval_status='approved' where user_id=:'owner_id';
set local role project_admin;
do $$
declare
  u uuid:='00000000-0000-4000-8000-000000000001';
  v uuid:='00000000-0000-4000-8000-000000000002';
  a jsonb:=jsonb_build_object('user_id',u,'meter','monthly','usd',0.02,'maximum',0.02,'cap',10);
  r jsonb;
  held jsonb;
begin
  assert not has_function_privilege('authenticated','public.ai_budget(text,jsonb)','execute');
  assert public.ai_budget('reserve',a)->>'ok'='false';
  r:=public.ai_budget('reserve',a-'meter');
  assert r->>'ok'='true';
  perform public.ai_budget('release',r);
  insert into public.account_preferences(user_id,tier,included20) values(u,20,3),(v,20,2);
  insert into public.ai_usage(user_id,day,provider,model,byok,cost_usd) values
    (u,date_trunc('month',clock_timestamp() at time zone 'UTC')::date-1,'practice','text',false,9),
    (u,now(),'practice','text',true,9);
  held:=public.ai_budget('reserve',a);
  assert held->>'ok'='true';
  assert public.ai_budget('reserve',a || '{"app":"another"}')->>'ok'='false';
  assert public.ai_budget('reserve',a || jsonb_build_object('user_id',v))->>'ok'='true';
  assert public.ai_budget('record',a || held || '{"provider":"practice","model":"text","cost_usd":0.01,"exact_usd":0.010001}')->>'ok'='true';
  assert public.ai_budget('reserve',a)->>'ok'='false';
  assert public.ai_budget('spent_today','{}')->>'usd' is not null;
  assert (select sum(cost_usd) from public.ai_usage where user_id=u and not byok and day=(clock_timestamp() at time zone 'UTC')::date)=0.01;
  r:=public.ai_budget('reserve',a || '{"usd":0.0199}');
  assert r->>'ok'='true';
  assert public.ai_budget('reserve',a || '{"usd":0.0001}')->>'ok'='false';
  perform public.ai_budget('release',r);
  assert public.ai_budget('reserve',a || '{"plans":{"essential":4}}')->>'ok'='true';
  assert public.ai_budget('reserve',a || '{"plans":{"paid":true,"essential":100}}')->>'ok'='false';
  assert public.ai_budget('reserve_own',a || '{"provider":"practice","model":"text"}')->>'ok'='true';
  assert (select count(*) from public.ai_holds where user_id=u and closed_at is null)=1;
end $$;

do $$
declare
  u uuid:='00000000-0000-4000-8000-000000000001';
  v uuid:='00000000-0000-4000-8000-000000000002';
  a jsonb:=jsonb_build_object('turn',gen_random_uuid(),'receipts',true,'user','Picnic','title','Park');
  source jsonb:='{"receipt":{"account":"Tempo","model":"practice","tokensIn":10,"tokensOut":4,"costUsd":0.001,"calls":1}}';
  personal jsonb:='{"receipt":{"account":"Work","model":"other","tokensIn":null,"tokensOut":null,"costUsd":null,"calls":1}}';
  row1 jsonb;
  cid uuid;
  mid uuid;
begin
  assert not has_function_privilege('anon','public.chat_thread(uuid,text,jsonb)','execute');
  assert not has_function_privilege('authenticated','public.answer_settings(uuid,text,jsonb)','execute');
  cid:=(public.chat_thread(u,'begin',a)->>'id')::uuid;
  a:=a || jsonb_build_object('id',cid,'assistant','Fruit','model','practice','byok',false,'intensity','fast');
  row1:=public.chat_thread(u,'finish',a || jsonb_build_object('answer_source',source,'extras',true,'sources','[]'::jsonb));
  mid:=(row1->>'answerId')::uuid;
  assert mid is not null and row1#>'{meta,receipt}'=source->'receipt';
  assert (select sources='[]'::jsonb and answer_source=source from public.messages where id=mid);
  row1:=public.chat_thread(u,'finish',a || jsonb_build_object('answer_source',personal,'assistant','Other','extras',true));
  assert row1->>'replayed'='true' and row1->>'answer'='Fruit' and row1#>'{meta,receipt}'=source->'receipt';
  assert public.chat_thread(u,'begin',a)#>'{meta,receipt}'=source->'receipt';
  assert public.chat_thread(u,'begin',a-'receipts')#>'{meta,receipt}' is null;
  assert public.chat_thread(v,'begin',a)->>'id' is null;
  assert public.answer_settings(u,'history',a)->'sources'=jsonb_build_object(mid,source);
  assert public.answer_settings(v,'history',a)->'sources'='{}'::jsonb;
  row1:=public.part_answers(u,'save',a || jsonb_build_object('byok',true,'answer_source',personal,'assistant','Tea'));
  assert public.answer_settings(u,'history',a)->'sources'->(row1->>'answerId')=personal;
  perform public.chat_thread(u,'save',a || '{"assistant":"Water"}');
  assert (select answer_source is null from public.messages where user_id=u and conversation_id=cid and content='Water');
  assert (select count(*) from public.messages where user_id=u and coach_turn=(a->>'turn')::uuid)=2;
end $$;
rollback;
