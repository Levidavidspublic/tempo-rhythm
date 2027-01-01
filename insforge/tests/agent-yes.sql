begin;
do $$
declare
  person uuid:=gen_random_uuid();
  other uuid:=gen_random_uuid();
  room_id uuid;
  target uuid;
  source uuid;
  job uuid;
  card jsonb;
  next_card jsonb;
  spec jsonb;
  response jsonb;
  offer jsonb;
  stamp bigint:=public.access_ms();
begin
  insert into auth.users(id,email,email_verified) values
    (person,person||'@example.invalid',true),(other,other||'@example.invalid',true);
  update public.account_gate set approval_status='approved',is_active=true where user_id in (person,other);
  assert public.part_agent_yes(person,'list','{}')='{"access":false}';
  insert into public.account_preferences(user_id,tier) values(person,50),(other,50);
  source:=(public.crew(person,null,'register','{"name":"Sage","kind":"outside","delegate":true,"digest":"fixture-sage"}')->>'id')::uuid;
  target:=(public.crew(person,null,'register','{"name":"Rose","kind":"outside","delegate":false,"digest":"fixture-rose"}')->>'id')::uuid;
  perform public.crew(person,null,'cap','{"cap":20}');
  offer:=jsonb_build_object('to',target,'minutes',30,'messageId','flowers','goal','Send the list','cents',15);
  job:=(public.crew(null,'fixture-sage','offer',offer)->>'id')::uuid;
  assert public.part_agent_yes(person,'list','{}')->'items'='[]';
  card:=(public.part_agent_yes(person,'list','{"crew":true}')#>'{items,0}')||'{"crew":true}';
  assert card->>'who'='Sage' and card->>'target'='Rose' and card->>'cents'='15' and card->>'id'=job::text;
  assert public.crew(null,'fixture-rose','inbox','{}')->'ids'='[]';
  assert public.crew(null,'fixture-sage','approve',card)->>'status'='403';
  assert public.part_agent_yes(other,'list','{"crew":true}')->'items'='[]';
  assert public.part_agent_yes(other,'yes',card)->>'error'='stale';
  update public.crew_tasks set brief=brief||'{"cents":18}' where id=job;
  assert public.part_agent_yes(person,'yes',card)->>'error'='stale';
  card:=(public.part_agent_yes(person,'list','{"crew":true}')#>'{items,0}')||'{"crew":true}';
  assert public.part_agent_yes(person,'yes',card||'{"edit":"Send only the roses"}')->>'ok'='true';
  assert public.part_agent_yes(person,'yes',card)->>'error'='stale';
  assert (select reserved=18 from public.crew_people where uid=person);
  assert public.crew(null,'fixture-rose','get',card)#>>'{brief,goal}'='Send only the roses';
  perform public.crew(null,'fixture-rose','finish',jsonb_build_object('id',job,'result','Three roses'));
  assert public.part_agent_yes(person,'yes',card)->>'error'='stale';
  next_card:=(public.part_agent_yes(person,'list','{"crew":true}')#>'{items,0}')||'{"crew":true}';
  assert next_card->>'target'='Sage' and next_card->>'words'='Three roses';
  assert public.part_agent_yes(person,'no',next_card)->>'ok'='true';

  room_id:=(public.room(person,'create','{"title":"Garden"}')#>>'{room,id}')::uuid;
  perform public.room(person,'add_agent',jsonb_build_object('room',room_id,'kind','builtin','handle','sage','display_name','Sage'));
  spec:=jsonb_build_object('room',room_id,'reason','post','payload','{"from":"sage","message":"Post the list"}'::jsonb);
  perform public.room(person,'approval_add',spec);
  card:=public.part_agent_yes(person,'list','{}')#>'{items,0}';
  perform public.part_agent_yes(person,'stop',jsonb_build_object('room',room_id,'handle','sage'));
  assert public.part_agent_yes(person,'yes',card)->>'error'='stale';
  perform public.room(person,'approval_add',spec||'{"reason":"delete"}');
  card:=public.part_agent_yes(person,'list','{}')#>'{items,0}';
  update public.room_approvals set created_at=now()-interval '5 days' where id=(card->>'id')::uuid;
  assert public.part_agent_yes(person,'list','{}')->'items'='[]';
  assert public.part_agent_yes(person,'yes',card)->>'error'='stale';
  perform public.room(person,'approval_add',spec||'{"reason":"buy"}');
  card:=public.part_agent_yes(person,'list','{}')#>'{items,0}';
  assert public.part_agent_yes(person,'yes',card)->>'error'='forbidden';
  assert public.part_agent_yes(person,'no',card)->>'ok'='true';

  spec:='{"from":{"area":"rooms"},"items":[{"kind":"task","title":"Water","payload":{"title":"Water","description":"All plants"},"confidence":0.5}]}';
  response:=public.flow_proposal(person,'propose',spec);
  card:=public.part_agent_yes(person,'list','{}')#>'{items,0}';
  assert card->>'kind'='proposal';
  assert public.part_agent_yes(person,'yes',card||'{"edit":"Just herbs"}')#>>'{proposal,payload,description}'='Just herbs';
  assert public.part_agent_yes(person,'yes',card||'{"edit":"Everything"}')->>'error'='stale';

  insert into public.harness_runs(user_id,goal,plan,team_key,created_at,updated_at,status)
    values(person,'Garden','[{"action":"join","text":"Put both parts together"}]',gen_random_uuid(),stamp,stamp,'running') returning id into source;
  insert into public.harness_runs(user_id,goal,plan,parent,agent,created_at,updated_at,status)
    values(person,'Plan','[{"action":"order","text":"Put the steps in order"}]',source,
      '{"n":1,"name":"Sage","handle":"sage","role":"Planner"}',stamp,stamp,'paused') returning id into target;
  insert into public.harness_steps(user_id,run_id,position,action_id,instruction,asks)
    values(person,target,1,'order','Put the steps in order',true);
  card:=public.part_agent_yes(person,'list','{}')#>'{items,0}';
  assert card->>'kind'='step';
  assert public.part_agent_yes(person,'yes',card)#>>'{run,status}'='running';
  assert (select allowed_at is not null from public.harness_steps where run_id=target);
  perform public.room(person,'approval_add',jsonb_build_object('room',room_id,'reason','send','payload','{"from":"sage","message":"Send it"}'::jsonb));
  next_card:=public.part_agent_yes(person,'list','{}')#>'{items,0}';
  perform public.part_agent_yes(person,'stopAll','{}');
  assert public.part_agent_yes(person,'yes',next_card)->>'error'='stale';
  assert public.part_agent_yes(person,'yes',card)->>'error'='stale';
  assert (select allowed_at is null from public.harness_steps where run_id=target);
end $$;
rollback;
