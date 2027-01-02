begin;
set local role project_admin;
do $$
declare
  zero uuid := '00000000-0000-0000-0000-000000000000';
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  early uuid := gen_random_uuid();
  boss uuid := gen_random_uuid();
  k text := repeat('a',64);
  first_time timestamptz;
  r jsonb;
begin
  insert into auth.users(id,email,email_verified) values
    (a,a||'@example.invalid',true),(b,b||'@example.invalid',true),(early,early||'@example.invalid',true);
  update public.account_gate set created_at=1 where user_id=early;

  -- Before a code: no account, a new one without the statement, and one from before.
  assert public.age_statement(zero,'known','{"email":"nobody@example.invalid"}')='{"known":false}', 'no account';
  assert public.age_statement(zero,'known',jsonb_build_object('email',a||'@example.invalid'))='{"known":false}', 'new';
  assert public.age_statement(zero,'known',jsonb_build_object('email',' '||upper(early||'@example.invalid')))='{"known":true}', 'from before';

  -- The yes is saved before the code. After the code it counts once, with its own time, and only for this sign-in.
  assert public.age_statement(zero,'arrive',jsonb_build_object('id',early,'key',k))='{"settled":true}', 'early';
  assert public.age_statement(zero,'arrive',jsonb_build_object('id',a,'key',k,'stated',true))='{"settled":false}', 'no yes before the code';
  assert public.age_statement(zero,'state',jsonb_build_object('key',k))='{"saved":true}', 'state';
  select stated_at into strict first_time from public.age_signups where key=k;
  foreach r in array array['{}','{"stated":"true"}','{"stated":false}','{"stated":true,"key":"other"}']::jsonb[] loop
    assert public.age_statement(zero,'arrive',jsonb_build_object('id',a,'key',k)||r)='{"settled":false}', 'not this yes '||r;
  end loop;
  assert not exists(select from public.age_statements where user_id in (a,early)), 'saved without a yes';
  update public.age_signups set stated_at=now()-interval '2 days' where key=k;
  assert public.age_statement(zero,'arrive',jsonb_build_object('id',a,'key',k,'stated',true))='{"settled":false}', 'an old yes';
  assert public.age_statement(zero,'state',jsonb_build_object('key',repeat('b',64)))='{"saved":true}', 'another';
  assert not exists(select from public.age_signups where key=k), 'old ones go';
  perform public.age_statement(zero,'state',jsonb_build_object('key',k));
  select stated_at into strict first_time from public.age_signups where key=k;
  assert public.age_statement(zero,'arrive',jsonb_build_object('id',a,'key',k,'stated',true))='{"settled":true}', 'stated';
  assert (select confirmed_at from public.age_statements where user_id=a)=first_time, 'its own time';
  assert not exists(select from public.age_signups where key=k), 'used up';
  perform pg_sleep(0.002);
  perform public.age_statement(zero,'state',jsonb_build_object('key',k));
  perform public.age_statement(zero,'arrive',jsonb_build_object('id',a,'key',k,'stated',true));
  assert (select confirmed_at from public.age_statements where user_id=a)=first_time, 'time moved';
  assert public.age_statement(zero,'known',jsonb_build_object('email',a||'@example.invalid'))='{"known":true}', 'known now';

  -- An admin's yes waits for the statement, on each road. People from before need none.
  insert into auth.users(id,email,email_verified) values(boss,boss||'@example.invalid',true);
  update public.account_gate set approval_status='approved',role='admin' where user_id=boss;
  r := public.flow_access(boss,'approve',jsonb_build_object('id',b))->'person';
  assert r->>'state'='approved' and r->>'verified'='false', 'the list says it waits';
  assert (select approval_status='pending' from public.account_gate where user_id=b), 'opened by hand';
  assert public.flow_access(zero,'admit',jsonb_build_object('id',b))='{"admitted":false}', 'admitted';
  perform public.age_statement(zero,'state',jsonb_build_object('key',repeat('c',64)));
  perform public.age_statement(zero,'arrive',jsonb_build_object('id',b,'key',repeat('c',64),'stated',true));
  assert public.flow_access(zero,'admit',jsonb_build_object('id',b))='{"admitted":true}', 'after the statement';
  assert public.flow_access(boss,'approve',jsonb_build_object('id',early))#>>'{person,verified}'='true', 'from before';
  assert (select approval_status='approved' from public.account_gate where user_id=early), 'from before is in';
  delete from public.age_statements where user_id=b;
  update public.account_gate set approval_status='pending' where user_id in (b,early);

  -- The question: not for someone who waits, once for someone inside, one person at a time.
  assert public.age_statement(early,'age','{}')='{"error":"approval"}', 'waits';
  update public.account_gate set approval_status='approved' where user_id in (a,b,early);
  assert public.age_statement(zero,'known',jsonb_build_object('email',b||'@example.invalid'))='{"known":true}', 'let in by hand';
  assert public.age_statement(a,'age','{}')='{"ask":false}', 'stated is not asked';
  assert public.age_statement(b,'age','{}')='{"ask":true}' and public.age_statement(early,'age','{}')='{"ask":true}', 'ask';
  assert public.age_statement(b,'age_close','{}')='{"ask":false}', 'close';
  assert (select confirmed_at is null from public.age_statements where user_id=b), 'closing is no yes';
  assert public.age_statement(b,'age','{}')='{"ask":false}' and public.age_statement(early,'age','{}')='{"ask":true}', 'only b';
  assert public.age_statement(b,'age_confirm','{}')='{"ask":false}', 'later yes';
  assert (select confirmed_at is not null from public.age_statements where user_id=b), 'yes';
  assert public.age_statement(early,'age_confirm','{}')='{"ask":false}', 'confirm';
  assert public.age_statement(a,'age_close','{}')='{"ask":false}'
    and (select confirmed_at from public.age_statements where user_id=a)=first_time, 'close keeps a yes';
  assert public.age_statement(a,'known','{}')='{"error":"validation"}', 'server work';
  update public.account_gate set approval_status='revoked' where user_id=a;
  assert public.age_statement(a,'age','{}')='{"error":"approval"}', 'revoked';

  -- Nothing else is stored, and no browser reads it.
  select jsonb_agg(attname order by attname) into r from pg_attribute
    where attrelid='public.age_statements'::regclass and attnum>0 and not attisdropped;
  assert r='["confirmed_at","user_id"]', 'columns';
  assert not has_function_privilege('authenticated','public.age_statement(uuid,text,jsonb)','execute')
    and not has_function_privilege('anon','public.age_statement(uuid,text,jsonb)','execute')
    and not has_table_privilege('authenticated','public.age_statements','insert,update,select')
    and not has_table_privilege('anon','public.age_statements','insert,update,select')
    and not has_table_privilege('authenticated','public.age_signups','insert,update,select')
    and not has_table_privilege('authenticated','public.age_start','insert,update,select'), 'client access';
end $$;
rollback;

-- The older approval screen's own road.
begin;
do $$
declare
  boss uuid := gen_random_uuid();
  fresh uuid := gen_random_uuid();
begin
  insert into auth.users(id,email,email_verified) values(boss,boss||'@example.invalid',true),(fresh,fresh||'@example.invalid',true);
  update public.account_gate set approval_status='approved',role='admin' where user_id=boss;
  insert into public.profiles(user_id,onboarded_at,created_at,updated_at) values(boss,1,1,1) on conflict(user_id) do update set onboarded_at=1;
  perform set_config('request.jwt.claim.sub',boss::text,true),set_config('request.jwt.claim.role','authenticated',true);
  set local role authenticated;
  begin
    perform public.flow_decide_approval(fresh,'approved');
    raise exception 'approved without the statement';
  exception when insufficient_privilege then null; end;
  reset role;
  insert into public.age_statements(user_id,confirmed_at) values(fresh,now());
  set local role authenticated;
  assert public.flow_decide_approval(fresh,'approved')=fresh, 'with the statement';
end $$;
rollback;

-- There and back with rows in it: no answer is lost, the day it began does not move, and the old rules are word for word as before.
begin;
create temp table age_trip as select gen_random_uuid() as yes,gen_random_uuid() as closed,gen_random_uuid() as waits;
insert into auth.users(id,email,email_verified)
  select id,id||'@example.invalid',true from age_trip,unnest(array[yes,closed,waits]) id;
insert into public.age_statements(user_id,confirmed_at) select yes,timestamptz '2027-01-02 03:04:05+00' from age_trip
  union all select closed,null from age_trip;
insert into public.age_signups(key,stated_at) values(repeat('d',64),now());
update public.age_start set starts_at=12345;
create temp table age_before as select to_jsonb(t) as r from public.age_statements t
  union all select to_jsonb(t) from public.age_signups t union all select to_jsonb(t) from public.age_start t;
create temp table age_rules as select f,pg_get_functiondef(f::regprocedure) as d from unnest(array[
  'public.access_delete_base(uuid,text,jsonb)','public.access_people()','public.flow_decide_approval(uuid,text)']) f;
set local role project_admin;
\ir ../undo/age_statement.sql
do $$ begin
  assert to_regprocedure('public.age_settled(uuid)') is null and to_regprocedure('public.age_statement(uuid,text,jsonb)') is null, 'functions stay';
  assert not exists(select from unnest(array['public.access_delete_base(uuid,text,jsonb)','public.access_people()',
    'public.flow_decide_approval(uuid,text)']) f where strpos(pg_get_functiondef(f::regprocedure),'age_settled')>0), 'rules stay';
end $$;
\ir ../migrations/20261231211500_age-statement.sql
\ir ../undo/age_statement.sql
\ir ../migrations/20261231211500_age-statement.sql
reset role;
do $$
declare
  t age_trip;
begin
  select * into strict t from age_trip;
  assert (select count(*) from age_before)=(select count(*) from public.age_statements)+2
    and not exists(select r from age_before except (select to_jsonb(x) from public.age_statements x
      union all select to_jsonb(x) from public.age_signups x union all select to_jsonb(x) from public.age_start x)), 'an answer or the day changed';
  assert not exists(select from age_rules where pg_get_functiondef(f::regprocedure)<>d), 'rules differ';
  assert public.age_settled(t.yes) and not public.age_settled(t.closed) and not public.age_settled(t.waits), 'meaning';
end $$;
rollback;
