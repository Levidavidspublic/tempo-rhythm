-- Run after seeding the two local harness users. Invented data only.
begin;
do $$
declare
 u uuid:='00000000-0000-4000-8000-000000000001'; v uuid:='00000000-0000-4000-8000-000000000002';
 r uuid; g uuid; k uuid; j uuid; c uuid; b jsonb; a jsonb; first_key uuid; first_room uuid; first_agent uuid; dest uuid:=gen_random_uuid(); confirm jsonb;
begin
 assert not has_function_privilege('authenticated','public.part_accounts(uuid,text,jsonb)','execute');
 assert not has_table_privilege('anon','public.account_calls','select');
 insert into public.account_preferences(user_id,tier,zone) values(u,50,'Asia/Jerusalem'),(v,50,'UTC');
 for i in 1..2 loop
  r:=gen_random_uuid(); g:=gen_random_uuid(); k:=gen_random_uuid(); j:=gen_random_uuid(); c:=gen_random_uuid();
  if i=1 then first_key:=k; first_room:=r; first_agent:=g; end if;
  insert into public.rooms(id,user_id,title) values(r,u,'Room '||i);
  insert into public.room_agents(id,user_id,room_id,handle,display_name,kind) values(g,u,r,'lead','Lead','builtin');
  insert into public.ai_keys(id,user_id,provider,label,base_url,model_list,secret_ciphertext,secret_hint)
   values(k,u,'anthropic','Sample','https://example.invalid','["practice"]','invented-ciphertext','end'||i);
  a:=jsonb_build_object('revision',public.account_book(u)->>'revision','version',1,'provider','anthropic','profile',
   jsonb_build_object('id',k,'name','Work '||i,'word','Tree','colour','Pine','daily',25,'monthly',100,
    'paused',false,'empty','ask','fallback',''));
  assert public.part_accounts(v,'save',a||jsonb_build_object('revision',public.account_book(v)->>'revision'))->>'error'='missing';
  b:=public.part_accounts(u,'save',a);
  assert jsonb_array_length(b->'accounts')=i,b::text;
  assert b::text not like '%invented-ciphertext%';
  assert public.part_accounts(u,'save',a)->>'error'='changed';
  b:=public.part_accounts(u,'bind',jsonb_build_object('room',r,'agent','','account',k,'running','stop',
   'revision',b->>'revision','limits','{"job":25,"daily":100,"monthly":1000}'::jsonb));
  assert b ? 'accounts',b::text;
  a:=jsonb_build_object('id',c,'agent',g,'room',r,'job',j,'model','practice','eligible',jsonb_build_array(k),'maximum',25,'unknown',false);
  assert public.part_accounts(v,'reserve',a)->>'error'='missing';
  b:=public.part_accounts(u,'reserve',a);
  assert (b->>'account')::uuid=k,b::text;
  assert public.part_accounts(u,'reserve',a)->>'error'='changed';
  assert public.part_accounts(v,'settle',jsonb_build_object('id',c,'cost',0))->>'error'='changed';
  assert public.part_accounts(u,'settle',jsonb_build_object('id',c,'cost',20))->>'accepted'='true';
  assert exists(select from public.account_calls where user_id=u and account=k and model='practice' and id=c and cost=20);
  assert public.part_accounts(u,'reserve',a||jsonb_build_object('id',gen_random_uuid()))->>'error'='limit';
 end loop;
 assert public.account_book(v)->'accounts'='[]'::jsonb;
 assert public.account_book(v)->'history'='[]'::jsonb;
 a:=jsonb_build_object('id',gen_random_uuid(),'agent',first_agent,'room',first_room,'job',gen_random_uuid(),
   'model','practice','eligible',jsonb_build_array(first_key),'maximum',5,'unknown',true);
 assert public.part_accounts(u,'reserve',a)->>'error'='unknown';
 perform public.part_accounts(u,'approve',jsonb_build_object('id',a->>'job','revision',public.account_book(u)->>'revision'));
 assert public.part_accounts(u,'reserve',a)->>'account'=first_key::text;
 perform public.part_accounts(u,'settle',jsonb_build_object('id',a->>'id','cost',null));
 assert public.account_book(u)->'history'->0->'cost'='null'::jsonb;
 -- A different company must be configured first, then confirmed for this exact job.
 insert into public.ai_keys(id,user_id,provider,label,base_url,model_list,secret_ciphertext,secret_hint)
  values(dest,u,'openai','Sample','https://example.invalid','["practice","other"]','invented-ciphertext','end3');
 insert into public.account_profiles(user_id,id,name,word,colour,daily,monthly,paused,empty,version)
  values(u,dest,'Other','Tree','Clay',100,100,false,'ask',1);
 update public.account_profiles set empty='next',fallback=dest where user_id=u and id=first_key;
 j:=gen_random_uuid();
 a:=a||jsonb_build_object('id',gen_random_uuid(),'job',j,'unknown',false,'eligible',jsonb_build_array(first_key,dest));
 assert public.part_accounts(u,'reserve',a)->>'error'='limit';
 assert exists(select from public.account_jobs where user_id=u and id=j and account=first_key);
 confirm:=jsonb_build_object('id',j,'account',dest,'version',1,'revision',public.account_book(u)->>'revision');
 assert public.part_accounts(u,'fallback',confirm||jsonb_build_object('account',k))->>'error'='fallback';
 assert public.part_accounts(u,'fallback',confirm) ? 'accounts';
 assert public.part_accounts(u,'fallback',confirm)->>'error'='changed';
 assert public.part_accounts(u,'reserve',a||'{"maximum":6}'::jsonb)->>'error'='changed';
 assert public.part_accounts(u,'reserve',a||'{"model":"other"}'::jsonb)->>'error'='changed';
 assert public.part_accounts(u,'reserve',a)->>'account'=dest::text;
 update public.account_preferences set tier=20 where user_id=u;
 assert public.part_accounts(u,'reserve',a)->>'error'='plan';
 assert jsonb_array_length(public.account_book(u)->'history')=4;
 assert not exists(select from public.account_jobs where user_id=u and state='working');
 delete from auth.users where id=u;
 assert not exists(select from public.account_preferences where user_id=u);
 assert not exists(select from public.account_calls where user_id=u);
 assert not exists(select from public.account_profiles where user_id=u);
 assert not exists(select from public.account_rooms where user_id=u);
 assert not exists(select from public.account_jobs where user_id=u);
end $$;
rollback;
