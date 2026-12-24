-- Run on a disposable database after the migrations. It keeps its rows, for a separate readback.
create temp table who(name text primary key, id uuid not null default gen_random_uuid());
insert into who(name) values('admin'),('stranger'),('listed'),('declined'),('both'),('tester'),('robot'),('unproven');
create function pg_temp.who(n text) returns uuid language sql stable as $$ select id from who where name=n $$;
create function pg_temp.mail(n text) returns text language sql stable as $$ select n||'-access@example.invalid' $$;
create function pg_temp.status(n text) returns text language sql stable as $$
  select approval_status from public.account_gate where user_id=pg_temp.who(n) $$;
create function pg_temp.hash(n text) returns text language sql immutable as $$
  select 'scrypt$16384$8$1$c2FsdA$'||n $$;
create function pg_temp.signs_up(n text) returns void language sql as $$
  insert into auth.users(id,email,email_verified) values(pg_temp.who(n),pg_temp.mail(n),n <> 'unproven') $$;
select pg_temp.signs_up('admin'), pg_temp.signs_up('tester');
update public.account_gate set approval_status='approved' where user_id in (pg_temp.who('admin'),pg_temp.who('tester'));
update public.account_gate set role='admin' where user_id=pg_temp.who('admin');

do $$
declare
  zero uuid := '00000000-0000-0000-0000-000000000000';
  boss uuid := pg_temp.who('admin');
  r jsonb;
  o text;
begin
  -- Only an admin.
  foreach o in array array['admin_list','approve','decline','preapprove_email','agent_set_password','agent_sign_out_all',
      'agent_switch','agent_visits','agent_reset_data'] loop
    assert public.flow_access(pg_temp.who('tester'),o,'{"email":"x@example.invalid"}')->>'error'='forbidden', o;
  end loop;
  assert public.flow_access(pg_temp.who('tester'),'me','{}')='{"state":"in","admin":false}';
  assert public.flow_access(boss,'me','{}')='{"state":"in","admin":true}';
  -- No signed-in person can ask for the server's own work.
  foreach o in array array['attempt','admit','agent_login','agent_open','agent_seen'] loop
    assert public.flow_access(boss,o,'{}')->>'error'='validation', o;
  end loop;

  -- A stranger waits. Being on the landing page's list changes nothing.
  insert into public.waitlist_signups(email,source) values(pg_temp.mail('stranger'),'coming-soon'),(pg_temp.mail('listed'),'coming-soon'),
    ('Mixed-Access@Example.invalid','coming-soon');
  perform pg_temp.signs_up('stranger');
  assert public.flow_access(zero,'admit',jsonb_build_object('id',pg_temp.who('stranger')))='{"admitted":false}';
  assert pg_temp.status('stranger')='pending';
  assert public.flow_access(pg_temp.who('stranger'),'me','{}')->>'state'='waiting';
  assert public.flow_access(pg_temp.who('stranger'),'admin_list','{}')->>'error'='approval';
  r := public.flow_access(boss,'admin_list','{}');
  assert (select count(*) from jsonb_array_elements(r->'people') p where p->>'email'=pg_temp.mail('stranger'))=1, 'one line for one person';
  assert (select p->>'id' from jsonb_array_elements(r->'people') p where p->>'email'=pg_temp.mail('listed')) is null;
  assert (select count(*) from jsonb_array_elements(r->'people') p where p->>'email'='mixed-access@example.invalid')=1;
  assert (select array_agg((p->>'at')::bigint)=array_agg((p->>'at')::bigint order by (p->>'at')::bigint desc) from jsonb_array_elements(r->'people') p), 'newest first';
  assert not exists(select from jsonb_array_elements(r->'people') p where p->>'email'=pg_temp.mail('admin'));
  assert public.flow_access(boss,'approve',jsonb_build_object('id',pg_temp.who('stranger')))#>>'{person,state}'='approved';
  assert pg_temp.status('stranger')='approved';

  -- Approving an email without an account makes it pre-approved. It gets in once it is verified.
  assert public.flow_access(boss,'approve',jsonb_build_object('email',' '||upper(pg_temp.mail('listed'))))#>>'{person,state}'='approved';
  perform pg_temp.signs_up('listed');
  assert pg_temp.status('listed')='pending', 'not before the check';
  assert public.flow_access(zero,'admit',jsonb_build_object('id',pg_temp.who('listed')))='{"admitted":true}';
  assert pg_temp.status('listed')='approved';
  perform public.flow_access(boss,'preapprove_email',jsonb_build_object('email',pg_temp.mail('unproven')));
  perform pg_temp.signs_up('unproven');
  assert public.flow_access(zero,'admit',jsonb_build_object('id',pg_temp.who('unproven')))='{"admitted":false}', 'a verified email only';

  -- Declined stays out: before an account, after one, on the list, and with the old setting's write.
  perform public.flow_access(boss,'preapprove_email',jsonb_build_object('email',pg_temp.mail('both')));
  perform public.flow_access(boss,'decline',jsonb_build_object('email',pg_temp.mail('both')));
  assert public.flow_access(boss,'preapprove_email',jsonb_build_object('email',pg_temp.mail('both')))->>'error'='conflict';
  perform pg_temp.signs_up('both');
  assert pg_temp.status('both')='revoked';
  update public.account_gate set approval_status='approved',approval_updated_by='beta-allowlist'
    where user_id=pg_temp.who('both') and approval_status='pending';
  perform public.flow_access(zero,'admit',jsonb_build_object('id',pg_temp.who('both')));
  assert pg_temp.status('both')='revoked';
  assert public.flow_access(pg_temp.who('both'),'me','{}')->>'error'='approval';
  perform pg_temp.signs_up('declined');
  perform public.flow_access(boss,'decline',jsonb_build_object('id',pg_temp.who('declined')));
  assert public.flow_access(boss,'preapprove_email',jsonb_build_object('email',pg_temp.mail('declined')))->>'error'='conflict';
  -- Even with the list row set by hand.
  update public.access_emails set state='approved' where email=pg_temp.mail('declined');
  perform public.flow_access(zero,'admit',jsonb_build_object('id',pg_temp.who('declined')));
  assert pg_temp.status('declined')='revoked';
  -- A yes on their own line is the way back.
  assert public.flow_access(boss,'approve',jsonb_build_object('id',pg_temp.who('declined')))#>>'{person,state}'='approved';
  assert public.flow_access(boss,'decline',jsonb_build_object('id',boss))->>'error'='forbidden';
  assert public.flow_access(boss,'approve',jsonb_build_object('id',gen_random_uuid()))->>'error'='missing';
  assert public.flow_access(boss,'approve','{"email":"no"}')->>'error'='validation';
  assert public.flow_access(boss,'approve','{}')->>'error'='validation';

  -- Tries: the limit is per key, a refusal still counts, and the window ends.
  for n in 1..3 loop
    r := public.flow_access(zero,'attempt',jsonb_build_object('bucket','t','windowMs',60000,'keys',
      jsonb_build_array(jsonb_build_object('key',repeat('a',64),'limit',2),jsonb_build_object('key',repeat('b',64),'limit',9))));
    assert (r->>'ok')::boolean = (n < 3);
  end loop;
  assert public.flow_access(zero,'attempt',jsonb_build_object('bucket','t','windowMs',60000,'keys',
    jsonb_build_array(jsonb_build_object('key',repeat('b',64),'limit',9))))='{"ok":true}';
  update public.access_attempts set starts_at=starts_at-60001;
  assert public.flow_access(zero,'attempt',jsonb_build_object('bucket','t','windowMs',60000,'keys',
    jsonb_build_array(jsonb_build_object('key',repeat('a',64),'limit',2))))='{"ok":true}';
end $$;

do $$
declare
  zero uuid := '00000000-0000-0000-0000-000000000000';
  boss uuid := pg_temp.who('admin');
  bot uuid := pg_temp.who('robot');
  me jsonb := jsonb_build_object('id',pg_temp.who('robot'));
  s1 text := repeat('1',64);
  s2 text := repeat('2',64);
  r jsonb;
  t text;
begin
  perform pg_temp.signs_up('robot');
  -- Nobody's own account becomes an agent account.
  assert public.flow_access(boss,'agent_set_password',me||jsonb_build_object('hash',pg_temp.hash('one')))->>'error'='missing';
  assert public.flow_access(boss,'agent_set_password',jsonb_build_object('id',pg_temp.who('tester'),'isNew',true,'hash',pg_temp.hash('one')))->>'error'='conflict';
  assert public.flow_access(boss,'agent_set_password',me||jsonb_build_object('isNew',true,'hash','plain words'))->>'error'='validation';
  assert public.flow_access(boss,'agent_set_password',me||jsonb_build_object('isNew',true,'hash',pg_temp.hash('one')))->>'id'=bot::text;
  assert (select count(*) from public.tasks where user_id=bot and deleted_at is null)=3;
  assert not exists(select from jsonb_array_elements(public.flow_access(boss,'admin_list','{}')->'people') p where p->>'email'=pg_temp.mail('robot'));

  -- Only an agent account has a password.
  assert public.flow_access(zero,'agent_login',jsonb_build_object('email',pg_temp.mail('tester')))='{}';
  r := public.flow_access(zero,'agent_login',jsonb_build_object('email',pg_temp.mail('robot')));
  assert r->>'hash'=pg_temp.hash('one');
  -- A session that did not come through the password is no session.
  assert public.flow_access(zero,'agent_seen',me||jsonb_build_object('session',s1,'device','x'))='{"ok":false}';
  assert public.flow_access(zero,'agent_open',me||jsonb_build_object('session',s1,'device','x','hash',pg_temp.hash('old')))='{"ok":false}';

  -- The admin's browser is told, a tester's browser is not.
  perform public.flow_reach(boss,'subscribe',jsonb_build_object('endpoint','https://fcm.googleapis.com/fcm/send/admin','keys',
    jsonb_build_object('p256dh',repeat('A',87),'auth',repeat('A',22))));
  perform public.flow_reach(pg_temp.who('tester'),'subscribe',jsonb_build_object('endpoint','https://fcm.googleapis.com/fcm/send/tester','keys',
    jsonb_build_object('p256dh',repeat('A',87),'auth',repeat('A',22))));
  r := public.flow_access(zero,'agent_open',me||jsonb_build_object('session',s1,'device','Chrome on Linux','hash',pg_temp.hash('one')));
  assert r->>'ok'='true' and jsonb_array_length(r#>'{visit,targets}')=1 and r#>>'{visit,targets,0,endpoint}' like '%/admin';
  assert not public.flow_access(zero,'agent_seen',me||jsonb_build_object('session',s1,'device','x')) ? 'visit', 'one alert for one visit';
  update public.agent_accounts set seen_at=seen_at-1800001;
  assert public.flow_access(zero,'agent_seen',me||jsonb_build_object('session',s1,'device','Chrome on Linux')) ? 'visit', 'again after quiet';
  assert not public.flow_access(zero,'agent_seen',me||jsonb_build_object('session',s1,'device','x')) ? 'visit';
  assert (select count(*) from public.agent_visits where user_id=bot)=2;

  -- Never an admin, no admin work, no keys and no apps.
  assert public.flow_access(bot,'agent_visits','{}')->>'error'='forbidden';
  begin update public.account_gate set role='admin' where user_id=bot; raise exception 'agent is admin';
    exception when insufficient_privilege then null; end;
  begin update public.account_gate set legacy_convex_id=null where user_id=bot; raise exception 'agent lost its mark';
    exception when insufficient_privilege then null; end;
  begin perform public.ai_key(bot,'add',jsonb_build_object('id',gen_random_uuid(),'provider','custom','label','x','base_url','https://x.example',
      'models','["m"]'::jsonb,'sealed','x','hint','x')); raise exception 'agent key';
    exception when insufficient_privilege then null; end;
  begin perform public.connect_tokens(bot,'create','{"name":"x","prefix":"x","hash":"x"}'); raise exception 'agent token';
    exception when insufficient_privilege then null; end;
  foreach t in array array['ai_keys','mcp_tokens','oauth_pending','connections'] loop
    assert exists(select from pg_trigger where tgrelid=('public.'||t)::regclass and tgname='access_agent_refused'), t;
  end loop;

  -- The limit: set aside, taken, given back, recorded.
  assert public.flow_access(boss,'agent_switch',me||'{"limitUsd":5.01}')->>'error'='validation';
  assert public.flow_access(boss,'agent_switch',me||'{"limitUsd":-1}')->>'error'='validation';
  assert public.flow_access(boss,'agent_switch',me||'{"limitUsd":"1"}')->>'error'='validation';
  assert public.flow_access(boss,'agent_switch',me)->>'error'='validation';
  perform public.flow_access(boss,'agent_switch',me||'{"limitUsd":0.01}');
  assert public.ai_budget('reserve',jsonb_build_object('user_id',pg_temp.who('tester'),'usd',99))='{"ok":true,"hold":null}';
  r := public.ai_budget('reserve',jsonb_build_object('user_id',bot,'usd',0.006));
  assert r->>'ok'='true';
  assert public.ai_budget('reserve',jsonb_build_object('user_id',bot,'usd',0.006))='{"ok":false}';
  perform public.ai_budget('release',r);
  r := public.ai_budget('reserve',jsonb_build_object('user_id',bot,'usd',0.006));
  perform public.ai_budget('record',jsonb_build_object('user_id',bot,'hold',r->'hold','provider','x','model','y','cost_usd',0.004));
  assert public.access_agent_spent(bot)=0.004;
  assert public.ai_budget('record',jsonb_build_object('user_id',bot,'provider','fake','model','fake','cost_usd',0,'estimate',0.006))->>'ok'='true';
  assert public.ai_budget('record',jsonb_build_object('user_id',bot,'provider','fake','model','fake','cost_usd',0,'estimate',0.0001))='{"ok":false}';
  assert public.access_agent_spent(bot)=0.01;
  assert (public.ai_budget('spent_today','{}')->>'usd')::numeric=0.004, 'fake charges are not the site''s';
  r := public.flow_access(boss,'agent_visits','{}');
  assert (r#>>'{visits,0,costUsd}')::numeric=0.01 and r#>>'{visits,0,kind}'='again' and r#>>'{visits,1,device}'='Chrome on Linux';
  assert (r#>>'{agents,0,spentTodayUsd}')::numeric=0.01 and not (r::text like '%scrypt%');

  -- Out at once: everywhere, switched off, and with a new password. An old session never wakes up again.
  perform public.flow_access(boss,'agent_sign_out_all',me);
  assert public.flow_access(zero,'agent_seen',me||jsonb_build_object('session',s1,'device','x'))='{"ok":false}';
  assert (select is_active from public.account_gate where user_id=bot) is false;
  assert public.flow_access(zero,'agent_open',me||jsonb_build_object('session',s2,'device','x','hash',pg_temp.hash('one')))->>'ok'='true';
  assert public.flow_access(zero,'agent_seen',me||jsonb_build_object('session',s1,'device','x'))='{"ok":false}';
  assert public.flow_access(zero,'agent_seen',me||jsonb_build_object('session',s2,'device','x'))->>'ok'='true';
  perform public.flow_access(boss,'agent_switch',me||'{"on":false}');
  assert public.flow_access(zero,'agent_seen',me||jsonb_build_object('session',s2,'device','x'))='{"ok":false}';
  assert public.flow_access(zero,'agent_login',jsonb_build_object('email',pg_temp.mail('robot')))='{}';
  assert public.ai_budget('reserve',jsonb_build_object('user_id',bot,'usd',0.0001))='{"ok":false}';
  perform public.flow_access(boss,'agent_switch',me||'{"on":true,"limitUsd":5}');
  assert public.flow_access(zero,'agent_seen',me||jsonb_build_object('session',s2,'device','x'))='{"ok":false}';
  perform public.flow_access(zero,'agent_open',me||jsonb_build_object('session',s2,'device','x','hash',pg_temp.hash('one')));
  perform public.flow_access(boss,'agent_set_password',me||jsonb_build_object('hash',pg_temp.hash('two')));
  assert public.flow_access(zero,'agent_seen',me||jsonb_build_object('session',s2,'device','x'))='{"ok":false}';
  assert public.flow_access(zero,'agent_open',me||jsonb_build_object('session',s2,'device','x','hash',pg_temp.hash('one')))='{"ok":false}';

  -- Made-up data goes back to the start, and only the agent's.
  insert into public.tasks(user_id,title,status,priority,created_at,updated_at) values
    (bot,'Left over','todo','low',1,1),(pg_temp.who('tester'),'Mine','todo','low',1,1);
  perform public.flow_access(boss,'agent_reset_data',me);
  assert (select count(*) from public.tasks where user_id=bot and deleted_at is null)=3;
  assert not exists(select from public.tasks where user_id=bot and title='Left over' and deleted_at is null);
  assert (select count(*) from public.notes where user_id=bot and deleted_at is null)=1;
  assert exists(select from public.tasks where user_id=pg_temp.who('tester') and title='Mine' and deleted_at is null);
  assert public.flow_access(boss,'agent_reset_data',jsonb_build_object('id',pg_temp.who('tester')))->>'error'='missing';
end $$;

-- A browser reaches none of it.
do $$
declare t text; f record;
begin
  foreach t in array array['access_emails','access_attempts','agent_accounts','agent_visits','agent_holds'] loop
    assert not has_table_privilege('anon','public.'||t,'select,insert,update,delete'), t;
    assert not has_table_privilege('authenticated','public.'||t,'select,insert,update,delete'), t;
    assert (select relrowsecurity from pg_class where oid=('public.'||t)::regclass), t;
  end loop;
  for f in select oid,proname from pg_proc where pronamespace='public'::regnamespace and (proname like 'access\_%' or proname in ('flow_access','ai_budget')) loop
    assert not has_function_privilege('anon',f.oid,'execute') and not has_function_privilege('authenticated',f.oid,'execute'), f.proname;
  end loop;
end $$;
