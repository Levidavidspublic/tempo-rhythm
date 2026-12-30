begin;
do $$
declare
  one uuid:=gen_random_uuid(); two uuid:=gen_random_uuid(); link uuid; result jsonb; e jsonb;
begin
  assert not has_function_privilege('authenticated','public.plans_op(uuid,text,jsonb)','execute');
  assert not has_table_privilege('anon','public.plan_links','select');
  insert into auth.users(id,email,email_verified) values(one,'first@plans.invalid',true),(two,'next@plans.invalid',true);
  assert plans_op(one,'read','{}') ? 'denied';
  update account_gate set approval_status='approved' where user_id in (one,two);
  assert plans_op(one,'read','{}')->>'access'='essential';
  assert plans_op(one,'reserve','{"plan":"essential","paid":true}') ? 'denied';
  assert plans_op(one,'make','{}') ? 'denied';
  perform plans_op(one,'make',jsonb_build_object('boss',true,'plan','essential','percent',25,'cap',1,'expires',now()+interval '1 day'));
  select id into strict link from plan_links where creator=one;
  assert plans_op(two,'stop',jsonb_build_object('boss',true,'code',link)) ? 'denied';
  perform plans_op(one,'stop',jsonb_build_object('boss',true,'code',link));
  assert plans_op(two,'preview',jsonb_build_object('code',link)) ? 'denied';
  perform plans_op(one,'restart',jsonb_build_object('boss',true,'code',link));
  assert plans_op(two,'preview',jsonb_build_object('code',link)) ? 'ok';
  assert plans_op(one,'preview',jsonb_build_object('code',link)) ? 'denied';
  perform plans_op(two,'undo',jsonb_build_object('code',link));
  update plan_prices set price_id='pri_example', approved=true where plan='essential';
  result:=plans_op(two,'reserve',jsonb_build_object('paid',true,'plan','essential','code',link));
  assert result->>'percent'='25';
  assert plans_op(two,'reserve','{"paid":true,"plan":"essential"}') ? 'denied';
  perform plans_op(two,'attach',jsonb_build_object('id',result->>'id','txn','txn_example'));
  e:=jsonb_build_object('txn','txn_example','price','pri_example','event','evt_one','sub','sub_example',
    'occurred',now(),'changed',now(),'state','active','ends',now()+interval '1 month','stopping',false);
  perform plans_op(null,'bind',e);
  perform plans_op(null,'event',e);
  perform plans_op(null,'event',e);
  assert plans_op(two,'read','{"paid":true}')->>'access'='essential';
  assert plans_op(one,'receipt',e)->>'ok'='false';
  assert plans_op(two,'receipt',e)->>'ok'='true';
  perform plans_op(null,'event',(e-'txn')||jsonb_build_object('event','evt_two','changed',now()+interval '1 hour','state','canceled'));
  perform plans_op(null,'event',e||'{"event":"evt_old","txn":"txn_old"}'::jsonb);
  assert plans_op(two,'read','{"paid":true}')->>'access'='free';
  assert (select count(*) from plan_events where event like 'evt_%')=3;
  delete from auth.users where id=two;
  assert not exists(select from plan_events where event='evt_one');
  assert not exists(select from plan_orders where user_id=two);
  delete from auth.users where id=one;
  assert not exists(select from plan_links where id=link);
end $$;
rollback;
