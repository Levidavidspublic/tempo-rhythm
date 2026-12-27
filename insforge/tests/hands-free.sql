begin;
-- Exercise the shipped rollback and reinstall before the functional assertions.
\ir ../undo/20270102120200_hands-free.sql
do $$ begin
  assert to_regprocedure('public.hands_free(uuid,text,uuid,uuid,text)') is null;
end $$;
\ir ../migrations/20270102120200_hands-free.sql
savepoint full_call;
do $$
declare
  person uuid;
  thread uuid;
  lease uuid;
  stamp bigint;
  grant_info jsonb;
begin
  select user_id into strict person from public.account_gate order by user_id limit 1;
  update public.account_gate set approval_status='approved', is_active=true where user_id=person;
  insert into public.conversations(user_id,created_at,updated_at) values(person,0,0) returning id into thread;
  set local role project_admin;
  grant_info := public.hands_free(person,'start',thread,null,'UTC');
  lease := (grant_info->>'id')::uuid;
  assert lease is not null and grant_info->>'ttlMs'='45000';
  stamp := floor(extract(epoch from clock_timestamp())*1000);
  update public.voice_leases set started_at=stamp-885000,last_renewal_at=stamp-15000 where id=lease;
  grant_info := public.hands_free(person,'renew',thread,lease,'UTC');
  assert (grant_info->>'ttlMs')::int between 1 and 15000;
  assert grant_info->>'limitReachedAtExpiry'='true', 'the last grant must signal the call limit';
  assert public.hands_free(person,'available',thread,null,'UTC')='{"status":"busy"}';
end $$;
rollback to full_call;
savepoint partial_window;
do $$
declare
  person uuid;
  thread uuid;
  lease uuid;
  stamp bigint := floor(extract(epoch from clock_timestamp())*1000);
  -- Pick a local day with room for both calls, even near UTC midnight.
  zone text := case when extract(hour from now() at time zone 'UTC') < 6
    then 'Etc/GMT-8' else 'UTC' end;
  grant_info jsonb;
begin
  select user_id into strict person from public.account_gate order by user_id limit 1;
  update public.account_gate set approval_status='approved', is_active=true where user_id=person;
  insert into public.conversations(user_id,created_at,updated_at) values(person,0,0) returning id into thread;
  set local role project_admin;
  insert into public.voice_leases(user_id,conversation_id,client_key,language,started_at,
    last_renewal_at,date_key,utc_date_key,created_at,updated_at,status,ended_at,duration_ms,end_reason)
  values(person,thread,'earlier_call','en',stamp-900000,stamp-330000,current_date,current_date,
    stamp-900000,stamp-300000,'ended',stamp-300000,600000,'stopped');
  lease := (public.hands_free(person,'start',thread,null,zone)->>'id')::uuid;
  assert lease is not null;
  update public.voice_leases set started_at=stamp-256000,last_renewal_at=stamp-16000 where id=lease;
  grant_info := public.hands_free(person,'renew',thread,lease,zone);
  assert grant_info->>'status'='active', 'use the last 44 seconds of the owner day';
  assert (grant_info->>'ttlMs')::int between 1 and 44000;
  assert grant_info->>'limitReachedAtExpiry'='true';
  assert public.hands_free(person,'check',thread,lease,zone)->>'limitReachedAtExpiry'='true';
  perform public.hands_free(person,'renew',thread,lease,zone);
  assert (select expires_at=stamp+44000 from public.voice_leases where id=lease);
  perform public.hands_free(person,'end',thread,lease,zone);
  assert public.hands_free(person,'available',thread,null,zone)->>'status'='exhausted';
end $$;
rollback to partial_window;
do $$
declare
  a uuid;
  b uuid;
  ta uuid;
  tb uuid;
  la uuid;
  lb uuid;
  -- Synthetic usage positioned inside the UTC day even during its first minute.
  base bigint := extract(epoch from date_trunc('day',now(),'UTC'))*1000;
begin
  select user_id into strict a from public.account_gate order by user_id limit 1;
  select user_id into strict b from public.account_gate where user_id<>a limit 1;
  update public.account_gate set approval_status='approved', is_active=true where user_id in (a,b);
  insert into public.conversations(user_id,created_at,updated_at) values(a,0,0) returning id into ta;
  insert into public.conversations(user_id,created_at,updated_at) values(b,0,0) returning id into tb;
  assert not has_function_privilege('authenticated','public.hands_free(uuid,text,uuid,uuid,text)','execute');
  set local role project_admin;
  assert public.hands_free(b,'start',ta,null,'UTC') = '{"status":"closed"}';
  la := (public.hands_free(a,'start',ta,null,'UTC')->>'id')::uuid;
  lb := (public.hands_free(b,'start',tb,null,'UTC')->>'id')::uuid;
  assert la is not null and lb is not null and la<>lb;
  assert public.hands_free(a,'start',ta,null,'UTC') = '{"status":"closed"}';
  assert public.hands_free(b,'renew',tb,la,'UTC') = '{"status":"closed"}';
  assert public.hands_free(b,'check',ta,la,'UTC') = '{"status":"closed"}';
  assert public.hands_free(b,'end',ta,la,'UTC') = '{"status":"closed"}';
  assert public.hands_free(a,'renew',ta,la,'UTC')->>'id'=la::text;
  perform public.hands_free(a,'end',ta,la,'UTC');
  assert public.hands_free(a,'check',ta,la,'UTC') = '{"status":"closed"}';
  assert public.hands_free(b,'renew',tb,lb,'UTC')->>'id'=lb::text;
  update public.voice_leases set started_at=0,last_renewal_at=0 where id=lb;
  assert public.hands_free(b,'renew',tb,lb,'UTC') = '{"status":"closed"}';
  assert (select duration_ms=45000 from public.voice_leases where id=lb);
  assert public.hands_free(a,'available',ta,null,'UTC')->>'status'='available';
  insert into public.voice_leases(user_id,conversation_id,client_key,language,started_at,
    last_renewal_at,date_key,utc_date_key,created_at,updated_at,status,ended_at,duration_ms,end_reason)
  select a,ta,'fixture_'||n,'en',base,base+855000,current_date,current_date,base,base+900000,
    'ended',base+900000,900000,'exhausted' from generate_series(1,1) n;
  assert public.hands_free(a,'start',ta,null,'UTC')->>'status'='exhausted';
  assert public.hands_free(b,'available',tb,null,'UTC')->>'status'='available';
  insert into public.voice_leases(user_id,conversation_id,client_key,language,started_at,
    last_renewal_at,date_key,utc_date_key,created_at,updated_at,status,ended_at,duration_ms,end_reason)
  select a,ta,'fixture_'||n,'en',base,base+855000,current_date,current_date,base,base+900000,
    'ended',base+900000,900000,'exhausted' from generate_series(2,8) n;
  assert public.hands_free(b,'start',tb,null,'UTC')->>'status'='exhausted';
  reset role;
  update public.account_gate set approval_status='revoked' where user_id=a;
  assert public.hands_free(a,'start',ta,null,'UTC') = '{"status":"closed"}';
end $$;
rollback;
