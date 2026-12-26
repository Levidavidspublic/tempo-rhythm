-- A day that was ticked stays ticked while its count goes up (20261227120000_habits-keep-tick.sql).
\set ON_ERROR_STOP on
begin;
set local role project_admin;
do $$
declare
  u uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  d date := (now() at time zone 'UTC')::date;
  failed text[] := '{}';
  keys uuid[] := '{}';
  k uuid;
  a jsonb;
  r jsonb;
  again jsonb;
  kept jsonb;
  marks jsonb;
  t record;
  first uuid;
  n integer;
begin
  insert into auth.users(id,email,email_verified) values(u,u||'@example.invalid',true),(b,b||'@example.invalid',true);
  insert into public.user_preferences(user_id,time_zone) values(u,'UTC'),(b,'UTC');
  -- Nine habits with a goal of one. The first six get a tick through the function, today and yesterday.
  -- Seven and eight have only a tick, without a receipt. The goal of all is then made three.
  for i in 1..9 loop
    k := gen_random_uuid();
    keys := keys||k;
    insert into public.habits(id,user_id,name,cadence,amount,unit,created_at,updated_at)
      values(k,u,'Water '||i,'daily',1,'glasses',1,1);
    if i<=6 then
      perform public.flow_habits(u,'add',jsonb_build_object('id',k,'version',1,'date',d,'request',gen_random_uuid()));
      perform public.flow_habits(u,'history',jsonb_build_object('id',k,'version',1,'date',d-1,'request',gen_random_uuid(),'count',1));
    elsif i<=8 then
      insert into public.habit_check_ins(user_id,habit_id,local_date,source,checked_at,created_at,updated_at)
        values(u,k,d,'legacy',1,1,1),(u,k,d-1,'legacy',1,1,1);
    end if;
  end loop;
  update public.habits set amount=3 where user_id=u;
  create temp view ticks as select habit_id,local_date,id from public.habit_check_ins where deleted_at is null;
  create temp view latest as select distinct on (habit_id,local_date) habit_id,local_date,total,request_id
    from public.habit_entries where action<>'noop' order by habit_id,local_date,sequence_id desc;

  -- 1. Going on today: + 1 keeps the same tick, twice sent counts once, Undo gives back count and tick.
  k := keys[1];
  select id into strict first from ticks where habit_id=k and local_date=d;
  a := jsonb_build_object('id',k,'version',1,'date',d,'request',gen_random_uuid());
  r := public.flow_habits(u,'add',a);
  again := public.flow_habits(u,'add',a);
  if r->>'count' is distinct from '2' or not exists(select from ticks where id=first) then
    failed := failed||'+ 1 after a larger goal keeps the tick'::text; end if;
  if again->>'replayed' is distinct from 'true' or (select total from latest where habit_id=k and local_date=d)<>2
    or (select count(*) from public.habit_entries where habit_id=k and local_date=d)<>2 then
    failed := failed||'the same request twice counts once'::text; end if;
  select jsonb_agg(to_jsonb(e) order by sequence_id) into kept from public.habit_entries e where user_id=u;
  select jsonb_agg(to_jsonb(c) order by id) into marks from public.habit_check_ins c;
  -- A second account changes nothing, with any operation that writes a day.
  for t in select unnest(array['add','undo','history']) as op loop
    again := public.flow_habits(b,t.op,a||jsonb_build_object('request',gen_random_uuid(),'seen',r->'seen',
      'count',0,'date',case when t.op='history' then d-1 else d end));
    if again->>'error' is distinct from 'missing' then failed := failed||('second account: '||t.op); end if;
  end loop;
  if exists(select from public.habit_entries where user_id=b)
    or (select jsonb_agg(to_jsonb(e) order by sequence_id) from public.habit_entries e where user_id=u) is distinct from kept
    or (select jsonb_agg(to_jsonb(c) order by id) from public.habit_check_ins c) is distinct from marks then
    failed := failed||'a second account changed something'::text; end if;
  r := public.flow_habits(u,'undo',a||jsonb_build_object('request',gen_random_uuid(),'seen',r->'seen'));
  if r->>'count' is distinct from '1' or not exists(select from ticks where habit_id=k and local_date=d) then
    failed := failed||'Undo gives back count and tick'::text; end if;
  -- The first tap itself is still undone completely.
  r := public.flow_habits(u,'undo',a||jsonb_build_object('request',gen_random_uuid(),'seen',r->'seen'));
  if r->>'count' is distinct from '0' or exists(select from ticks where habit_id=k and local_date=d) then
    failed := failed||'Undo of the first tap takes its tick'::text; end if;

  -- 2. A past day: up keeps, the same keeps and writes no receipt, down under the goal takes, Undo gives back.
  k := keys[2];
  a := jsonb_build_object('id',k,'version',1,'date',d-1,'past',true);
  select request_id into strict first from latest where habit_id=k and local_date=d-1;
  r := public.flow_habits(u,'history',a||jsonb_build_object('request',gen_random_uuid(),'seen',first,'count',1));
  if r->>'seen' is distinct from first::text or not exists(select from ticks where habit_id=k and local_date=d-1) then
    failed := failed||'the same amount changes nothing'::text; end if;
  k := keys[3];
  a := a||jsonb_build_object('id',k);
  select request_id into strict first from latest where habit_id=k and local_date=d-1;
  r := public.flow_habits(u,'history',a||jsonb_build_object('request',gen_random_uuid(),'seen',first,'count',2));
  if r->>'count' is distinct from '2' or not exists(select from ticks where habit_id=k and local_date=d-1) then
    failed := failed||'a past day from 1 to 2 of 3 keeps the tick'::text; end if;
  r := public.flow_habits(u,'history',a||jsonb_build_object('request',gen_random_uuid(),'seen',r->'seen','count',1));
  if r->>'count' is distinct from '1' or exists(select from ticks where habit_id=k and local_date=d-1) then
    failed := failed||'down under the goal takes the tick'::text; end if;
  r := public.flow_habits(u,'undo',a||jsonb_build_object('request',gen_random_uuid(),'seen',r->'seen'));
  if r->>'count' is distinct from '2' or not exists(select from ticks where habit_id=k and local_date=d-1) then
    failed := failed||'Undo of a lowered count gives back the tick'::text; end if;
  -- Up over the goal, then down to exactly the goal: still ticked.
  foreach n in array array[5,3] loop
    r := public.flow_habits(u,'history',a||jsonb_build_object('request',gen_random_uuid(),'seen',r->'seen','count',n));
    if not exists(select from ticks where habit_id=k and local_date=d-1) then
      failed := failed||('at or over the goal: '||n); end if;
  end loop;

  -- 3. Zero never keeps a tick, by amount or by the tap that takes a past tick away.
  k := keys[4];
  a := a||jsonb_build_object('id',k);
  select request_id into strict first from latest where habit_id=k and local_date=d-1;
  r := public.flow_habits(u,'history',a||jsonb_build_object('request',gen_random_uuid(),'seen',first,'count',0));
  if exists(select from ticks where habit_id=k and local_date=d-1) then failed := failed||'0 takes the tick'::text; end if;
  -- An older client can add a tick to a day that stands at 0.
  foreach a in array array[a,a||'{"count":0}'] loop
    insert into public.habit_check_ins(user_id,habit_id,local_date,source,checked_at,created_at,updated_at)
      values(u,k,d-1,'legacy',1,1,1);
    r := public.flow_habits(u,'history',a||jsonb_build_object('request',gen_random_uuid(),'seen',r->'seen'));
    if exists(select from ticks where habit_id=k and local_date=d-1) then
      failed := failed||('a tick on 0 goes with '||case when a ? 'count' then 'amount 0' else 'a tap' end);
      update public.habit_check_ins set deleted_at=1 where habit_id=k and local_date=d-1;
    end if;
  end loop;

  -- 4. The goal made smaller again: to two, then one. The tick stays through + 1.
  k := keys[5];
  a := jsonb_build_object('id',k,'version',1,'date',d);
  perform public.flow_habits(u,'add',a||jsonb_build_object('request',gen_random_uuid()));
  for goal in reverse 2..1 loop
    update public.habits set amount=goal where id=k;
    r := public.flow_habits(u,'add',a||jsonb_build_object('request',gen_random_uuid()));
    if r->>'count' is distinct from (5-goal)::text or not exists(select from ticks where habit_id=k and local_date=d) then
      failed := failed||('the goal made smaller again: '||goal); end if;
  end loop;

  -- 5. Minutes go the same way.
  k := keys[6];
  update public.habits set unit='minutes',amount=30 where id=k;
  r := public.flow_habits(u,'add',jsonb_build_object('id',k,'version',1,'date',d,'request',gen_random_uuid(),'minutes',10));
  if r->>'count' is distinct from '11' or not exists(select from ticks where habit_id=k and local_date=d) then
    failed := failed||'minutes keep the tick'::text; end if;

  -- 6. A tick without a receipt shows an amount of 1: 1 or 2 keeps it, 0 and a tap take it away.
  k := keys[7];
  r := public.flow_habits(u,'list','{}');
  select x->'history'->(d-1)::text into strict again from jsonb_array_elements(r->'items') x where x->>'id'=k::text;
  if again->>'count' is distinct from '1' or again->>'done' is distinct from 'true' then
    failed := failed||'a tick without a receipt shows 1'::text; end if;
  a := jsonb_build_object('id',k,'version',1,'date',d-1,'past',true,'seen',again->'seen');
  r := public.flow_habits(u,'history',a||jsonb_build_object('request',gen_random_uuid(),'count',2));
  if not exists(select from ticks where habit_id=k and local_date=d-1) then
    failed := failed||'a tick without a receipt, 1 to 2'::text; end if;
  r := public.flow_habits(u,'history',a||jsonb_build_object('request',gen_random_uuid(),'seen',r->'seen','count',0));
  if exists(select from ticks where habit_id=k and local_date=d-1) then
    failed := failed||'a tick without a receipt, to 0'::text; end if;
  -- + 1 goes from the 1 on screen to 2, and Undo back to 1.
  a := jsonb_build_object('id',k,'version',1,'date',d);
  r := public.flow_habits(u,'add',a||jsonb_build_object('request',gen_random_uuid()));
  if r->>'count' is distinct from '2' or not exists(select from ticks where habit_id=k and local_date=d) then
    failed := failed||('a tick without a receipt, + 1: '||(r->>'count')); end if;
  r := public.flow_habits(u,'undo',a||jsonb_build_object('request',gen_random_uuid(),'seen',r->'seen'));
  if r->>'count' is distinct from '1' or not exists(select from ticks where habit_id=k and local_date=d) then
    failed := failed||('a tick without a receipt, Undo: '||(r->>'count')); end if;
  -- Minutes start from the same 1.
  update public.habits set unit='minutes',amount=30 where id=keys[8];
  a := a||jsonb_build_object('id',keys[8]);
  r := public.flow_habits(u,'add',a||jsonb_build_object('request',gen_random_uuid(),'minutes',10));
  if r->>'count' is distinct from '11' or not exists(select from ticks where habit_id=keys[8] and local_date=d) then
    failed := failed||('a tick without a receipt, ten minutes: '||(r->>'count')); end if;
  k := keys[8];
  select id into strict first from ticks where habit_id=k and local_date=d-1;
  r := public.flow_habits(u,'history',jsonb_build_object('id',k,'version',1,'date',d-1,'seen',first,'request',gen_random_uuid()));
  if exists(select from ticks where habit_id=k and local_date=d-1) then
    failed := failed||'a tap takes a tick without a receipt'::text; end if;

  -- 7. A day that was never ticked gets no tick under the goal.
  k := keys[9];
  a := jsonb_build_object('id',k,'version',1,'date',d);
  for i in 1..3 loop
    perform public.flow_habits(u,'add',a||jsonb_build_object('request',gen_random_uuid()));
    if exists(select from ticks where habit_id=k)<>(i=3) then failed := failed||('an open day at '||i); end if;
  end loop;

  if has_function_privilege('anon','public.flow_habits(uuid,text,jsonb)','execute')
    or has_function_privilege('authenticated','public.flow_habits(uuid,text,jsonb)','execute')
    or exists(select from pg_proc p, aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) x
      where p.oid='public.flow_habits(uuid,text,jsonb)'::regprocedure and x.grantee=0) then
    failed := failed||'someone else may call flow_habits'::text; end if;

  if cardinality(failed)>0 then raise exception 'FAILED: %', array_to_string(failed,' | '); end if;
end $$;
rollback;
