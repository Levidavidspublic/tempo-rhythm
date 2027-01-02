-- Task blocks that come in through an assistant, and a reserved room turn that a retry can start once.
begin;
set local role project_admin;
do $$
declare
  u uuid := gen_random_uuid();
  other uuid := gen_random_uuid();
  n uuid;
  n2 uuid;
  tid uuid;
  h text := repeat('e',64);
  block jsonb := '{"type":"task","id":"blk_01K5F3Z8Q2C9P4Q6R8T0V2X4Z7","v":1,"data":{"status":"later","title":"Read","order":1,"inelastic":false}}';
  fence text := E'```json tempo\n'||block::text||E'\n```';
  later jsonb := jsonb_set(jsonb_set(block,'{id}','"blk_01K5F3Z8Q2C9P4Q6R8T0V2X4Z8"'),'{data,title}','"Write"');
  later_fence text := E'```json tempo\n'||later::text||E'\n```';
  body text;
  quoted text;
  eol text;
  r jsonb;
begin
  insert into auth.users(id,email,email_verified) values(u,u::text||'@example.invalid',true),(other,other::text||'@example.invalid',true);
  update public.account_gate set approval_status='approved',is_active=true where user_id in (u,other);
  perform public.connect_tokens(u,'create',jsonb_build_object('name','Notes','prefix','tmcp_abc','hash',h));

  r := public.connect_mcp(h,'note_create',jsonb_build_object('title','Plan','body',fence,
    'links',jsonb_build_array(jsonb_build_object('id',block->>'id','source',fence,'start',1,'block',block))));
  n := (r#>>'{note,id}')::uuid;
  assert r#>>'{note,body}' is not distinct from fence, r::text;
  select p.task_id into tid from public.page_tasks p join public.tasks t on t.id=p.task_id
    where p.note_id=n and p.user_id=u and p.start_pos=1 and t.title='Read' and t.due_at is null;
  assert tid is not null, 'note_create made no task';

  -- A page save with the same block uses that task.
  assert public.flow_pages(u,'save_tasks',jsonb_build_object('noteId',n,'title','Plan','body',fence,
    'dueAt',1798934400000,'tasks',jsonb_build_array(jsonb_build_object(
      'block',block,'source',fence,'start',1,'existing',true))),fence) @> '{"saved":true}';
  assert (select count(*) from public.tasks where user_id=u)=1, 'the page save made a second task';

  -- An update moves the first block and brings a second one.
  body := E'📚\n'||fence||E'\n'||later_fence;
  r := public.connect_mcp(h,'note_update',jsonb_build_object('noteId',n,'body',body,'links',jsonb_build_array(
    jsonb_build_object('id',block->>'id','source',fence,'start',3,'block',block),
    jsonb_build_object('id',later->>'id','source',later_fence,'start',4+length(fence),'block',later))));
  assert r#>>'{note,body}' is not distinct from body, r::text;
  assert r#>>'{note,title}'='Plan';
  assert (select count(*) from public.tasks where user_id=u)=2;
  assert exists(select from public.page_tasks where note_id=n and task_id=tid and start_pos=3);
  update public.tasks set title='Reread' where user_id=u and title='Read';
  update public.tasks set title='Rewrite' where user_id=u and title='Write';
  assert (select x.body like E'📚\n%Reread%Rewrite%' from public.notes x where x.id=n), 'a task change did not reach its block';

  -- A block that was cut from one note goes on with its task in a new one.
  r := public.connect_mcp(h,'note_update',jsonb_build_object('noteId',n,'body','Empty','links','[]'::jsonb));
  assert r#>>'{note,body}'='Empty';
  r := public.connect_mcp(h,'note_create',jsonb_build_object('title','Next','body',fence,
    'links',jsonb_build_array(jsonb_build_object('id',block->>'id','source',fence,'start',1,'block',block))));
  n2 := (r#>>'{note,id}')::uuid;
  assert exists(select from public.page_tasks where note_id=n2 and task_id=tid), 'a pasted block lost its task';
  assert (select count(*) from public.tasks where user_id=u)=2;
  assert not exists(select from public.tasks where user_id=other);
  -- An accepted suggestion moves the block in this page too, and its undo moves it back.
  body := E'Intro\n'||fence;
  perform public.flow_proposal_page(u,'accept',gen_random_uuid(),jsonb_build_object('noteId',n2,'before',fence,'after',body));
  update public.tasks set title='Read on' where id=tid;
  assert (select x.body like E'Intro\n%Read on%' from public.notes x where x.id=n2), 'a suggestion left the block behind';
  select x.body into body from public.notes x where x.id=n2;
  perform public.flow_proposal_page(u,'accept',gen_random_uuid(),jsonb_build_object('noteId',n2,'before',body,'after','Short'));
  assert (select start_pos=0 from public.page_tasks where task_id=tid);
  perform public.flow_proposal_page(u,'undo',gen_random_uuid(),jsonb_build_object('noteId',n2,'before',body,'after','Short'));
  assert (select start_pos=7 from public.page_tasks where task_id=tid), 'the undo did not link the block again';
  -- The suggestion turns the block into an example. Nothing writes into it, and the undo makes it live again.
  select x.body into body from public.notes x where x.id=n2;
  select source into fence from public.page_tasks where task_id=tid;
  quoted := E'~~~~\n'||fence||E'\n~~~~\n';
  perform public.flow_proposal_page(u,'accept',gen_random_uuid(),jsonb_build_object('noteId',n2,'before',body,'after',quoted));
  update public.tasks set title='Read more' where id=tid;
  assert (select x.body=quoted from public.notes x where x.id=n2), 'a task change wrote into an example';
  perform public.flow_proposal_page(u,'undo',gen_random_uuid(),jsonb_build_object('noteId',n2,'before',body,'after',quoted));
  update public.tasks set title='Read all' where id=tid;
  assert (select x.body like '%Read all%' from public.notes x where x.id=n2), 'the undo did not link the block again';
  -- An example before the live block: only the live one is meant.
  select x.body into body from public.notes x where x.id=n2;
  select source into fence from public.page_tasks where task_id=tid;
  quoted := E'~~~~\n'||fence||E'\n~~~~\n📚\n';
  perform public.flow_proposal_page(u,'accept',gen_random_uuid(),
    jsonb_build_object('noteId',n2,'before',body,'after',quoted||fence));
  update public.tasks set title='Read twice' where id=tid;
  assert (select starts_with(x.body,quoted) and substr(x.body,length(quoted)+1) like '%Read twice%'
    from public.notes x where x.id=n2), 'the wrong copy was changed';

  -- A note only quoted this ID. The block is cut from the other note and pasted here: it goes on with its task.
  select source into fence from public.page_tasks where task_id=tid;
  r := public.connect_mcp(h,'note_create',jsonb_build_object('title','Quotes','body','See '||(block->>'id')));
  n := (r#>>'{note,id}')::uuid;
  perform public.connect_mcp(h,'note_update',jsonb_build_object('noteId',n2,'body','Cut','links','[]'::jsonb));
  r := public.connect_mcp(h,'note_update',jsonb_build_object('noteId',n,'body',fence,
    'links',jsonb_build_array(jsonb_build_object('id',block->>'id','source',fence,'start',1,
      'block',substring(fence from '(?s)^[^\n]*\n(.*)\n```')::jsonb))));
  assert r#>>'{note,body}' is not distinct from fence, r::text;
  assert exists(select from public.page_tasks where note_id=n and task_id=tid and start_pos=1), 'a pasted block lost its task';
  assert (select count(*) from public.tasks where user_id=u)=2, 'a pasted block made a second task';
  -- Every line ending that the editor reads: the task and its block follow each other, and the lines keep their ending.
  for eol in select unnest(array[E'\n',E'\r\n',E'\r']) loop
    perform public.connect_mcp(h,'note_update',jsonb_build_object('noteId',n,'body','Cut','links','[]'::jsonb));
    fence := '```json tempo'||eol||jsonb_pretty(block)||eol||'```'||eol;
    fence := replace(replace(fence,E'\r\n',E'\n'),E'\n',eol);
    body := 'Top'||eol||fence||'End'||eol;
    r := public.connect_mcp(h,'note_update',jsonb_build_object('noteId',n,'body',body,
      'links',jsonb_build_array(jsonb_build_object('id',block->>'id','source',fence,'start',4+length(eol),'block',block))));
    assert r#>>'{note,body}' is not distinct from body, r::text;
    r := public.connect_mcp(h,'task_update',jsonb_build_object('taskId',tid,'title','Read aloud'));
    assert r#>>'{task,title}'='Read aloud', r::text;
    assert exists(select from public.notes x, lateral public.live_task_blocks(x.body) b
      where x.id=n and b.start_pos=4+length(eol) and b.source like '```json tempo'||eol||'%Read aloud%'||eol||'```'||eol
        and x.body='Top'||eol||b.source||'End'||eol), 'a block with other line endings was not written';
  end loop;
  -- Somebody else's note stays closed.
  insert into public.notes(user_id,title,body,created_at,updated_at) values(other,'Other','',1,1) returning id into n2;
  assert public.connect_mcp(h,'note_update',jsonb_build_object('noteId',n2,'body',fence,
    'links',jsonb_build_array(jsonb_build_object('id',block->>'id','source',fence,'start',1,'block',block))))='{"failed":true}';
  assert (select x.body='' from public.notes x where x.id=n2);
  assert not has_function_privilege('authenticated','public.connect_note_tasks(uuid,uuid,jsonb,boolean)','execute')
    and not has_function_privilege('anon','public.connect_note_tasks(uuid,uuid,jsonb,boolean)','execute')
    and not has_function_privilege('authenticated','public.move_note_tasks(uuid,uuid,text)','execute');
end $$;

do $$
declare
  u uuid := gen_random_uuid();
  rid uuid;
  aid uuid;
  first_id uuid := gen_random_uuid();
  second_id uuid := gen_random_uuid();
  third_id uuid := gen_random_uuid();
  fourth_id uuid := gen_random_uuid();
  beat jsonb;
  card uuid;
  sent jsonb;
  who text;
  r jsonb;
begin
  insert into auth.users(id,email,email_verified) values(u,u::text||'@example.invalid',true);
  update public.account_gate set approval_status='approved',is_active=true where user_id=u;
  rid := (public.room(u,'create','{"title":"Studio"}')#>>'{room,id}')::uuid;
  aid := (public.room(u,'add_agent',jsonb_build_object('room',rid,'handle','reed','display_name','Reed','kind','builtin'))
    #>>'{agent,id}')::uuid;
  r := public.room(u,'post',jsonb_build_object('room',rid,'sender_kind','human','body','Hello','request_id',gen_random_uuid(),
    'turns',jsonb_build_object(aid,first_id)));
  assert r ? 'message', r::text;
  sent := r->'message';
  beat := jsonb_build_object('room',rid,'handle','reed','turn_id',first_id);
  assert public.room(u,'get',jsonb_build_object('id',rid))#>'{agents,0,owners}'=jsonb_build_object(first_id,null);
  assert public.room(u,'heartbeat',beat||'{"start":true}')->>'ok'='false', 'a start without a name';
  -- One worker starts it, also when it asks twice. Nobody else renews, gives back or ends it.
  assert public.room(u,'heartbeat',beat||'{"start":true,"worker":"one"}')->>'ok'='true';
  assert public.room(u,'heartbeat',beat||'{"start":true,"worker":"one"}')->>'ok'='true', 'a lost reply cost the turn';
  assert public.room(u,'heartbeat',beat||'{"start":true,"worker":"two"}')->>'ok'='false', 'one turn started twice';
  assert public.room(u,'heartbeat',beat||'{"worker":"two"}')->>'ok'='false';
  assert public.room(u,'heartbeat',beat||'{"release":"idle","worker":"two"}')->>'ok'='false';
  r := beat||'{"worker":"two","sender_kind":"system","verb":"report","body":"Failed","status":"failed"}';
  assert public.room(u,'post',r)->>'error'='stopped', 'a stranger ended the turn';
  assert public.room(u,'post',r-'worker')->>'error'='stopped', 'nobody ended the turn';
  assert (select turns=jsonb_build_object(first_id,null) from public.room_messages where id=(sent->>'id')::uuid);
  assert public.room(u,'heartbeat',beat||'{"worker":"one"}')->>'ok'='true';
  assert (select turns=jsonb_build_object(first_id,'asked') from public.room_messages where id=(sent->>'id')::uuid);
  -- A start that comes late, after the agent was asked, changes nothing. Neither does one that names nobody it may follow.
  assert public.room(u,'heartbeat',beat||'{"start":true,"worker":"one"}')->>'ok'='false', 'a late start took the asking back';
  assert public.room(u,'heartbeat',beat||'{"start":true,"worker":"two","from":"three"}')->>'ok'='false';
  assert (select turns=jsonb_build_object(first_id,'asked') from public.room_messages where id=(sent->>'id')::uuid);
  -- The server knows that this worker gave up and asked nobody, and names it. The same message once more is late again.
  assert public.room(u,'heartbeat',beat||'{"start":true,"worker":"next","from":"one"}')->>'ok'='true';
  assert (select turns=jsonb_build_object(first_id,null) from public.room_messages where id=(sent->>'id')::uuid);
  assert public.room(u,'heartbeat',beat||'{"worker":"one"}')->>'ok'='false', 'the one before still holds the turn';
  assert public.room(u,'heartbeat',beat||'{"worker":"next"}')->>'ok'='true';
  assert public.room(u,'heartbeat',beat||'{"start":true,"worker":"next","from":"one"}')->>'ok'='false', 'a late takeover took the asking back';
  assert public.room(u,'heartbeat',beat||'{"start":true,"worker":"three"}')->>'ok'='false', 'an asked agent was asked again';
  assert public.room(u,'heartbeat',beat||'{"release":"idle","worker":"next"}')->>'ok'='false', 'a send was given back';
  -- An end that saves nothing is no end.
  begin
    perform public.room(u,'approval_add',beat||jsonb_build_object('worker','next','reason','send','connect_job_id',gen_random_uuid()));
    assert false, 'a turn ended without a word';
  exception when no_data_found then null; end;
  assert public.room(u,'post',r||'{"worker":"next"}')->>'message' is not null;
  assert (select turns=jsonb_build_object(first_id,'notice') from public.room_messages where id=(sent->>'id')::uuid);
  assert (select status='failed' and turns='{}' and owners='{}' from public.room_agents where id=aid);
  -- A turn that nobody has started: a failed start can say so, but nobody can answer in it or ask around it.
  perform public.room(u,'post',jsonb_build_object('room',rid,'sender_kind','human','body','Hello again','request_id',gen_random_uuid(),
    'turns',jsonb_build_object(aid,third_id)));
  beat := beat||jsonb_build_object('turn_id',third_id);
  assert public.room(u,'set_status',beat||'{"status":"working","worker":"two"}')->>'ok'='false', 'a reserved turn was asked without a start';
  r := beat||'{"worker":"two","sender_kind":"agent","sender_handle":"reed","verb":"report","body":"Done."}';
  assert public.room(u,'post',r)->>'error'='stopped', 'an answer came in a turn that nobody started';
  assert public.room(u,'approval_add',beat||'{"worker":"two","reason":"send"}')->>'error'='stopped';
  assert public.room(u,'post',r||'{"sender_kind":"system","sender_handle":null,"body":"Could not start","status":"failed"}')->>'message' is not null;
  assert (select count(*)=1 from public.room_messages where room_id=rid and turns=jsonb_build_object(third_id,'notice'));
  -- An agent that is not of this room is no reason to call a send done.
  perform public.room(u,'post',jsonb_build_object('room',rid,'sender_kind','human','body','To nobody','request_id',gen_random_uuid(),
    'turns',jsonb_build_object(gen_random_uuid(),fourth_id)));
  assert (select count(*)=1 from public.room_messages where room_id=rid and turns=jsonb_build_object(fourth_id,null));
  -- Stop ends a turn that nobody has started.
  perform public.room(u,'post',jsonb_build_object('room',rid,'sender_kind','human','body','Again','request_id',gen_random_uuid(),
    'turns',jsonb_build_object(aid,second_id)));
  perform public.room(u,'stop',jsonb_build_object('room',rid));
  assert public.room(u,'heartbeat',beat||jsonb_build_object('turn_id',second_id,'start',true,'worker','one'))->>'ok'='false';

  -- A yes and its turn are one step. It is used up when the agent is asked, and until then the card can come back.
  card := (public.room(u,'approval_add',jsonb_build_object('room',rid,'reason','send','payload','{"to":"reed"}'::jsonb))#>>'{approval,id}')::uuid;
  for round in 1..4 loop
    second_id := gen_random_uuid();
    beat := jsonb_build_object('room',rid,'handle','reed','turn_id',second_id,'worker','one');
    r := jsonb_build_object('id',card,'decision','approved','turn',jsonb_build_object('agent_id',aid,'turn_id',second_id));
    assert public.room(u,'decide',jsonb_set(r,'{turn,agent_id}',to_jsonb(gen_random_uuid())))->>'ok'='false';
    assert (select status='pending' from public.room_approvals where id=card), 'a yes without an agent counted';
    assert public.room(u,'decide',r)->>'ok'='true';
    assert public.room(u,'decide',r)->>'ok'='true', 'the same yes was refused';
    assert public.room(u,'decide',jsonb_set(r,'{turn,turn_id}',to_jsonb(gen_random_uuid())))->>'error'='already_decided';
    if round=1 then
      assert public.room(u,'heartbeat',beat||'{"release":"waiting"}')->>'ok'='true';
      assert (select status='waiting' from public.room_agents where id=aid);
    elsif round=2 then
      perform public.room(u,'heartbeat',beat||'{"start":true}');
      update public.room_agents set turns=jsonb_build_object(second_id,clock_timestamp()-interval '1 second') where id=aid;
      assert jsonb_array_length(public.room(u,'approvals','{}')->'approvals')=1, 'a card was lost with its turn';
    elsif round=3 then
      perform public.room(u,'stop',jsonb_build_object('room',rid));
      perform public.room(u,'get',jsonb_build_object('id',rid));
    else
      perform public.room(u,'heartbeat',beat||'{"start":true}');
      perform public.room(u,'heartbeat',beat||'{"start":true,"worker":"two","from":"one"}');
      assert public.room(u,'heartbeat',beat||'{"release":"waiting"}')->>'ok'='false', 'the one before gave the yes back';
      assert public.room(u,'heartbeat',beat||'{"worker":"two"}')->>'ok'='true';
      -- The agent is asked. No release puts the card back, neither by this worker nor by the one before it.
      for who in select unnest(array['two','one','three']) loop
        assert public.room(u,'heartbeat',beat||jsonb_build_object('release','waiting','worker',who))->>'ok'='false', who||' gave an asked yes back';
      end loop;
      assert (select status='approved' and turn_id=second_id and turn_asked from public.room_approvals where id=card);
      assert (select status='working' and turns ? second_id::text from public.room_agents where id=aid);
      update public.room_agents set turns=jsonb_build_object(second_id,clock_timestamp()-interval '1 second') where id=aid;
      perform public.room(u,'get',jsonb_build_object('id',rid));
      assert (select status='approved' and turn_id is null from public.room_approvals where id=card), 'one yes could ask twice';
      -- Nobody knows whether the agent was called. The used yes stays used, and one new card with the same words waits.
      perform public.room(u,'get',jsonb_build_object('id',rid));
      assert public.room(u,'decide',r)->>'error'='already_decided', 'the used yes counted again';
      assert (select count(*)=1 and bool_and(id<>card and payload='{"to":"reed"}' and reason='send' and turn_id is null and not turn_asked)
        from public.room_approvals where room_id=rid and status='pending'), 'a yes that ran out cannot be given again';
      exit;
    end if;
    assert (select status='pending' and turn_id is null and decided_at is null from public.room_approvals where id=card), round::text;
  end loop;
  assert not has_function_privilege('authenticated','public.room_yes(uuid,jsonb)','execute')
    and not has_function_privilege('authenticated','public.room_cards_back(uuid)','execute')
    and not has_function_privilege('anon','public.live_task_blocks(text)','execute');
end $$;

-- A declined job is found by its ID, however many newer ones its task has, and only by its owner.
do $$
declare
  u uuid := gen_random_uuid();
  other uuid := gen_random_uuid();
  tid uuid;
  cid uuid;
  client uuid;
  old_job uuid;
begin
  insert into auth.users(id,email,email_verified) values(u,u::text||'@example.invalid',true),(other,other::text||'@example.invalid',true);
  update public.account_gate set approval_status='approved',is_active=true where user_id in (u,other);
  insert into public.tasks(user_id,title,status,priority,created_at,updated_at) values(u,'Mail','todo','medium',1,1) returning id into tid;
  insert into public.oauth_clients(issuer,redirect_uri,client_id,key_version,token_endpoint_auth_method,
    authorization_endpoint,token_endpoint,code_challenge_s256,created_at,updated_at)
    values('https://tasks.invalid','https://tasks.invalid/callback','fixture',1,'none',
      'https://tasks.invalid/auth','https://tasks.invalid/token',true,1,1) returning id into client;
  insert into public.connections(user_id,provider,status,mcp_url,issuer,client_row_id,connected_at,created_at,updated_at)
    values(u,'executor','connected','https://tasks.invalid/mcp','https://tasks.invalid',client,1,1,1) returning id into cid;
  insert into public.connect_jobs(user_id,task_id,connection_id,path,input,state,created_at)
    values(u,tid,cid,'tools.mail.send','{}','needs you',clock_timestamp()-interval '1 day') returning id into old_job;
  insert into public.connect_jobs(user_id,task_id,connection_id,path,input,state)
    select u,tid,cid,'tools.mail.send','{}','done' from generate_series(1,40);
  perform public.connect_job(u,'decline',jsonb_build_object('task',tid,'id',old_job,'version',1));
  assert public.connect_needs_you(u,jsonb_build_object('id',old_job))#>>'{job,state}'='declined';
  assert public.connect_needs_you(other,jsonb_build_object('id',old_job))->'job'='null';
  assert public.connect_needs_you(u)->'jobs'='[]';
end $$;
rollback;
