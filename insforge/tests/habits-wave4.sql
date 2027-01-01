\set ON_ERROR_STOP on
begin;
set local role project_admin;
do $$
declare
  u uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  old uuid := gen_random_uuid();
  water uuid := gen_random_uuid();
  d date := (now() at time zone 'Pacific/Kiritimati')::date;
  a jsonb;
  r jsonb;
  ver bigint;
  plain uuid := gen_random_uuid();
  walk uuid := gen_random_uuid();
  tab jsonb;
  key_id uuid;
  mark uuid;
  op text;
begin
  insert into auth.users(id,email,email_verified) values(u,u||'@example.invalid',true),(b,b||'@example.invalid',true);
  insert into public.user_preferences(user_id,time_zone) values(u,'Pacific/Kiritimati');
  insert into public.habits(id,user_id,name,cadence,created_at,updated_at) values(old,u,'Read','weekly',1,1);
  insert into public.habit_check_ins(user_id,habit_id,local_date,source,checked_at,created_at,updated_at,note)
    values(u,old,d-1,'legacy',1,1,1,'Original');
  r := public.flow_habits(u,'list','{}');
  assert r->>'day'=d::text and r#>>'{items,0,name}'='Read';
  assert r#>'{items,0,history}'->((d-1)::text)->>'done'='true';
  assert (select num_nonnulls(amount,unit,day_part,days_a_week,after_label)=0 from public.habits where id=old);
  assert public.flow_habits(b,'list',jsonb_build_object('u',u))->'items'='[]'::jsonb;
  a := jsonb_build_object('id',water,'name','Water','amount',4,'unit','glasses','days',3,'part','morning','after','Breakfast','cadence','daily');
  assert public.flow_habits(u,'create',a||'{"days":8}') ->>'error'='validation';
  assert public.flow_habits(u,'create',a)->>'id'=water::text;
  select updated_at into strict ver from public.habits where id=water and after_label='Breakfast';
  assert public.flow_habits(u,'edit',a||'{"version":0}')->>'error'='stale';
  assert public.flow_habits(b,'edit',a||jsonb_build_object('version',ver))->>'error'='missing';
  a := jsonb_build_object('id',water,'version',ver,'date',d,'request',gen_random_uuid());
  assert public.flow_habits(b,'add',a-'date')->>'error'='missing';
  assert public.flow_habits(u,'add',a||jsonb_build_object('date',d-1))->>'error'='stale';
  assert public.flow_habits(u,'add',a)->>'count'='1';
  r := public.flow_habits(u,'add',a||jsonb_build_object('request',gen_random_uuid()));
  assert r->>'count'='2';
  perform public.flow_habits(u,'add',a);
  assert (select count(*)=2 from public.habit_entries where user_id=u);
  assert public.flow_habits(u,'undo',a||jsonb_build_object('request',gen_random_uuid(),'seen',a->'request'))->>'error'='stale';
  assert public.flow_habits(u,'undo',a||jsonb_build_object('request',gen_random_uuid(),'seen',r->'seen'))->>'count'='1';
  for i in 2..4 loop
    r := public.flow_habits(u,'add',a||jsonb_build_object('request',gen_random_uuid()));
    assert r->>'count'=i::text;
  end loop;
  assert (select count(*)=1 from public.habit_check_ins where habit_id=water and local_date=d and deleted_at is null);
  assert public.flow_habits(u,'undo',a||jsonb_build_object('request',gen_random_uuid(),'seen',r->'seen'))->>'count'='3';
  assert not exists(select from public.habit_check_ins where habit_id=water and deleted_at is null);
  assert public.flow_habits(u,'keep',a||jsonb_build_object('request',gen_random_uuid()))->>'keep'=water::text;
  assert public.flow_habits(u,'list','{}')->>'keep'=water::text;
  assert public.flow_habits(b,'list','{}')->>'keep' is null;
  assert public.flow_habits(u,'add',jsonb_build_object('id',old,'version',1,'date',d,'request',gen_random_uuid()))->>'count'='1';
  assert (select note='Original' and updated_at=1 and deleted_at is null from public.habit_check_ins where habit_id=old and local_date=d-1);
  assert not has_function_privilege('authenticated','public.flow_habits(uuid,text,jsonb)','execute');
  assert not has_table_privilege('authenticated','public.habit_entries','select');
  -- A second gesture on a completed yes/no habit is inert, even on replay after Undo.
  a := jsonb_build_object('id',old,'version',1,'date',d,'request',gen_random_uuid());
  r := public.flow_habits(u,'add',a);
  assert r->>'count'='1','Did it counted twice';
  assert (select count(*)=1 from public.habit_check_ins where habit_id=old and local_date=d and deleted_at is null);
  assert public.flow_habits(u,'undo',a||jsonb_build_object('request',gen_random_uuid(),'seen',r->'seen'))->>'count'='0';
  assert public.flow_habits(u,'add',a)->>'replayed'='true';
  assert not exists(select from public.habit_check_ins where habit_id=old and local_date=d and deleted_at is null);

  insert into public.habits(id,user_id,name,cadence,amount,unit,created_at,updated_at)
    values(plain,u,'Stretch','daily',1,'times',1,1);
  tab := a||jsonb_build_object('id',plain,'request',gen_random_uuid());
  r := public.flow_habits(u,'add',tab);
  assert public.flow_habits(u,'add',tab||jsonb_build_object('request',gen_random_uuid()))->'seen'=r->'seen';
  assert public.flow_habits(u,'undo',tab||jsonb_build_object('request',gen_random_uuid(),'seen',r->'seen'))->>'count'='0';
  assert not exists(select from public.habit_check_ins where habit_id=plain and deleted_at is null);

  -- Removal is discoverable only by the owner through the entire restore window.
  r := public.flow_habits(u,'remove',a);
  update public.habits set deleted_at=deleted_at-299000 where id=old;
  assert public.flow_habits(u,'list','{}')#>>'{removed,0,id}'=old::text;
  assert public.flow_habits(b,'list','{}')->'removed'='[]'::jsonb;
  assert public.flow_habits(b,'restore',r)->>'error'='missing';
  assert public.flow_habits(u,'restore',r)->>'id'=old::text;
  assert (select note='Original' and updated_at=1 and deleted_at is null from public.habit_check_ins where habit_id=old and local_date=d-1);
  update public.habits set deleted_at=1 where id=old;
  assert public.flow_habits(u,'list','{}')->'removed'='[]'::jsonb;
  assert public.flow_habits(u,'restore',r)->>'error'='missing';
  insert into public.habits(id,user_id,name,cadence,amount,unit,created_at,updated_at)
    values(walk,u,'Walk','daily',60,'minutes',1,1);
  a := jsonb_build_object('id',walk,'version',1,'date',d);
  r := public.flow_habits(u,'add',a||jsonb_build_object('request',gen_random_uuid(),'minutes',10));
  assert r->>'count'='10';
  tab := a||jsonb_build_object('request',gen_random_uuid(),'seen',r->'seen');
  r := public.flow_habits(u,'add',a||jsonb_build_object('request',gen_random_uuid(),'minutes',20));
  assert r->>'count'='30';
  assert public.flow_habits(u,'undo',tab)->>'error'='stale';
  tab := a||jsonb_build_object('request',gen_random_uuid(),'seen',r->'seen');
  r := public.flow_habits(u,'undo',tab);
  assert r->>'count'='10';
  assert public.flow_habits(u,'undo',tab)->>'replayed'='true';
  r := public.flow_habits(u,'undo',a||jsonb_build_object('request',gen_random_uuid(),'seen',r->'seen'));
  assert r->>'count'='0','second Undo invented minutes';
  assert public.flow_habits(u,'undo',a||jsonb_build_object('request',gen_random_uuid(),'seen',r->'seen'))->>'count'='0';
  a := a||jsonb_build_object('date',d-1,'past',true);
  r := public.flow_habits(u,'history',a||jsonb_build_object('request',gen_random_uuid(),'count',8));
  assert r->>'count'='8';
  tab := a||jsonb_build_object('request',gen_random_uuid(),'seen',r->'seen','count',30);
  r := public.flow_habits(u,'history',tab);
  assert r->>'count'='30';
  assert public.flow_habits(u,'history',tab)->>'replayed'='true';
  assert public.flow_habits(u,'undo',tab||jsonb_build_object('request',gen_random_uuid()))->>'error'='stale';
  r := public.flow_habits(u,'undo',a||jsonb_build_object('request',gen_random_uuid(),'seen',r->'seen'));
  assert r->>'count'='8';
  assert public.flow_habits(u,'undo',a||jsonb_build_object('request',gen_random_uuid(),'seen',r->'seen'))->>'count'='0';
  -- Lowering a goal never completes a day. The next tap can change only its tick.
  for goal in 1..2 loop
    for legacy in 0..1 loop
      key_id := gen_random_uuid();
      a := jsonb_build_object('id',key_id,'name','Stretch','cadence','daily','unit',
        case when goal=1 then 'times' else 'glasses' end,'amount',goal+2);
      if legacy=1 then
        insert into public.habits(id,user_id,name,cadence,created_at,updated_at)
          values(key_id,u,'Stretch','daily',1,1);
        assert public.flow_habits(u,'edit',a||'{"version":1}')->>'id'=key_id::text;
      else
        assert public.flow_habits(u,'create',a)->>'id'=key_id::text;
      end if;
      select updated_at into strict ver from public.habits where id=key_id;
      a := a||jsonb_build_object('version',ver);
      for i in 1..goal loop
        r := public.flow_habits(u,'add',a||jsonb_build_object('date',d,'request',gen_random_uuid()));
        assert r->>'count'=i::text;
      end loop;
      r := public.flow_habits(u,'history',a||jsonb_build_object('date',d-1,'request',gen_random_uuid(),'count',goal));
      assert r->>'count'=goal::text;
      assert public.flow_habits(u,'edit',a||jsonb_build_object('amount',goal))->>'id'=key_id::text;
      assert not exists(select from public.habit_check_ins where habit_id=key_id);
      select updated_at into strict ver from public.habits where id=key_id;
      for back in 0..1 loop
        select request_id into strict mark from public.habit_entries where habit_id=key_id and local_date=d-back
          order by sequence_id desc limit 1;
        tab := jsonb_build_object('id',key_id,'version',ver,'date',d-back,'past',back=1,
          'request',gen_random_uuid(),'seen',mark);
        op := case when back=0 then 'add' else 'history' end;
        if back=1 and goal=2 then tab := tab||jsonb_build_object('count',goal); end if;
        r := public.flow_habits(u,op,tab);
        assert r->>'count'=goal::text;
        assert (select count(*)=1 from public.habit_check_ins where habit_id=key_id and local_date=d-back
          and deleted_at is null),'tap must tick the existing total';
        assert public.flow_habits(u,op,tab)->>'replayed'='true';
        if back=0 and goal=1 then
          assert public.flow_habits(u,op,tab||jsonb_build_object('request',gen_random_uuid()))->'seen'=r->'seen';
        end if;
        r := public.flow_habits(u,'undo',tab||jsonb_build_object('request',gen_random_uuid(),'seen',r->'seen'));
        assert r->>'count'=goal::text;
        assert public.flow_habits(u,op,tab)->>'replayed'='true';
        assert not exists(select from public.habit_check_ins where habit_id=key_id and deleted_at is null);
      end loop;
    end loop;
  end loop;
end $$;
rollback;
