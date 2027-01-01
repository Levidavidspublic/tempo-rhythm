begin;
set local role project_admin;
do $$
declare
  chatter uuid := gen_random_uuid();
  boss uuid := gen_random_uuid();
  guest uuid := gen_random_uuid();
  mail text := 'guest-owner@example.invalid';
  r jsonb;
  now_ms bigint := public.access_ms();
begin
  assert not has_function_privilege('authenticated','public.part_owner(uuid,text,jsonb)','execute');
  assert not has_function_privilege('anon','public.part_owner(uuid,text,jsonb)','execute');
  insert into auth.users(id,email,email_verified) values(boss,'boss-owner@example.invalid',true),(guest,mail,true);
  insert into public.age_statements(user_id,confirmed_at) values(guest,now());
  update public.account_gate set role='admin',approval_status='approved' where user_id=boss;
  update public.account_gate set approval_status='pending' where user_id=guest;
  assert public.part_owner(guest,'read','{}')->>'error'='forbidden';
  insert into public.focus_blocks(user_id,label,started_at_ms,duration_ms,created_at,updated_at)
    values(guest,'private words',now_ms,100,now_ms,now_ms);
  r := public.part_owner(boss,'approve',jsonb_build_object('email',mail));
  assert r->>'stamp' is not null and r->>'today'='1' and r->>'week'='1',r::text;
  assert r::text not like '%private words%';
  assert public.part_owner(guest,'read','{}')->>'error'='forbidden';
  assert public.part_owner(boss,'undo',jsonb_build_object('email',mail,'stamp',0))->>'error'='conflict';
  r := public.part_owner(boss,'undo',jsonb_build_object('email',mail,'stamp',r->'stamp'));
  assert exists(select from public.access_people() where email=mail and state='waiting');
  insert into public.waitlist_signups(email) values('wait-owner@example.invalid');
  r := public.part_owner(boss,'approve','{"email":"wait-owner@example.invalid"}');
  assert r->>'stamp' is not null;
  perform public.part_owner(boss,'undo',jsonb_build_object('email','wait-owner@example.invalid','stamp',r->'stamp'));
  assert exists(select from public.access_people() where email='wait-owner@example.invalid' and state='waiting');
  -- Undo must also fail closed when signup has already admitted the new account.
  r := public.part_owner(boss,'approve','{"email":"wait-owner@example.invalid"}');
  insert into auth.users(email,email_verified) values('wait-owner@example.invalid',true) returning id into chatter;
  insert into public.age_statements(user_id,confirmed_at) values(chatter,now());
  perform public.flow_access('00000000-0000-0000-0000-000000000000','admit',jsonb_build_object('id',chatter));
  assert public.part_owner(boss,'undo',jsonb_build_object('email','wait-owner@example.invalid','stamp',r->'stamp'))->>'error'='conflict';
  chatter := gen_random_uuid();
  insert into auth.users(id,email,email_verified) values(chatter,'chat-owner@example.invalid',false);
  update public.account_gate set approval_status='approved' where user_id=chatter;
  assert public.part_owner(boss,'read','{}')->>'mail' is null;
  now_ms := public.access_ms();
  update auth.users set email_verified=true where id=chatter;
  perform public.chat_thread(chatter,'save','{"title":"private words","user":"private words","assistant":"private reply","provider":"fake","intensity":"fast"}');
  r := public.part_owner(boss,'read','{}');
  raise notice 'after verification and chat: today %, week %, mail %, chat failures %',
    r->'today',r->'week',r->'mail',r->'chatFailures';
  assert r->>'today'='1' and r->>'week'='1';
  assert (r->>'mail')::bigint between now_ms and (r->>'at')::bigint;
  assert r->>'chatFailures' is null;
  assert r::text not like '%private%';
  update auth.users set profile='{"name":"new"}',updated_at=clock_timestamp() where id=chatter;
  update public.messages set deleted_at=public.access_ms() where user_id=chatter and role='user';
  assert public.part_owner(boss,'read','{}')->'mail'=r->'mail';
  r := public.part_owner(boss,'read','{}');
  assert r->>'today'='0' and r->>'week'='0';
end $$;
rollback;
