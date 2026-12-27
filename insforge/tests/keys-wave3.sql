\set ON_ERROR_STOP on
-- ai_key and flow_keys (docs/specs/tempo-wave/wave3.md, keys), on a real Postgres. Every "sealed" text here is invented.
begin;
select set_config('test.a', :'owner_id', true), set_config('test.b', :'other_id', true) \gset
set local role project_admin;

create function pg_temp.ok(value boolean, label text) returns void language plpgsql as $$
begin
  if value is not true then raise exception 'FAILED: %', label; end if;
end $$;
create function pg_temp.k(who text, op text, a jsonb) returns jsonb language sql as $$
  select public.ai_key(current_setting('test.' || who)::uuid, op, a)
$$;
create function pg_temp.f(who text, op text, a jsonb) returns jsonb language sql as $$
  select public.flow_keys(current_setting('test.' || who)::uuid, op, a)
$$;
create function pg_temp.new(n int, provider text, model text) returns jsonb language sql as $$
  select jsonb_build_object('id', '00000000-0000-4000-9000-' || lpad(n::text,12,'0'), 'provider', provider, 'label', 'Key ' || n,
    'base_url', 'https://llm.example.com/v1', 'models', jsonb_build_array(model), 'sealed', 'sealed-' || n, 'hint', lpad(n::text,4,'0'),
    'mark', md5('one ' || n) || md5('two ' || n))
$$;

-- A double tap makes one key, and the first one stays.
do $$
declare r jsonb; x jsonb := pg_temp.new(1,'deepinfra','m1');
begin
  perform pg_temp.ok(pg_temp.k('a','add',x)->>'id' = x->>'id', 'add');
  perform pg_temp.ok(pg_temp.k('a','add',x||'{"sealed":"second"}')->>'id' = x->>'id', 'the same add again');
  perform pg_temp.ok((select count(*)=1 and min(secret_ciphertext)='sealed-1' from public.ai_keys where id=(x->>'id')::uuid), 'one row');
  perform pg_temp.ok((select form_mark=x->>'mark' and version=1 from public.ai_keys where id=(x->>'id')::uuid), 'the mark is kept');
  r := pg_temp.k('a','list','{}');
  perform pg_temp.ok(jsonb_array_length(r->'keys')=1 and (r#>>'{keys,0,version}')='1', 'list has the version');
  perform pg_temp.ok(r::text not like '%sealed%', 'list has no sealed text');
  perform pg_temp.ok(r::text not like '%mark%' and r::text not like '%'||(x->>'mark')||'%', 'list has no mark');
end $$;

-- The same number with anything else in it is never a silent yes, and writes nothing.
do $$
declare x jsonb := pg_temp.new(1,'deepinfra','m1'); was public.ai_keys; is_now public.ai_keys; other jsonb;
begin
  select * into was from public.ai_keys where id=(x->>'id')::uuid;
  for other in select value from jsonb_array_elements(jsonb_build_array(
    jsonb_build_object('mark',repeat('a',64)), '{"mark":null}'::jsonb, '{"provider":"xai"}'::jsonb, '{"label":"Other"}'::jsonb,
    '{"base_url":"https://other.example.com/v1"}'::jsonb, '{"models":["m1","m2"]}'::jsonb, '{"hint":"zzzz"}'::jsonb)) loop
    perform pg_temp.ok(pg_temp.k('a','add',x||other) = '{"changed":true}', 'changed: '||other::text);
  end loop;
  perform pg_temp.ok(pg_temp.k('a','add',x-'mark') = '{"changed":true}', 'no mark is not the same');
  select * into is_now from public.ai_keys where id=(x->>'id')::uuid;
  perform pg_temp.ok(was = is_now, 'nothing was written');
  perform pg_temp.ok((select count(*)=1 from public.ai_keys where user_id=current_setting('test.a')::uuid), 'still one row');
  -- A mark is 64 hex characters, or nothing.
  begin
    perform pg_temp.k('a','add',pg_temp.new(40,'xai','m')||'{"mark":"a key"}');
    perform pg_temp.ok(false, 'a wrong mark must fail');
  exception when check_violation then null; end;
end $$;

-- Replace with a whole form changes all of it at once, with the version it saw. After it the first form is `changed`.
do $$
declare x jsonb := pg_temp.new(41,'xai','first'); y jsonb; r public.ai_keys;
begin
  perform pg_temp.k('a','add',x);
  y := jsonb_build_object('id',x->>'id','provider','custom','label','Second','base_url','https://second.example.com/v1',
    'models',jsonb_build_array('second'),'sealed','sealed-second','hint','2222');
  perform pg_temp.ok(pg_temp.k('b','replace',y)->>'missing' = 'true', 'B replaces no form of A');
  perform pg_temp.ok(pg_temp.k('a','replace',y||'{"version":2}') = '{"stale":true}', 'a wrong version');
  begin
    perform pg_temp.k('a','replace',y||'{"models":[],"version":1}');
    perform pg_temp.ok(false, 'no models must fail');
  exception when check_violation then null; end;
  select * into r from public.ai_keys where id=(x->>'id')::uuid;
  perform pg_temp.ok(r.provider='xai' and r.secret_ciphertext='sealed-41' and r.version=1, 'the first one stays');
  perform pg_temp.k('a','replace',y||'{"version":1}');
  select * into r from public.ai_keys where id=(x->>'id')::uuid;
  perform pg_temp.ok(r.provider='custom' and r.label='Second' and r.base_url='https://second.example.com/v1' and r.model_list='["second"]'
    and r.secret_ciphertext='sealed-second' and r.secret_hint='2222' and r.version=2 and r.form_mark is null, 'all of it changed');
  perform pg_temp.ok(pg_temp.k('a','add',x) = '{"changed":true}', 'the first form arrives late');
  perform pg_temp.k('a','remove',jsonb_build_object('id',x->>'id'));
  perform pg_temp.ok(pg_temp.k('a','add',x) = '{"changed":true}', 'a removed key does not come back');
  perform pg_temp.ok((select deleted_at is not null and secret_ciphertext is null and form_mark is null from public.ai_keys where id=(x->>'id')::uuid), 'it stays empty');
end $$;

-- One form, sent again with a higher turn. Its own row takes the new form. A row that somebody else changed never does.
do $$
declare x jsonb := pg_temp.new(42,'xai','first')||'{"turn":1}'; y jsonb; r public.ai_keys; was public.ai_keys;
 the_id jsonb := jsonb_build_object('id',x->>'id'); other text;
begin
  perform pg_temp.ok(pg_temp.k('a','add',x) = the_id, 'first send');
  perform pg_temp.ok(pg_temp.k('a','list','{}')#>>'{keys,0,as_sent}' = 'true', 'the row is as it was sent');
  perform pg_temp.ok(pg_temp.k('a','add',x||'{"turn":2,"sealed":"again"}') = the_id, 'the very same form');
  select * into r from public.ai_keys where id=(x->>'id')::uuid;
  perform pg_temp.ok(r.version=1 and r.secret_ciphertext='sealed-42' and r.form_turn=2, 'no second write of the key');
  y := x||jsonb_build_object('label','Second','base_url','https://second.example.com/v1','models',jsonb_build_array('second'),
    'sealed','sealed-second','hint','2222','mark',repeat('c',64));
  perform pg_temp.ok(pg_temp.k('a','add',y||'{"turn":2}') = '{"changed":true}', 'the same turn with something else in it');
  perform pg_temp.ok(pg_temp.k('a','add',y||'{"turn":1}') = '{"changed":true}', 'an older send arrives late');
  perform pg_temp.ok(pg_temp.k('a','add',y-'turn') = '{"changed":true}', 'no turn');
  perform pg_temp.ok(pg_temp.k('a','add',y||'{"turn":3}') = the_id||'{"replaced":true}', 'its own row takes the new form');
  select * into r from public.ai_keys where id=(x->>'id')::uuid;
  perform pg_temp.ok(r.provider='xai' and r.label='Second' and r.base_url='https://second.example.com/v1' and r.model_list='["second"]'
    and r.secret_ciphertext='sealed-second' and r.secret_hint='2222' and r.version=2 and r.form_turn=3 and r.form_mark=repeat('c',64), 'all of it, once');
  perform pg_temp.ok(pg_temp.k('a','add',y||'{"turn":4}') = the_id, 'that answer was lost too');
  perform pg_temp.ok(pg_temp.k('a','add',x||'{"turn":5}') = the_id||'{"replaced":true}', 'and back to the first form');
  -- Then somebody replaces or removes it. The form writes nothing more, the same or changed.
  foreach other in array array['replace','remove'] loop
    perform pg_temp.ok(pg_temp.k('a',other,the_id||'{"sealed":"theirs","hint":"thrs","version":2}') = '{"stale":true}', 'the old tab: '||other);
    perform pg_temp.ok(not pg_temp.k('a',other,the_id||jsonb_build_object('sealed','theirs','hint','thrs','version',case other when 'replace' then 3 else 4 end)) ? 'stale', other);
    if other='replace' then
      perform pg_temp.ok(pg_temp.k('a','list','{}')#>>'{keys,0,as_sent}' = 'false', 'the row is not as it was sent');
    end if;
    select * into was from public.ai_keys where id=(x->>'id')::uuid;
    perform pg_temp.ok(pg_temp.k('a','add',x||'{"turn":6}') = '{"changed":true}', 'the same form after: '||other);
    perform pg_temp.ok(pg_temp.k('a','add',y||'{"turn":7}') = '{"changed":true}', 'another form after: '||other);
    select * into r from public.ai_keys where id=(x->>'id')::uuid;
    perform pg_temp.ok(r = was, 'nothing was written after: '||other);
  end loop;
end $$;

-- A row never moves to another provider through add, however high the turn is.
do $$
declare x jsonb := pg_temp.new(43,'kimi','first')||'{"turn":1}'; y jsonb; was public.ai_keys; r public.ai_keys;
begin
  perform pg_temp.k('a','add',x);
  select * into was from public.ai_keys where id=(x->>'id')::uuid;
  y := x||jsonb_build_object('provider','zai','models',jsonb_build_array('second'),'sealed','sealed-other','hint','3333','mark',repeat('d',64));
  perform pg_temp.ok(pg_temp.k('a','add',y||'{"turn":2}') = '{"changed":true}', 'another provider with a known id');
  perform pg_temp.ok(pg_temp.k('a','add',x||'{"provider":"zai","turn":3}') = '{"changed":true}', 'only the provider is another one');
  select * into r from public.ai_keys where id=(x->>'id')::uuid;
  perform pg_temp.ok(r = was, 'another provider writes nothing');
  -- Its own provider still takes a later send.
  perform pg_temp.ok(pg_temp.k('a','add',y||'{"provider":"kimi","turn":2}')->>'replaced' = 'true', 'the same provider, a later send');
  perform pg_temp.k('a','remove',jsonb_build_object('id',x->>'id'));
end $$;

-- Replace changes the sealed key and its hint, and nothing else.
do $$
declare the_id jsonb := '{"id":"00000000-0000-4000-9000-000000000001"}'; was public.ai_keys; is_now public.ai_keys; r jsonb;
begin
  select * into was from public.ai_keys k where k.id=(the_id->>'id')::uuid;
  r := pg_temp.k('a','replace',the_id||'{"sealed":"sealed-new","hint":"wxyz","version":1}');
  perform pg_temp.ok(r = the_id||'{"hint":"wxyz"}', 'replace answers id and hint: '||r::text);
  select * into is_now from public.ai_keys k where k.id=(the_id->>'id')::uuid;
  perform pg_temp.ok(is_now.secret_ciphertext='sealed-new' and is_now.secret_hint='wxyz' and is_now.version=2, 'replaced');
  perform pg_temp.ok((to_jsonb(was)-'{secret_ciphertext,secret_hint,version,form_mark}'::text[]) = (to_jsonb(is_now)-'{secret_ciphertext,secret_hint,version,form_mark}'::text[]), 'the rest stays');
  perform pg_temp.ok(pg_temp.k('a','resolve','{"model":"m1"}')#>>'{key,sealed}'='sealed-new', 'the new key answers');
  -- Second tap, with the version of the first.
  perform pg_temp.ok(pg_temp.k('a','replace',the_id||'{"sealed":"late","hint":"late","version":1}') = '{"stale":true}', 'stale replace');
  perform pg_temp.ok(pg_temp.k('a','remove',the_id||'{"version":1}') = '{"stale":true}', 'stale remove');
  -- A save that fails leaves the old key.
  begin
    perform pg_temp.k('a','replace',the_id||jsonb_build_object('sealed',repeat('x',8001),'hint','long'));
    perform pg_temp.ok(false, 'too long must fail');
  exception when check_violation then null; end;
  begin
    perform pg_temp.k('a','replace',the_id||'{"hint":"none"}');
    perform pg_temp.ok(false, 'nothing sealed must fail');
  exception when invalid_parameter_value then null; end;
  perform pg_temp.ok(pg_temp.k('a','get',the_id)#>>'{key,sealed}'='sealed-new', 'the old key works');
end $$;

-- B never reads, replaces or removes A's row, also not by asking for A.
do $$
declare the_id jsonb := jsonb_build_object('id','00000000-0000-4000-9000-000000000001','u',current_setting('test.a'),'user_id',current_setting('test.a'));
begin
  perform pg_temp.ok(pg_temp.f('b','providers',the_id) = '{"keys":[]}', 'B sees no key');
  perform pg_temp.ok(pg_temp.k('b','list',the_id) = '{"keys":[]}', 'B lists none');
  perform pg_temp.ok(pg_temp.k('b','get',the_id)->'key' = 'null', 'B gets none');
  perform pg_temp.ok(pg_temp.k('b','resolve','{"model":"m1"}')->'key' = 'null', 'B never answers with it');
  perform pg_temp.ok(pg_temp.k('b','replace',the_id||'{"sealed":"b","hint":"b"}')->>'missing' = 'true', 'B replaces none');
  perform pg_temp.ok(pg_temp.k('b','remove',the_id)->>'removed' = 'false', 'B removes none');
  begin
    perform pg_temp.k('b','add',pg_temp.new(1,'openai','m1'));
    perform pg_temp.ok(false, 'an id of A must fail for B');
  exception when unique_violation then null; end;
  perform pg_temp.ok((select secret_ciphertext='sealed-new' and version=2 from public.ai_keys k where k.id=(the_id->>'id')::uuid), 'A is untouched');
end $$;

-- providers: newest first, five fields and the provider, nothing sealed.
do $$
declare r jsonb; names text[];
begin
  perform pg_temp.k('a','add',pg_temp.new(2,'xai','m1'));
  r := pg_temp.f('a','providers','{}');
  perform pg_temp.ok(r#>>'{keys,0,provider}'='xai' and r#>>'{keys,1,provider}'='deepinfra', 'newest first');
  select array_agg(x order by x) into names from jsonb_object_keys(r#>'{keys,0}') x;
  perform pg_temp.ok(names = array['createdAt','hint','id','label','models','provider'], 'shape');
  perform pg_temp.ok(pg_temp.k('a','resolve','{"model":"m1"}')#>>'{key,provider}'='xai', 'the newest key answers');
end $$;

-- answered: the person's own answers, in the order asked.
do $$
declare c uuid; mine uuid; tempo uuid; asked uuid; theirs uuid; r jsonb; bad jsonb;
begin
  c := (public.chat_thread(current_setting('test.a')::uuid,'save','{"title":"t","user":"q","assistant":"x","model":"m","intensity":"fast","provider":"xai","byok":true}')->>'id')::uuid;
  perform public.chat_thread(current_setting('test.a')::uuid,'save',jsonb_build_object('id',c)||'{"title":"t","user":"q","assistant":"y","model":"m","intensity":"fast","provider":"deepinfra","byok":false}');
  select id into mine from public.messages where conversation_id=c and byok and role='assistant';
  select id into tempo from public.messages where conversation_id=c and not byok and role='assistant';
  select id into asked from public.messages where conversation_id=c and role='user' limit 1;
  c := (public.chat_thread(current_setting('test.b')::uuid,'save','{"title":"t","user":"q","assistant":"z","model":"m","intensity":"fast","provider":"xai","byok":true}')->>'id')::uuid;
  select id into theirs from public.messages where conversation_id=c and role='assistant';
  r := pg_temp.f('a','answered',jsonb_build_object('messageIds',jsonb_build_array(tempo,mine,mine,asked,theirs,gen_random_uuid())));
  perform pg_temp.ok(r = jsonb_build_object('answers',jsonb_build_array(
    jsonb_build_object('messageId',tempo,'whose','tempo','provider','deepinfra'),
    jsonb_build_object('messageId',mine,'whose','yours','provider','xai'))), 'answered: '||r::text);
  for bad in select value from jsonb_array_elements('[{},{"messageIds":[]},{"messageIds":"x"},{"messageIds":["x"]},{"messageIds":[1]},{"messageIds":null}]') loop
    perform pg_temp.ok(pg_temp.f('a','answered',bad) = '{"error":"validation"}', 'refused: '||bad::text);
  end loop;
  select jsonb_agg(gen_random_uuid()) into bad from generate_series(1,201);
  perform pg_temp.ok(pg_temp.f('a','answered',jsonb_build_object('messageIds',bad)) = '{"error":"validation"}', '201 is too many');
  perform pg_temp.ok(pg_temp.f('a','answered',jsonb_build_object('messageIds',bad-0)) = '{"answers":[]}', '200 is fine');
  perform pg_temp.ok(pg_temp.f('a','_x','{}') = '{"error":"validation"}', 'unknown op');
end $$;

-- 20 keys at most, and a removed one is empty.
do $$
begin
  for n in 3..20 loop perform pg_temp.k('a','add',pg_temp.new(n,'groq','m'||n)); end loop;
  perform pg_temp.ok(pg_temp.k('a','add',pg_temp.new(21,'groq','m')) = '{"full":true}', 'full');
  perform pg_temp.ok(pg_temp.k('a','remove','{"id":"00000000-0000-4000-9000-000000000002","version":1}') = '{"removed":true}', 'remove');
  perform pg_temp.ok(pg_temp.k('a','remove','{"id":"00000000-0000-4000-9000-000000000002"}')->>'removed' = 'false', 'remove twice');
  perform pg_temp.ok((select secret_ciphertext is null and deleted_at is not null from public.ai_keys where id='00000000-0000-4000-9000-000000000002'), 'no sealed key stays');
  perform pg_temp.ok(pg_temp.k('a','replace','{"id":"00000000-0000-4000-9000-000000000002","sealed":"x","hint":"x"}')->>'missing' = 'true', 'a removed key is not replaced');
end $$;

-- No owner, no answer. The browser roles reach neither the table nor the functions.
do $$
declare who text; what text;
begin
  begin perform public.flow_keys(null,'providers','{}'); perform pg_temp.ok(false,'no owner'); exception when insufficient_privilege then null; end;
  perform pg_temp.ok((select relrowsecurity from pg_class where oid='public.ai_keys'::regclass), 'row security is on');
  foreach who in array array['anon','authenticated'] loop
    foreach what in array array['public.ai_key(uuid,text,jsonb)','public.flow_keys(uuid,text,jsonb)'] loop
      perform pg_temp.ok(not has_function_privilege(who,what,'execute'), who||' '||what);
    end loop;
    perform pg_temp.ok(not has_table_privilege(who,'public.ai_keys','select,insert,update,delete'), who||' ai_keys');
  end loop;
end $$;

-- The agent account can neither add nor replace a key, even past the proxy.
do $$
begin
  insert into public.agent_accounts(user_id,password_hash,created_at,updated_at)
    values(current_setting('test.b')::uuid,'scrypt$1$1$1$invented$invented',1,1);
  begin
    perform pg_temp.k('b','add',pg_temp.new(30,'openai','m'));
    perform pg_temp.ok(false, 'the agent account adds no key');
  exception when insufficient_privilege then null; end;
end $$;

-- A late refusal of an older Executor grant leaves the newer saved one connected. A refusal of the saved one asks to connect again.
reset role;
update auth.users set email_verified=true where id in (:'owner_id',:'other_id');
update public.account_gate set approval_status='approved' where user_id=:'owner_id';
set local role project_admin;
do $$
declare a uuid := current_setting('test.a')::uuid; client uuid; kept uuid; staged uuid := gen_random_uuid();
begin
  insert into public.oauth_clients(issuer,redirect_uri,client_id,key_version,token_endpoint_auth_method,authorization_endpoint,
      token_endpoint,code_challenge_s256,created_at,updated_at)
    values('https://grant.example.invalid','https://tempo.example.invalid/grant','grant-client',1,'none',
      'https://grant.example.invalid/authorize','https://grant.example.invalid/token',true,1,1) returning id into client;
  insert into public.connections(user_id,provider,status,mcp_url,issuer,client_row_id,connected_at,created_at,updated_at)
    values(a,'executor','connected','https://grant.example.invalid/mcp','https://grant.example.invalid',client,1,1,1) returning id into kept;
  insert into public.connection_secrets(user_id,connection_id,access_token_cipher,key_version,created_at,updated_at)
    values(a,kept,'grant-1',1,1,1);
  perform public.executor_cleanup('stage',jsonb_build_object('staged',staged,'user',a,'sealed','grant-2'));
  perform public.connect_executor(a,'refresh',jsonb_build_object('id',kept,'before','grant-1','sealed','grant-2','staged',staged));
  assert not exists(select from public.executor_retired where id=staged);
  perform public.connect_executor(a,'reauth',jsonb_build_object('id',kept,'before','grant-1'));
  perform pg_temp.ok((select status='connected' from public.connections where id=kept), 'an older grant changes nothing');
  perform public.connect_executor(a,'reauth',jsonb_build_object('id',kept,'before','grant-2'));
  perform pg_temp.ok((select status='needs_reauth' from public.connections where id=kept), 'the saved grant was refused');
  perform public.executor_cleanup('stage',jsonb_build_object('staged',staged,'user',a,'sealed','grant-3'));
  perform public.connect_executor(a,'refresh',jsonb_build_object('id',kept,'before','grant-2','sealed','grant-3','staged',staged));
  assert not exists(select from public.executor_retired where id=staged);
  assert (select status='connected' from public.connections where id=kept), 'winning refresh';
  perform public.connect_executor(a,'reauth',jsonb_build_object('id',kept));
  assert (select status='connected' from public.connections where id=kept), 'missing before changed a newer grant';
  perform public.connect_executor(a,'reauth',jsonb_build_object('id',kept,'before','grant-3'));
  perform pg_temp.ok((select status='needs_reauth' from public.connections where id=kept), 'an unauthorized answer still asks');
end $$;

do $$
declare
  a uuid := current_setting('test.a')::uuid;
  b uuid := current_setting('test.b')::uuid;
  fresh uuid := gen_random_uuid();
  abandoned uuid := gen_random_uuid();
  previous uuid;
  retired uuid;
  batch jsonb;
begin
  assert (select relrowsecurity from pg_class where oid='public.executor_retired'::regclass);
  assert not has_table_privilege('authenticated','public.executor_retired','select')
    and not has_table_privilege('anon','public.executor_retired','select');
  assert not has_function_privilege('authenticated','public.executor_cleanup(text,jsonb)','execute');
  insert into public.oauth_pending(user_id,provider,state_hash,key_version,issuer,resource,redirect_uri,client_row_id,
    return_to,expires_at,used_at,created_at,updated_at)
    select a,provider,repeat('a',64),1,issuer,mcp_url,'https://tempo.example.invalid/grant',client_row_id,
      'settings',9000000000000,1,1,1 from public.connections where user_id=a and deleted_at is null;
  -- A worker stops after staging. No action by the owner is needed to claim it.
  perform public.executor_cleanup('stage',jsonb_build_object('staged',abandoned,'user',a,'sealed','abandoned'));
  assert jsonb_array_length(public.executor_cleanup('claim','{}')->'rows')=0;
  update public.executor_retired set next_try=now() where id=abandoned;
  assert public.executor_cleanup('claim','{}')#>>'{rows,0,sealed}'='abandoned';
  begin
    perform public.connect_executor(a,'commit',jsonb_build_object('hash',repeat('a',64),'staged',abandoned,'id',abandoned,'sealed','abandoned'));
    raise exception 'claimed grant became live';
  exception when no_data_found then null; end;
  -- A reconnect also replaces an earlier connection still waiting to finish.
  insert into public.connections(user_id,provider,status,mcp_url,issuer,client_row_id,connected_at,created_at,updated_at)
    select a,provider,'revoking',mcp_url,issuer,client_row_id,1,1,1 from public.connections
      where user_id=a and deleted_at is null returning id into previous;
  insert into public.connection_secrets(user_id,connection_id,access_token_cipher,key_version,created_at,updated_at)
    values(a,previous,'older',1,1,1);
  perform public.executor_cleanup('stage',jsonb_build_object('staged',fresh,'user',a,'sealed','grant-4'));
  retired := (public.connect_executor(a,'commit',jsonb_build_object('hash',repeat('a',64),'staged',fresh,'id',fresh,'sealed','grant-4'))->>'retired')::uuid;
  assert not exists(select from public.executor_retired where id=fresh);
  assert (select sealed='grant-3' and user_id=a from public.executor_retired where id=retired);
  assert public.connect_executor(a,'read','{}')->>'sealed'='grant-4';
  update public.account_gate set approval_status='pending',legacy_convex_id='agent:'||b where user_id=b;
  begin
    perform public.connect_executor(b,'disconnect','{}');
    raise exception 'agent exception';
  exception when insufficient_privilege then null; end;
  update public.account_gate set approval_status='approved' where user_id=b;
  assert public.connect_executor(b,'disconnect','{}')->>'retired' is null;
  assert public.connect_executor(a,'read','{}')->>'sealed'='grant-4';
  batch := public.executor_cleanup('claim',jsonb_build_object('first',retired));
  assert batch#>>'{rows,0,sealed}'='grant-3' and batch#>>'{rows,0,current}'='grant-4';
  assert batch->'rows' @> '[{"sealed":"grant-3","current":"grant-4"},{"sealed":"older","current":"grant-4"}]';
  assert (select tries=1 and next_try>now() from public.executor_retired where id=retired);
  perform public.executor_cleanup('finish',jsonb_build_object('ids',jsonb_build_array(retired)));
  assert not exists(select from public.executor_retired where id=retired);
  update public.account_gate set approval_status='revoked',is_active=false where user_id=a;
  begin
    perform public.connect_executor(a,'read','{}');
    raise exception 'unexpected read';
  exception when insufficient_privilege then null; end;
  retired := (public.connect_executor(a,'disconnect','{}')->>'retired')::uuid;
  assert (select sealed='grant-4' from public.executor_retired where id=retired);
  update public.account_gate set approval_status='pending',is_active=true where user_id=a;
  assert public.connect_executor(a,'disconnect','{}')->>'retired' is null;
  update public.account_gate set approval_status='approved' where user_id=a;
  perform public.executor_cleanup('stage',jsonb_build_object('staged',fresh,'user',a,'sealed','later'));
  begin
    perform public.connect_executor(a,'refresh',jsonb_build_object('id',fresh,'before','grant-4','sealed','later','staged',fresh));
    raise exception 'disconnected refresh';
  exception when no_data_found then null; end;
  assert exists(select from public.executor_retired where id=fresh and sealed='later');
  assert public.connect_executor(a,'read','{"confirm":true}')->>'sealed' is null;
  update public.executor_retired set created_at=clock_timestamp()-interval '24 hours' where id=retired;
  insert into public.executor_retired(user_id,sealed) select a,'demo' from generate_series(1,5);
  assert jsonb_array_length(public.executor_cleanup('claim','{}')->'rows')=3;
  assert not exists(select from public.executor_retired where id=retired);
  assert jsonb_array_length(public.executor_cleanup('claim','{}')->'rows')=2;
end $$;

reset role;
do $$
declare person uuid; link uuid;
begin
  insert into auth.users(email) values('removed-executor@example.invalid') returning id into person;
  insert into public.connections(user_id,provider,status,mcp_url,issuer,client_row_id,connected_at,created_at,updated_at)
    select person,'executor','connected','https://grant.example.invalid/mcp',issuer,id,1,1,1
    from public.oauth_clients where client_id='grant-client' returning id into link;
  insert into public.connection_secrets(user_id,connection_id,access_token_cipher,key_version,created_at,updated_at)
    values(person,link,'removed',1,1,1);
  delete from auth.users where id=person;
  assert not exists(select from auth.users where id=person);
  assert (select count(*)=1 from public.executor_retired where user_id=person and sealed='removed');
  assert exists(select from jsonb_array_elements(public.executor_cleanup('claim','{}')->'rows') r
    where r->>'user'=person::text and r->>'sealed'='removed' and r->>'current' is null);
end $$;
rollback;
