-- A real task fence and its linked task, a habit with two receipts, a
-- deadline, a waiting approval and two uploads without conversations.
do $$
declare
  u uuid;
  n uuid;
  h uuid := gen_random_uuid();
  s uuid;
  habit jsonb;
  habit_day date;
  block jsonb := '{"type":"task","id":"blk_01K5F3Z8Q2C9P4Q6R8T0V2X4Z6","v":1,"data":{"status":"later","title":"Read","order":1,"inelastic":false}}';
  fence text := E'```json tempo\n'||block::text||E'\n```';
begin
  insert into auth.users(email,email_verified) values('keeper@example.invalid',true) returning id into u;
  update public.account_gate set approval_status='approved',is_active=true where user_id=u;
  update public.profiles set onboarded_at=1 where user_id=u;
  insert into public.saved_dashboards(user_id,definition,previous,version,created_at,updated_at)
    values(u,'{"name":"Today","purpose":"Plan","layout":"stack","blocks":[{}]}',
      '{"name":"Yesterday","purpose":"Plan","layout":"stack","blocks":[{}]}',2,1,2);
  habit := public.flow_habits(u,'create',jsonb_build_object('id',h,'name','Read','cadence','daily',
    'amount',5,'unit','pages','part','evening','days',4,'after','Dinner'));
  assert habit->>'id'=h::text;
  select jsonb_build_object('id',h,'version',updated_at) into strict habit from public.habits where id=h;
  habit_day := (public.flow_habits(u,'list','{}')->>'day')::date;
  for i in 1..2 loop
    assert public.flow_habits(u,'add',habit||jsonb_build_object('date',habit_day,'request',gen_random_uuid()))
      ->>'count'=i::text;
  end loop;
  insert into public.notes(user_id,title,body,resting_at,created_at,updated_at)
    values(u,'Reading','',123,1,1) returning id into n;
  assert public.flow_pages(u,'save_tasks',jsonb_build_object('noteId',n,'title','Reading','body',fence,
    'dueOn','2027-01-03','dueAt',1798934400000,'tasks',jsonb_build_array(jsonb_build_object(
      'block',block,'source',fence,'start',1,'existing',false))),'') @> '{"saved":true}';
  update public.tasks set waiting_for='Book' where user_id=u and title='Read';
  insert into public.flow_proposals(user_id,kind,title,payload,confidence,from_area,created_at,updated_at)
    values(u,'task','Return','{"title":"Return","dueOn":"2027-01-04","dueAt":1799020800000}',1,'coach',1,1);
  insert into auth.users(email) values('erased@example.invalid');
  for u in select id from auth.users where email in ('keeper@example.invalid','erased@example.invalid') loop
    insert into public.sources(user_id,name,kind,size_bytes,status,chunk_count,created_at)
      values(u,'Saved','text',4,'ready',1,1) returning id into s;
    insert into public.source_chunks(user_id,source_id,ord,content) values(u,s,0,'Page');
    insert into public.source_links(user_id,source_id,url,status,created_at) values(u,s,'https://example.invalid','ready',1);
  end loop;
end $$;
