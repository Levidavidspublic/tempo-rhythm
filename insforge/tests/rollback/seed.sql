-- A real task fence and its linked task, a habit with two receipts, a
-- deadline, a waiting approval and two uploads without conversations.
do $$
declare
  u uuid;
  t uuid;
  n uuid;
  h uuid;
  s uuid;
  receipt uuid := gen_random_uuid();
  fence text := E'```json tempo\n{"type":"task","id":"blk_fixture","v":1,"data":{"status":"later","title":"Read"}}\n```';
begin
  insert into auth.users(email,email_verified) values('keeper@example.invalid',true) returning id into u;
  insert into public.habits(user_id,name,cadence,amount,unit,day_part,days_a_week,after_label,created_at,updated_at)
    values(u,'Read','daily',5,'pages','evening',4,'Dinner',1,1) returning id into h;
  insert into public.habit_entries(user_id,request_id,habit_id,local_date,action,total,prior,previous_write)
    values(u,receipt,h,current_date,'add',1,0,null),(u,gen_random_uuid(),h,current_date,'add',3,1,receipt);
  insert into public.tasks(user_id,title,status,priority,due_on,waiting_for,created_at,updated_at)
    values(u,'Read','todo','medium','2027-01-03','Book',1,1) returning id into t;
  insert into public.notes(user_id,title,body,resting_at,created_at,updated_at)
    values(u,'Reading',fence,123,1,1) returning id into n;
  insert into public.page_tasks values(u,n,'blk_fixture',t,fence,1);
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
