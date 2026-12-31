begin;
select set_config('test.coach',:'owner_id',true),set_config('test.other',:'other_id',true);
set local role project_admin;
do $$
declare
  u uuid := current_setting('test.coach')::uuid;
  b uuid := current_setting('test.other')::uuid;
  one uuid := gen_random_uuid();
  two uuid := gen_random_uuid();
  a jsonb := jsonb_build_object('turn',gen_random_uuid(),'user','Plan a picnic','title','Picnic');
  first jsonb;
  row1 jsonb;
  seen jsonb;
begin
  -- Everything here runs on one connection. Each claim number is a request of its own.
  first := public.chat_thread(u,'begin',a || jsonb_build_object('claim',one));
  assert first->>'claimed'='true';
  a := a || jsonb_build_object('id',first->>'id');
  assert public.chat_thread(u,'begin',a || jsonb_build_object('claim',two))->>'claimed'='false';
  assert public.chat_thread(u,'begin',a || jsonb_build_object('claim',one))->>'claimed'='true';
  assert not public.chat_thread(u,'begin',a) ? 'claimed';
  -- Asking again and again leaves the chat as it was.
  select to_jsonb(c) into seen from public.conversations c where id=(a->>'id')::uuid;
  perform pg_sleep(0.01);
  assert public.chat_thread(u,'waiting',a)->>'waiting'='true';
  assert (select to_jsonb(c)=seen from public.conversations c where id=(a->>'id')::uuid);
  assert public.chat_thread(u,'waiting',a || jsonb_build_object('claim',two))->>'waiting'='true';
  assert public.chat_thread(u,'waiting',a || jsonb_build_object('claim',one))->>'waiting'='false';
  assert public.chat_thread(b,'waiting',a)->>'waiting'='false';
  -- Another request and another person cannot give the turn back. The holder can, once.
  assert public.chat_thread(u,'release',a || jsonb_build_object('claim',two))->>'released'='false';
  assert public.chat_thread(b,'release',a || jsonb_build_object('claim',one))->>'released'='false';
  assert public.chat_thread(u,'waiting',a)->>'waiting'='true';
  assert public.chat_thread(u,'release',a || jsonb_build_object('claim',one))->>'released'='true';
  assert public.chat_thread(u,'release',a || jsonb_build_object('claim',one))->>'released'='false';
  assert (select status='failed' and claim is null from public.chat_requests where user_id=u and request_key=a->>'turn');
  assert public.chat_thread(u,'waiting',a)->>'waiting'='false';
  -- A turn that was given back is taken at once, with the same question.
  row1 := public.chat_thread(u,'begin',a || jsonb_build_object('claim',two));
  assert row1->>'claimed'='true' and row1->>'question'=first->>'question';
  -- A lost request holds the turn until its own time is over.
  update public.chat_requests set generation_lease_expires_at_ms=1 where user_id=u and request_key=a->>'turn';
  assert public.chat_thread(u,'waiting',a)->>'waiting'='false';
  assert public.chat_thread(u,'begin',a || jsonb_build_object('claim',one,'lease',90000))->>'claimed'='true';
  assert (select generation_lease_expires_at_ms-updated_at=90000 from public.chat_requests where user_id=u and request_key=a->>'turn');
  assert public.chat_thread(u,'begin',a || jsonb_build_object('claim',two))->>'claimed'='false';
  -- A finished turn stays finished. The next request gets its answer.
  perform public.chat_thread(u,'finish',a || '{"assistant":"Choose a park.","model":"fake","intensity":"fast","provider":"fake"}');
  assert public.chat_thread(u,'release',a || jsonb_build_object('claim',one))->>'released'='false';
  assert public.chat_thread(u,'waiting',a)->>'waiting'='false';
  row1 := public.chat_thread(u,'begin',a || jsonb_build_object('claim',two));
  assert row1->>'answer'='Choose a park.' and not row1 ? 'claimed';
  assert (select count(*)=1 from public.chat_requests where user_id=u and request_key=a->>'turn' and status='completed');
  assert (select count(*)=2 from public.messages where user_id=u and coach_turn=(a->>'turn')::uuid);
  begin
    perform public.chat_thread(null,'release',a || jsonb_build_object('claim',one));
    assert false;
  exception when insufficient_privilege then null;
  end;
  assert not has_function_privilege('authenticated','public.chat_thread(uuid,text,jsonb)','execute');
end $$;
rollback;
