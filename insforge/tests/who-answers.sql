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
