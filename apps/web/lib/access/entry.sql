-- Run after migrations on a disposable database.
begin;
do $$
declare
  boss uuid := gen_random_uuid();
  waiting uuid := gen_random_uuid();
  result jsonb;
  original text := gen_random_uuid()::text;
  item jsonb := jsonb_build_object('key',repeat('a',64),'limit',60,'windowMs',3600000);
begin
  insert into auth.users(id,email,email_verified,password) values
    (boss,'list-admin@example.invalid',true,original),
    (waiting,'waiting@example.invalid',false,original);
  update auth.users set email_verified=true where id in (boss,waiting);
  insert into public.age_statements(user_id,confirmed_at) values(waiting,now());
  assert (select password is null from auth.users where id=waiting);
  assert (select password=original from auth.users where id=boss);
  update public.account_gate set approval_status='approved',role='admin' where user_id=boss;
  insert into auth.users(email,email_verified)
    select 'a'||i||'@example.invalid',false from generate_series(1,300) i;
  result := public.flow_access(boss,'admin_list','{"limit":200}');
  assert result->>'more'='true';
  assert exists(select from jsonb_array_elements(result->'people') p
    where p->>'id'=waiting::text and p->>'state'='waiting' and p->>'verified'='true');
  assert not exists(select from jsonb_array_elements(result->'people') with ordinality as p(person,n)
    where n=1 and person->>'verified'='false');
  insert into public.access_attempts(bucket,key,starts_at,tries)
    values('password',item->>'key',public.access_ms()-1000000,60);
  result := public.flow_access('00000000-0000-0000-0000-000000000000','attempt',
    jsonb_build_object('bucket','password','windowMs',900000,'keys',jsonb_build_array(item)));
  assert result->>'ok'='false';
end $$;
rollback;
