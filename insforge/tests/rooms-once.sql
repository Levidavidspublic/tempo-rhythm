-- On a local database after migrations, including the undo/reapply round.
begin;
do $$
declare
  person uuid := gen_random_uuid();
  other uuid := gen_random_uuid();
  rid uuid;
  aid uuid;
  first_id uuid := gen_random_uuid();
  next_id uuid := gen_random_uuid();
  send jsonb;
  input jsonb;
  started timestamptz;
  receipt jsonb;
  msg jsonb;
  attempt jsonb;
  who text;
begin
  insert into auth.users(id,email,email_verified) values
    (person,person||'@example.invalid',true),(other,other||'@example.invalid',true);
  update public.account_gate set approval_status='approved' where user_id in (person,other);
  rid := (public.room(person,'create','{"title":"Seeds"}')#>>'{room,id}')::uuid;
  input := jsonb_build_object('room',rid,'handle','coach');
  aid := (public.room(person,'add_agent',input||'{"display_name":"Coach","kind":"builtin"}')#>>'{agent,id}')::uuid;
  send := input||jsonb_build_object('sender_kind','human','body','Seeds שלום','request_id',gen_random_uuid());
  receipt := public.room(person,'post',send)->'message';
  assert receipt->>'body'='Seeds שלום';
  insert into public.room_messages(user_id,room_id,sender_kind,body)
    select person,rid,'human','Later '||i from generate_series(1,201) i;
  assert public.room(person,'post',send)=jsonb_build_object('message',receipt,'replayed',true);
  assert public.room(person,'post',send||'{"body":"changed"}')->>'error'='request_conflict';
  assert public.room(other,'post',send)->>'message' is null;
  assert public.room(other,'get',input)->>'room' is null;
  assert public.room(other,'post',send||jsonb_build_object('room',
    public.room(other,'create','{"title":"Their room"}')#>>'{room,id}'))->>'message' is not null;
  assert public.room(person,'post',send-'request_id')->'message' <> public.room(person,'post',send-'request_id')->'message';

  input := input||jsonb_build_object('agent_id',aid,'turn_id',first_id,'status','working');
  perform public.room(person,'set_status',input);
  perform public.room(person,'set_status',input||jsonb_build_object('turn_id',next_id));
  assert public.room(person,'heartbeat',input)->>'ok'='true';
  assert public.room(person,'stop',input)->'turns'=jsonb_build_array(first_id);
  select updated_at into started from public.room_agents where id=aid;
  msg := input||'{"sender_kind":"agent","sender_handle":"coach","body":"late","status":"idle"}';
  foreach attempt in array array[msg,msg||'{"sender_kind":"system","sender_handle":null,"status":"failed"}',
    msg||'{"sender_kind":"system","sender_handle":null,"status":"offline"}'] loop
    assert public.room(person,'post',attempt)->>'error'='stopped';
    assert public.room(other,'post',attempt||jsonb_build_object('turn_id',next_id))->>'message' is null;
  end loop;
  assert not exists(select from public.room_messages where room_id=rid and body='late');
  assert public.room(person,'heartbeat',input)->>'ok'='false';
  assert public.room(person,'stop',input)->'turns'='[]';
  input := input||jsonb_build_object('turn_id',next_id);
  assert public.room(other,'heartbeat',input)->>'ok'='false';
  assert public.room(other,'stop',input)->'turns'='[]';
  assert public.room(other,'set_status',input)->>'ok'='false';
  assert public.room(person,'heartbeat',input)->>'ok'='true';
  assert public.room(person,'set_status',(input-'turn_id')||'{"from_status":"waiting","status":"idle"}')->>'ok'='false';
  assert (select updated_at=started and turns ? next_id::text and turns-next_id::text='{}' from public.room_agents where id=aid);
  assert (select busy from public.updates_agents(person) where agent=aid);
  update public.room_agents set turns=jsonb_build_object(next_id::text,clock_timestamp()-interval '1 second') where id=aid;
  assert public.room(person,'heartbeat',input)->>'ok'='false';
  assert public.room(person,'post',msg||jsonb_build_object('turn_id',next_id))->>'error'='stopped';
  perform public.room(person,'get',input);
  perform public.room(person,'get',input);
  assert (select not busy and ended='offline' from public.updates_agents(person) where agent=aid);
  assert (select count(*)=1 from public.room_messages where room_id=rid and sender_kind='system'
    and body='@coach did not answer. You can ask again.');
  assert not exists(select from public.room_messages where room_id=rid and body='late');
  -- Stop all open turns. A stale completion never changes the next one.
  perform public.room(person,'set_status',input);
  perform public.room(person,'set_status',input||jsonb_build_object('turn_id',first_id));
  attempt := public.room(person,'stop',input-'turn_id')->'turns';
  assert jsonb_array_length(attempt)=2 and attempt @> jsonb_build_array(first_id,next_id);
  assert public.room(person,'stop',input-'turn_id')->'turns'='[]';
  assert public.room(person,'post',msg)->>'error'='stopped';
  assert (select status='idle' and turns='{}' from public.room_agents where id=aid);
  -- Expiry is local to one question. The last failure decides the final status.
  perform public.room(person,'set_status',input);
  update public.room_agents set turns=turns||jsonb_build_object(first_id::text,clock_timestamp()-interval '1 second')
    where id=aid;
  assert public.room(person,'heartbeat',input)->>'ok'='true';
  assert (select busy from public.updates_agents(person) where agent=aid);
  assert public.room(person,'post',msg)->>'error'='stopped';
  assert public.room(person,'post',input||'{"sender_kind":"system","status":"failed","body":"Try again."}')
    #>>'{message,body}'='Try again.';
  assert (select status='failed' and turns='{}' from public.room_agents where id=aid);
  -- A signed webhook that accepted the call may reply after the worker is gone.
  perform public.room(person,'add_agent',jsonb_build_object('room',rid,'handle','hook','kind','webhook','display_name','Hook'));
  input := jsonb_build_object('room',rid,'handle','hook','status','working','turn_id',gen_random_uuid());
  perform public.room(person,'set_status',input);
  perform public.room(person,'set_status',input||'{"phase":"callback"}');
  update public.room_agents set updated_at=clock_timestamp()-interval '1 day' where room_id=rid and handle='hook';
  perform public.room(person,'get',input);
  assert (select busy from public.updates_agents(person) where room=rid and handle='hook');
  msg := input||'{"phase":"callback","sender_kind":"agent","sender_handle":"hook","body":"Hook reply","status":"idle"}';
  assert public.room(person,'post',msg-'turn_id')->>'error'='stopped';
  assert public.room(person,'post',msg)#>>'{message,body}'='Hook reply';
  assert public.room(person,'post',msg)->>'error'='stopped';
  assert (select count(*)=1 from public.room_messages where room_id=rid and sender_handle='hook');
  foreach who in array array['anon','authenticated'] loop
    assert not has_function_privilege(who,'public.room(uuid,text,jsonb)','execute');
    assert not has_function_privilege(who,'public.room_before_once(uuid,text,jsonb)','execute');
    assert not has_table_privilege(who,'public.room_agents','select,insert,update,delete');
    assert not has_table_privilege(who,'public.room_messages','select,insert,update,delete');
  end loop;
end $$;
rollback;
