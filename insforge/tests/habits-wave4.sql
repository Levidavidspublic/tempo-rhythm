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
end $$;
rollback;
