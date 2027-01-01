-- Run on a disposable database after the migrations. It keeps its rows, for a separate readback.
create temp table who(name text primary key, id uuid not null default gen_random_uuid());
insert into who(name) values('admin'),('stranger'),('listed'),('declined'),('both'),('tester'),('robot'),('unproven'),('unproven2');
create function pg_temp.who(n text) returns uuid language sql stable as $$ select id from who where name=n $$;
create function pg_temp.mail(n text) returns text language sql stable as $$ select n||'-access@example.invalid' $$;
create function pg_temp.status(n text) returns text language sql stable as $$
  select approval_status from public.account_gate where user_id=pg_temp.who(n) $$;
create function pg_temp.hash(n text) returns text language sql immutable as $$
  select 'scrypt$16384$8$1$c2FsdA$'||n $$;
create function pg_temp.signs_up(n text) returns void language sql as $$
  insert into auth.users(id,email,email_verified) values(pg_temp.who(n),pg_temp.mail(n),n not in ('unproven','unproven2'));
  insert into public.age_statements(user_id,confirmed_at) values(pg_temp.who(n),now()) $$;
-- What a browser reads with a token of this account, through row security.
create function pg_temp.sees(n text, t text, claims jsonb default '{}') returns integer language plpgsql as $$
declare k integer; caller name := current_user;
begin
  perform set_config('request.jwt.claim.sub',pg_temp.who(n)::text,true),
    set_config('request.jwt.claims',(jsonb_build_object('sub',pg_temp.who(n),'role','authenticated')||claims)::text,true);
  set local role authenticated;
  execute format('select count(*) from public.%I x where to_jsonb(x)->>''deleted_at'' is null',t) into k;
  -- Whoever runs this file goes on as themselves.
  execute format('set local role %I',caller);
  return k;
end $$;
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
  foreach o in array array['attempt','admit','agent_login','agent_open','agent_seen','agent_leave'] loop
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

  assert jsonb_array_length(public.flow_access(boss,'admin_list','{"limit":1}')->'people')=1 and public.flow_access(boss,'admin_list','{"limit":1}')->>'more'='true';
  assert public.flow_access(boss,'admin_list','{}')->>'more'='false' and public.flow_access(boss,'admin_list','{"limit":0}')->>'error'='validation';

  -- Approving an email without an account makes it pre-approved. It gets in once it is verified.
  assert public.flow_access(boss,'approve',jsonb_build_object('email',' '||upper(pg_temp.mail('listed'))))#>>'{person,state}'='approved';
  perform pg_temp.signs_up('listed');
  assert pg_temp.status('listed')='pending', 'not before the check';
  assert public.flow_access(zero,'admit',jsonb_build_object('id',pg_temp.who('listed')))='{"admitted":true}';
  assert pg_temp.status('listed')='approved';
  perform public.flow_access(boss,'preapprove_email',jsonb_build_object('email',pg_temp.mail('unproven')));
  perform pg_temp.signs_up('unproven');
  assert public.flow_access(zero,'admit',jsonb_build_object('id',pg_temp.who('unproven')))='{"admitted":false}', 'a verified email only';
  -- The other order: the unverified account is there first. A yes is about the email. The gate opens at the check.
  foreach o in array array['approve','preapprove_email'] loop
    r := public.flow_access(boss,o,jsonb_build_object('email',pg_temp.mail('unproven')));
    assert r#>>'{person,state}'='approved' and r#>>'{person,verified}'='false', o;
    assert pg_temp.status('unproven')='pending', o||' opened an unverified account';
  end loop;
  r := public.flow_access(boss,'approve',jsonb_build_object('id',pg_temp.who('unproven')));
  assert pg_temp.status('unproven')='pending' and pg_temp.sees('unproven','profiles')=0, 'no profile through row security';
  update auth.users set email_verified=true where id=pg_temp.who('unproven');
  assert public.flow_access(zero,'admit',jsonb_build_object('id',pg_temp.who('unproven')))='{"admitted":true}';
  assert pg_temp.sees('unproven','profiles')=1;
  -- Declined, still unverified, then a yes: again it waits for the check.
  perform pg_temp.signs_up('unproven2');
  perform public.flow_access(boss,'decline',jsonb_build_object('id',pg_temp.who('unproven2')));
  perform public.flow_access(boss,'approve',jsonb_build_object('id',pg_temp.who('unproven2')));
  assert pg_temp.status('unproven2')='pending';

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
  old jsonb := '{"iat":1000,"exp":9000000000,"jti":"token-of-the-first-visit"}';
  r jsonb;
  k jsonb;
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
  update public.agent_visits set seen_at=seen_at-1800001;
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
  assert public.ai_budget('reserve',jsonb_build_object('cap',5,'user_id',pg_temp.who('tester'),'usd',99))='{"ok":false}', 'the site''s limit is for everyone';
  assert public.ai_budget('reserve',jsonb_build_object('user_id',pg_temp.who('tester'),'usd',0.001))='{"ok":false}', 'no limit named, no room';
  -- Set aside for one person counts for the whole site, until it is given back or paid.
  r := public.ai_budget('reserve',jsonb_build_object('cap',5,'user_id',pg_temp.who('tester'),'usd',4.99));
  assert public.ai_budget('reserve',jsonb_build_object('cap',5,'user_id',boss,'usd',0.02))='{"ok":false}';
  assert public.ai_budget('reserve',jsonb_build_object('cap',5,'user_id',bot,'usd',0.002))->>'ok'='true', 'the agent fits in what is left';
  assert public.ai_budget('reserve',jsonb_build_object('cap',5,'user_id','','usd',0.0081))='{"ok":false}';
  assert public.ai_budget('reserve',jsonb_build_object('cap',5,'app','other','user_id',boss,'usd',5))->>'ok'='true', 'each app has its own';
  -- Midnight comes between: the day that made room pays.
  update public.ai_holds set day=day-1 where id=(r->>'hold')::uuid;
  perform public.ai_budget('record',jsonb_build_object('user_id',pg_temp.who('tester'),'hold',r->'hold','provider','x','model','y','cost_usd',4.9));
  assert (public.ai_budget('spent_today','{}')->>'usd')::numeric=0 and exists(select from public.ai_usage where cost_usd=4.9
    and day=(clock_timestamp() at time zone 'utc')::date-1);
  delete from public.ai_usage; delete from public.ai_holds;
  r := public.ai_budget('reserve',jsonb_build_object('cap',5,'user_id',bot,'usd',0.006));
  assert r->>'ok'='true';
  assert public.ai_budget('reserve',jsonb_build_object('cap',5,'user_id',bot,'usd',0.006))='{"ok":false}';
  perform public.ai_budget('release',r);
  r := public.ai_budget('reserve',jsonb_build_object('cap',5,'user_id',bot,'usd',0.006,'session',s1));
  perform public.ai_budget('record',jsonb_build_object('user_id',bot,'hold',r->'hold','provider','x','model','y','cost_usd',0.004));
  assert public.access_agent_spent(bot)=0.004;
  assert public.ai_budget('record',jsonb_build_object('user_id',bot,'provider','fake','model','fake','cost_usd',0,'estimate',0.006,'session',s1))->>'ok'='true';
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
  assert public.ai_budget('reserve',jsonb_build_object('cap',5,'user_id',bot,'usd',0.0001))='{"ok":false}';
  perform public.flow_access(boss,'agent_switch',me||'{"on":true,"limitUsd":5}');
  assert public.flow_access(zero,'agent_seen',me||jsonb_build_object('session',s2,'device','x'))='{"ok":false}';
  perform public.flow_access(zero,'agent_open',me||jsonb_build_object('session',s2,'device','x','hash',pg_temp.hash('one')));
  perform public.flow_access(boss,'agent_set_password',me||jsonb_build_object('hash',pg_temp.hash('two')));
  assert public.flow_access(zero,'agent_seen',me||jsonb_build_object('session',s2,'device','x'))='{"ok":false}';
  assert public.flow_access(zero,'agent_open',me||jsonb_build_object('session',s2,'device','x','hash',pg_temp.hash('one')))='{"ok":false}';

  -- The data itself ends with the session, also after the account opens again.
  perform public.flow_access(zero,'agent_open',me||jsonb_build_object('session',s1,'device','x','hash',pg_temp.hash('two')));
  assert pg_temp.sees('robot','tasks',old)=0, 'a token that no open session showed';
  perform public.flow_access(zero,'agent_seen',me||jsonb_build_object('session',s1,'device','x','token',old));
  assert pg_temp.sees('robot','tasks',old)=3 and pg_temp.sees('robot','tasks')=0, 'only the token of the open session';
  foreach t in array array['agent_sign_out_all','agent_set_password','agent_switch'] loop
    perform public.flow_access(boss,t,me||jsonb_build_object('on',false,'hash',pg_temp.hash('two')));
    assert pg_temp.sees('robot','tasks',old)=0, t;
    perform public.flow_access(boss,'agent_switch',me||'{"on":true}');
    s1 := encode(sha256(t::bytea),'hex');
    perform public.flow_access(zero,'agent_open',me||jsonb_build_object('session',s1,'device','x','hash',pg_temp.hash('two')));
    assert pg_temp.sees('robot','tasks',old)=0, 'an old token woke up after '||t;
    -- Issued in the very same second as the new one: the ended session's token, an emailed code's, and one without an id.
    k := old;
    old := old || jsonb_build_object('jti','token-after-'||t);
    perform public.flow_access(zero,'agent_seen',me||jsonb_build_object('session',s1,'device','x','token',old));
    assert pg_temp.sees('robot','tasks',old)=3;
    assert pg_temp.sees('robot','tasks',k)=0 and pg_temp.sees('robot','notes',k)=0, 'an old token woke up beside '||t;
    assert pg_temp.sees('robot','tasks',old||'{"jti":"from-an-emailed-code"}')=0, 'emailed code';
    assert pg_temp.sees('robot','tasks',old-'jti')=0, 'no id, no data';
  end loop;
  -- A token without an id of its own is never let in, even when an open session shows it.
  foreach k in array array[old-'jti',old||'{"jti":""}',old||'{"jti":null}',old||'{"jti":"short"}',old-'exp'] loop
    perform public.flow_access(zero,'agent_seen',me||jsonb_build_object('session',s1,'device','x','token',k));
    assert pg_temp.sees('robot','tasks',k)=0 and pg_temp.sees('robot','notes',k)=0, k::text;
  end loop;

  -- An ordinary sign-out closes this device's session, and leaves the other one alone.
  perform public.flow_access(zero,'agent_open',me||jsonb_build_object('session',s2,'device','Second','hash',pg_temp.hash('two')));
  k := old || '{"jti":"token-of-the-second-device"}';
  perform public.flow_access(zero,'agent_seen',me||jsonb_build_object('session',s2,'device','Second','token',k));
  assert public.flow_access(boss,'agent_leave',jsonb_build_object('session',s1))->>'error'='validation';
  perform public.flow_access(zero,'agent_leave',jsonb_build_object('session',s1));
  assert pg_temp.sees('robot','tasks',old)=0 and pg_temp.sees('robot','notes',old)=0, 'signed out';
  assert public.flow_access(zero,'agent_seen',me||jsonb_build_object('session',s1,'device','x','token',old))='{"ok":false}';
  assert pg_temp.sees('robot','tasks',k)=3 and pg_temp.sees('robot','notes',k)=1;
  perform public.flow_access(zero,'agent_leave',jsonb_build_object('session',s2));
  assert pg_temp.sees('robot','tasks',k)=0 and (select is_active from public.account_gate where user_id=bot) is false, 'nobody is left';
  perform public.flow_access(zero,'agent_leave',jsonb_build_object('session',repeat('9',64)));
  s1 := repeat('3',64);
  perform public.flow_access(zero,'agent_open',me||jsonb_build_object('session',s1,'device','x','hash',pg_temp.hash('two')));

  -- Two devices at once: each has its own money and its own last moment.
  s2 := repeat('4',64);
  perform public.flow_access(zero,'agent_open',me||jsonb_build_object('session',s2,'device','Third','hash',pg_temp.hash('two')));
  update public.agent_visits set seen_at=seen_at-1000000 where user_id=bot and is_open;
  r := public.ai_budget('reserve',jsonb_build_object('cap',5,'user_id',bot,'usd',0.02,'session',s1));
  perform public.ai_budget('record',jsonb_build_object('user_id',bot,'hold',r->'hold','provider','x','model','y','cost_usd',0.011));
  perform public.ai_budget('record',jsonb_build_object('user_id',bot,'provider','fake','model','fake','estimate',0.007,'session',s2));
  perform public.ai_budget('record',jsonb_build_object('user_id',bot,'provider','fake','model','fake','estimate',0.003));
  perform public.flow_access(zero,'agent_seen',me||jsonb_build_object('session',s1,'device','x'));
  r := public.flow_access(boss,'agent_visits','{}');
  assert (select (v->>'costUsd')::numeric from jsonb_array_elements(r->'visits') v where v->>'id'=(select id::text from public.agent_visits where session_hash=s1 and is_open))=0.011;
  assert (select (v->>'costUsd')::numeric from jsonb_array_elements(r->'visits') v where v->>'device'='Third')=0.007;
  assert (r#>>'{agents,0,backgroundUsd}')::numeric=0.003, 'work without a visit is not somebody''s';
  assert (select max(seen_at) filter (where session_hash=s1)-max(seen_at) filter (where session_hash=s2) from public.agent_visits where is_open)>=1000000;
  -- The quiet of one device is not broken by the other.
  update public.agent_visits set seen_at=seen_at-1800001 where session_hash=s1;
  perform public.flow_access(zero,'agent_seen',me||jsonb_build_object('session',s2,'device','Second'));
  assert public.flow_access(zero,'agent_seen',me||jsonb_build_object('session',s1,'device','x')) ? 'visit';
  assert not public.flow_access(zero,'agent_seen',me||jsonb_build_object('session',s2,'device','Second')) ? 'visit';

  -- Made-up data goes back to the start, and only the agent's.
  insert into public.tasks(user_id,title,status,priority,created_at,updated_at) values
    (bot,'Left over','todo','low',1,1),(pg_temp.who('tester'),'Mine','todo','low',1,1);
  insert into public.sources(user_id,name,kind,size_bytes,status,created_at) values
    (bot,'Agent upload','text',10,'ready',1),(pg_temp.who('tester'),'Mine','text',10,'ready',1);
  perform public.flow_access(boss,'agent_reset_data',me);
  assert not exists(select from public.sources where user_id=bot and archived_at is null);
  assert exists(select from public.sources where user_id=pg_temp.who('tester') and name='Mine' and archived_at is null);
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
  foreach t in array array['access_emails','access_attempts','agent_accounts','agent_visits','agent_tokens','ai_holds','ai_budget_days'] loop
    assert not has_table_privilege('anon','public.'||t,'select,insert,update,delete'), t;
    assert not has_table_privilege('authenticated','public.'||t,'select,insert,update,delete'), t;
    assert (select relrowsecurity from pg_class where oid=('public.'||t)::regclass), t;
  end loop;
  for f in select oid,proname from pg_proc where pronamespace='public'::regnamespace and (proname like 'access\_%' or proname in ('flow_access','ai_budget')) loop
    assert not has_function_privilege('anon',f.oid,'execute') and not has_function_privilege('authenticated',f.oid,'execute'), f.proname;
  end loop;
end $$;
