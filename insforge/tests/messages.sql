begin;
update auth.users set email_verified=true where id in (:'owner_id',:'other_id');
update public.account_gate set approval_status='approved',is_active=true where user_id in (:'owner_id',:'other_id');
select set_config('messages.owner', :'owner_id',true),set_config('messages.other', :'other_id',true);
set local role project_admin;
do $$
declare
  server_id uuid:='00000000-0000-0000-0000-000000000000';
  person uuid:=current_setting('messages.owner');
  other uuid:=current_setting('messages.other');
  m jsonb:='{"channel":"mail","destination":"sample@example.invalid","challenge":"fixture","event":"one","text":"  Tea  "}';
  k uuid;
  stamp bigint:=floor(extract(epoch from now())*1000);
begin
  assert not has_function_privilege('authenticated','public.flow_messages(uuid,text,jsonb)','execute');
  assert not has_table_privilege('authenticated','public.message_links','select');
  assert not has_table_privilege('anon','public.message_items','select');
  assert public.flow_messages(person,'outbound','{}')?'error';
  assert public.flow_messages(other,'receive',m)?'error';
  perform public.flow_messages(person,'issue',m);
  update public.message_links set expires=now() where user_id=person;
  assert public.flow_messages(server_id,'redeem',m)?'error';
  update public.message_links set expires=now()+interval '10 minutes' where user_id=person;
  assert public.flow_messages(server_id,'redeem',m)?'linked';
  assert public.flow_messages(server_id,'redeem',m)?'error';
  assert public.flow_messages(server_id,'receive',m)?'saved';
  assert public.flow_messages(server_id,'receive',m)?'duplicate';
  assert public.flow_messages(person,'list','{}')#>>'{items,0,body}'='  Tea  ';
  assert public.flow_messages(other,'list','{}')->'items'='[]'::jsonb;
  select id into k from public.message_items where user_id=person;
  assert public.flow_messages(other,'archive',jsonb_build_object('id',k))?'error';
  assert public.flow_messages(person,'archive',jsonb_build_object('id',k))->'items'='[]'::jsonb;
  assert public.flow_messages(person,'restore',jsonb_build_object('id',k))#>>'{items,0,body}'='  Tea  ';
  insert into public.outreach_settings(user_id,timezone,created_at,updated_at,quiet_from,quiet_to)
    values(person,'UTC',stamp,stamp,(now() at time zone 'UTC')::time-interval '1 hour',(now() at time zone 'UTC')::time+interval '1 hour');
  insert into public.coach_outreach(user_id,kind,due_at,sent_at,body,state,once_key,created_at,updated_at)
    values(person,'morning',stamp,stamp,'Tea','sent','fixture',stamp,stamp);
  assert public.flow_messages(server_id,'outbound','{}')->'deliveries'='[]'::jsonb;
  perform public.flow_messages(person,'settings',m||'{"expected":"sample@example.invalid","morning":true,"reminders":false}'::jsonb);
  update public.message_links set changed=now()-interval '1 minute' where user_id=person;
  assert public.flow_messages(server_id,'outbound','{}')->'deliveries'='[]'::jsonb;
  update public.outreach_settings set quiet_from=quiet_to,quiet_to=quiet_from where user_id=person;
  assert public.flow_messages(server_id,'outbound','{}')#>>'{deliveries,0,text}'='Tea';
  assert public.flow_messages(server_id,'outbound','{}')->'deliveries'='[]'::jsonb;
  for i in 2..30 loop
    assert public.flow_messages(server_id,'receive',m||jsonb_build_object('event',i))?'saved';
  end loop;
  assert public.flow_messages(server_id,'receive',m||'{"event":"last"}'::jsonb)->>'error'='limit';
  perform public.flow_messages(person,'unlink',m);
  assert public.flow_messages(server_id,'receive',m)?'error';
end $$;
reset role;
-- Verify the cascade independently of the catalog-wide person-gone fixture.
insert into public.message_items(user_id,channel,event,body) values(:'other_id','mail','other','Tea');
delete from auth.users where id=:'owner_id';
do $$
begin
  assert not exists(select from public.message_items where user_id=current_setting('messages.owner')::uuid);
  assert not exists(select from public.message_links where user_id=current_setting('messages.owner')::uuid);
  assert exists(select from public.message_items where user_id=current_setting('messages.other')::uuid);
end $$;
rollback;
