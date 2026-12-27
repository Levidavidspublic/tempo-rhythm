begin;
do $$
declare
  u uuid := gen_random_uuid();
  k uuid;
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  draft jsonb := '{"skills":[{"name":"Read","description":"Example","body":"Turn the page"}]}';
  seen text;
  reply jsonb;
  room_id uuid;
  t bigint := public.access_ms();
begin
  insert into auth.users(id,email,email_verified) values(u,'saved-state@example.invalid',true);
  update public.account_gate set approval_status='approved',is_active=true where user_id=u;
  insert into public.conversations(user_id,created_at,updated_at) values(u,1,1) returning id into k;
  insert into public.messages(user_id,conversation_id,role,content,created_at,updated_at)
    values(u,k,'user',repeat('intro ',300)||'Orion deadline is Friday.',1,1);
  reply := public.source_context(u,'Orion','{}');
  assert reply#>>'{hits,0,content}' like '%Orion deadline is Friday%', reply::text;

  insert into public.ai_usage(user_id,provider,model,day,cost_usd) values(u,'fake','fixture',current_date-1,0.75);
  insert into public.ai_holds(user_id,app,day,usd,created_at) values(u,'tempo',current_date-1,0.25,1);
  assert public.access_agent_spent(u,current_date-1)=1 and public.access_agent_spent(u,current_date)=0;

  -- Both imports observe the very same millisecond.
  execute replace(pg_get_functiondef('public.self_save(uuid,jsonb)'::regprocedure),
    'clock_timestamp()', 'transaction_timestamp()');
  foreach k in array array[a,b] loop
    seen := public.self_check(u,draft)#>>'{skills,0,seen}';
    reply := public.flow_self(u,'import',draft||jsonb_build_object('id',k,'last',true,
      'seen',jsonb_build_object('skills',jsonb_build_array(seen))));
    assert reply->>'skills'='1',reply::text;
  end loop;
  select id into strict k from public.connect_skills where user_id=u;
  update public.connect_skills set enabled=false where id=k;
  assert public.flow_self(u,'skill',jsonb_build_object('id',k))='{"error":"missing"}'::jsonb;
  update public.connect_skills set enabled=true where id=k;
  perform public.flow_self(u,'undo',jsonb_build_object('id',a));
  assert exists(select from public.connect_skills where id=k and deleted_at is null);
  perform public.flow_self(u,'undo',jsonb_build_object('id',b));
  assert exists(select from public.connect_skills where id=k and deleted_at is not null);

  insert into public.habits(user_id,name,cadence,created_at,updated_at)
    values(u,'Water','daily',1,1) returning id into k;
  insert into public.habit_entries(user_id,habit_id,request_id,local_date,action,total,prior)
    values(u,k,gen_random_uuid(),current_date,'undo',0,1);
  insert into public.habit_check_ins(user_id,habit_id,local_date,checked_at,source,created_at,updated_at)
    values(u,k,current_date,1,'habits',1,1);
  reply := public.flow_habits(u,'list','{}')#>'{items,0,history}'->current_date::text;
  assert reply @> '{"count":0,"done":false}',reply::text;

  insert into public.rooms(user_id,title) values(u,'Read') returning id into room_id;
  insert into public.room_agents(user_id,room_id,handle,display_name,kind,status,turns)
    values(u,room_id,'reader','Reader','webhook','working',jsonb_build_object(a,null,b,null)) returning id into k;
  perform public.updates_person(u,t);
  update public.room_agents set turns=turns-a::text,updated_at=clock_timestamp() where id=k;
  insert into public.room_messages(user_id,room_id,sender_kind,sender_handle,body)
    values(u,room_id,'agent','reader','First answer');
  perform public.updates_person(u,t+1000);
  perform public.updates_person(u,t+901000);
  assert exists(select from public.agent_updates where user_id=u and kind='working');
end $$;
rollback;
