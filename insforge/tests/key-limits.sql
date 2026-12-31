-- The limits of a named key count what chat, reading aloud and lists take. Invented data only.
begin;
do $$
declare
  u uuid:='00000000-0000-4000-8000-000000000001';
  v uuid:='00000000-0000-4000-8000-000000000002';
  k uuid:=gen_random_uuid();
  plain uuid:=gen_random_uuid();
  room uuid:=gen_random_uuid();
  agent uuid:=gen_random_uuid();
  a jsonb;
  step jsonb;
  r jsonb;
  s jsonb;
  row1 jsonb;
begin
  assert not has_function_privilege('authenticated','public.ai_budget(text,jsonb)','execute');
  insert into public.account_preferences(user_id,tier,zone) values(u,50,'Asia/Jerusalem') on conflict(user_id) do update set tier=50;
  insert into public.ai_keys(id,user_id,provider,label,base_url,model_list,secret_ciphertext,secret_hint) values
    (k,u,'anthropic','Sample','https://example.invalid','["practice"]','invented-ciphertext','end1'),
    (plain,u,'google','Sample','https://example.invalid','["practice"]','invented-ciphertext','end2');
  insert into public.account_profiles(user_id,id,name,word,colour,daily,monthly,paused,empty,version)
    values(u,k,'Work limits','Tree','Pine',10,15,false,'ask',1);
  a:=jsonb_build_object('app','tempo','user_id',u,'provider','anthropic','model','practice',
    'key',jsonb_build_object('id',k,'version',1,'usd',0.06));
  -- What is set aside counts at once, so a second call at the same time cannot take it too.
  r:=public.ai_budget('reserve_own',a);
  assert r->>'ok'='true',r::text;
  assert public.ai_budget('reserve_own',a)=jsonb_build_object('ok',false,'why','day');
  row1:=(select value from jsonb_array_elements(public.account_book(u)->'accounts') where value->>'id'=k::text);
  assert (row1->>'today')::numeric=6 and (row1->>'month')::numeric=6 and row1->>'last' is not null,row1::text;
  -- The answer cost less than was set aside. A refused call costs nothing.
  assert public.ai_budget('record',a || r || '{"byok":true,"counted_usd":0.03}')->>'ok'='true';
  s:=public.ai_budget('reserve_own',a);
  assert s->>'ok'='true',s::text;
  assert public.ai_budget('release_own',s)->>'ok'='true';
  assert (select sum(counted_usd)=0.03 from public.ai_usage where key_id=k and own_state in ('held','settled'));
  -- A step of an agent in a room meets the same limit: 3 cents are gone, 8 more do not fit into 10.
  insert into public.rooms(id,user_id,title) values(room,u,'Limits');
  insert into public.room_agents(id,user_id,room_id,handle,display_name,kind) values(agent,u,room,'lead','Lead','builtin');
  insert into public.account_rooms(user_id,room,bindings,per_job,daily,monthly)
    values(u,room,jsonb_build_object('',k),100,100,1000);
  step:=jsonb_build_object('id',gen_random_uuid(),'agent',agent,'room',room,'job',gen_random_uuid(),'model','practice',
    'eligible',jsonb_build_array(k),'maximum',8,'unknown',false);
  assert public.part_accounts(u,'reserve',step)->>'error'='limit';
  assert (select reason='Account today' from public.account_jobs where user_id=u and id=(step->>'job')::uuid);
  step:=step || jsonb_build_object('id',gen_random_uuid(),'job',gen_random_uuid(),'maximum',5);
  assert public.part_accounts(u,'reserve',step)->>'account'=k::text;
  -- And chat counts the step: 3 and 5 are gone, 6 more do not fit.
  assert public.ai_budget('reserve_own',a)->>'why'='day';
  -- The next day is free again, the month is not.
  update public.ai_usage set created_at=created_at-interval '1 day' where key_id=k;
  update public.account_calls set started=started-interval '1 day' where account=k;
  if date_trunc('month',now()-interval '1 day','Asia/Jerusalem')=date_trunc('month',now(),'Asia/Jerusalem') then
    r:=public.ai_budget('reserve_own',a);
    assert r->>'ok'='true',r::text;
    assert public.ai_budget('reserve_own',a || jsonb_build_object('key',jsonb_build_object('id',k,'version',1,'usd',0.02)))->>'why'='month';
    perform public.ai_budget('release_own',r);
  end if;
  update public.account_profiles set daily=1000,monthly=1000 where id=k;
  -- Paused, changed and removed keys set nothing aside. Neither does a key of somebody else.
  update public.account_profiles set paused=true where id=k;
  assert public.ai_budget('reserve_own',a)->>'why'='paused';
  update public.account_profiles set paused=false where id=k;
  assert public.ai_budget('reserve_own',a || jsonb_build_object('user_id',v))->>'why'='removed';
  update public.ai_keys set version=2 where id=k;
  assert public.ai_budget('reserve_own',a)->>'why'='removed';
  assert public.ai_budget('reserve_own',jsonb_set(a,'{key,version}','2'))->>'why'='untested';
  update public.account_profiles set version=2 where id=k;
  assert public.ai_budget('reserve_own',jsonb_set(a,'{key,version}','2'))->>'ok'='true';
  update public.ai_keys set deleted_at=now() where id=k;
  assert public.ai_budget('reserve_own',jsonb_set(a,'{key,version}','2'))->>'why'='removed';
  -- A key without a name has no limits of its own. A call without its count is refused.
  a:=jsonb_set(a,'{key,id}',to_jsonb(plain));
  assert public.ai_budget('reserve_own',jsonb_set(a,'{key,usd}','900'))->>'ok'='true';
  assert public.ai_budget('reserve_own',jsonb_set(a,'{key,usd}','null'))->>'ok'='false';
  -- An older server names no key and works as before.
  assert public.ai_budget('reserve_own',a-'key')->>'ok'='true';
end $$;
rollback;
