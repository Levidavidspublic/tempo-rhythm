begin;
do $$
declare
  u uuid := gen_random_uuid();
  k uuid := gen_random_uuid();
  chat text := gen_random_uuid()::text;
  item jsonb := '{"kind":"task","title":"Paper","payload":{"title":"Paper"},"confidence":1}';
  batch jsonb := jsonb_build_object('replaceChat',true,'from',jsonb_build_object('area','coach','id',chat),'items',jsonb_build_array(item,item));
  plan jsonb := jsonb_build_array(jsonb_build_object('id',k,'title','Paper','due_at',1,'due_on','2030-01-02','time_estimate',14));
  result jsonb;
  prior uuid;
  quick uuid := gen_random_uuid();
  quick_plan jsonb;
begin
  insert into auth.users(id,email) values(u,u::text||'@example.invalid');
  update public.account_gate set approval_status='approved',is_active=true where user_id=u;
  update auth.users set email_verified=true where id=u;
  update public.profiles set onboarded_at=1 where user_id=u;
  perform set_config('request.jwt.claim.sub',u::text,true),set_config('request.jwt.claim.role','authenticated',true),
    set_config('request.jwt.claims',jsonb_build_object('sub',u,'role','authenticated')::text,true);
  result := public.flow_proposal(u,'propose',batch);
  prior := (result #>> '{proposals,0,id}')::uuid;
  assert prior is not null, result;
  perform public.flow_proposal(u,'propose',jsonb_set(batch,'{items,1}','{}'));
  assert (select count(*)=2 from public.flow_proposals where user_id=u and status='pending');
  perform public.flow_proposal(u,'propose',batch);
  assert (select count(*)=2 from public.flow_proposals where user_id=u and status='pending'), 'replaced both old cards';
  assert public.flow_proposal(u,'accept',jsonb_build_object('id',prior)) ? 'error';
  perform public.flow_proposal(u,'propose',batch-'replaceChat');
  assert (select count(*)=4 from public.flow_proposals where user_id=u and status='pending'), 'ordinary proposals stay open';
  perform public.flow_proposal(u,'propose',jsonb_set(batch,'{items}','[]'));
  assert not exists(select from public.flow_proposals where user_id=u and status='pending'), 'forget replaces the batch';
  assert not exists(select from public.tasks where user_id=u);
  assert public.flow_add_plan(plan)=array[k];
  assert public.flow_add_plan(plan)=array[k];
  assert (select time_estimate=14 and due_on='2030-01-02' from public.tasks where id=k);
  quick_plan := jsonb_build_array(jsonb_build_object('id',quick,'title','Tape','due_at',1,'do_on','2030-01-03'));
  assert public.flow_add_plan(quick_plan)=array[quick];
  assert public.flow_add_plan(quick_plan)=array[quick];
  assert (select do_on='2030-01-03' and due_on is null and due_at is null from public.tasks where id=quick);
  begin
    perform public.flow_add_plan(jsonb_set(plan,'{0,time_estimate}','0'));
    raise exception 'invalid minutes saved';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.flow_add_plan(jsonb_set(plan,'{0,project_id}',to_jsonb(gen_random_uuid())));
    raise exception 'invalid project saved';
  exception when no_data_found then null;
  end;
end $$;
rollback;
