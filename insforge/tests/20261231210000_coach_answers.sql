begin;
update public.account_gate set approval_status='approved',role='admin' where user_id=:'owner_id';
select set_config('test.coach',:'owner_id',true),set_config('test.other',:'other_id',true);
set local role project_admin;
do $$
declare
  u uuid := current_setting('test.coach')::uuid;
  b uuid := current_setting('test.other')::uuid;
  a jsonb := jsonb_build_object('turn',gen_random_uuid(),'user','Plan a picnic','title','Picnic');
  row1 jsonb := public.chat_thread(u,'begin',a);
begin
  assert row1->>'question' is not null;
  assert public.chat_thread(u,'begin',a)=row1;
  a := a || jsonb_build_object('id',row1->>'id');
  assert public.chat_thread(b,'begin',a)->>'id' is null;
  assert (select count(*) from public.messages where user_id=u and conversation_id=(row1->>'id')::uuid)=1;
  perform public.chat_thread(u,'finish',a || '{"assistant":"Choose a park.","model":"fake","intensity":"fast","provider":"fake"}');
  assert public.chat_thread(u,'begin',a)->>'answer'='Choose a park.';
  assert public.coach_check(b,'reserve')->>'admin'='false';
  perform public.coach_receipt('email',u);
  perform public.coach_receipt('email',b);
  assert not exists(select 1 from public.coach_receipts where user_id=b);
  assert public.coach_check(u,'read')->>'email' is not null;
  insert into public.push_subscriptions(id,user_id,endpoint,keys,created_at)
    values((a->>'turn')::uuid,u,'https://push.example.invalid/test','{}',1);
  perform public.coach_receipt('push',(a->>'turn')::uuid);
  assert public.coach_check(u,'read')->>'push' is not null;
  for i in 1..10 loop
    assert public.coach_check(u,'reserve')->>'limited' is null;
  end loop;
  assert public.coach_check(u,'reserve')->>'limited'='true';
  assert public.coach_check(u,'good')->>'lastGood' is not null;
end $$;
rollback;

