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
  beat jsonb;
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
  beat := jsonb_build_object('room',rid,'handle','reed','turn_id',first_id);
  assert public.room(u,'get',jsonb_build_object('id',rid))#>'{agents,0,unstarted}'=jsonb_build_object(first_id,true);
  assert public.room(u,'heartbeat',beat||'{"start":true}')->>'ok'='true';
  assert public.room(u,'heartbeat',beat||'{"start":true}')->>'ok'='false', 'one turn started twice';
  assert public.room(u,'heartbeat',beat)->>'ok'='true', 'a running turn lost its renewal';
  -- Stop ends a turn that nobody has started, and the next send forgets it.
  perform public.room(u,'post',jsonb_build_object('room',rid,'sender_kind','human','body','Again','request_id',gen_random_uuid(),
    'turns',jsonb_build_object(aid,second_id)));
  perform public.room(u,'stop',jsonb_build_object('room',rid));
  assert public.room(u,'heartbeat',beat||jsonb_build_object('turn_id',second_id,'start',true))->>'ok'='false';
  perform public.room(u,'post',jsonb_build_object('room',rid,'sender_kind','human','body','Once more','request_id',gen_random_uuid(),
    'turns',jsonb_build_object(aid,first_id)));
  assert (select unstarted=jsonb_build_object(first_id,true) from public.room_agents where id=aid);
end $$;
rollback;
