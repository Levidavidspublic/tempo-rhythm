begin;
do $$
declare
  u uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  k uuid := gen_random_uuid();
  a jsonb := jsonb_build_object('id',k,'title','Forest','body','Cedar','day',current_date);
  h jsonb;
begin
  insert into auth.users(id,email,email_verified) values(u,'forest@example.invalid',true),(b,'lakeview@example.invalid',true);
  update public.account_gate set approval_status='approved' where user_id=u;
  update public.profiles set onboarded_at=1 where user_id=u;
  perform set_config('request.jwt.claim.sub',u::text,true);
  insert into public.notes(id,user_id,title,body,created_at,updated_at) values(k,u,'Spruce','Birch',1,1);
  insert into public.imported_history values(u,k,'[{"before":"Pine"}]');
  update public.notes set title='Forest',body='Cedar' where user_id=u and id=k;
  h := public.flow_pages(u,'versions','{}',edit_history=>true)#>'{items,0}';
  assert h#>>'{words,body}'='Birch';
  assert public.flow_private(u,'revision','{}')->>'revision'='0';
  assert public.flow_private(b,'move',a)->>'error'='missing';
  assert public.flow_private(u,'move',a)#>>'{entry,body}'='Cedar';
  assert public.flow_private(u,'draft',a)->>'ordinary'='false';
  assert public.flow_private(u,'revision','{}')->>'revision'='1';
  assert public.flow_private(b,'revision','{}')->>'revision'='0';
  assert public.flow_private(b,'draft',a)->>'ordinary'='true';
  assert public.flow_pages(u,'versions','{}',edit_history=>true)->'items'='[]'::jsonb;
  assert public.flow_pages(u,'restore_version',h,edit_history=>true)->>'error'='missing';
  assert public.flow_pages(b,'restore_version',h,edit_history=>true)->>'error'='missing';
  assert public.flow_pages(u,'save_tasks',a||jsonb_build_object('noteId',k,'tasks','[]'::jsonb),'Cedar','Forest')->>'error'='missing';
  assert public.my_things(u,'read','Pages','{"personal":true,"offset":0}')->'rows'='[]'::jsonb;
  assert public.flow_coach(u,'context','{"text":"Birch"}')->'notes'='[]'::jsonb;
  assert public.flow_private(u,'save',a||'{"rev":1,"body":"Leaf","tags":""}')#>>'{entry,body}'='Leaf';
  assert not exists(select from public.edit_versions where item=k);
  assert exists(select from private_pages.history where owner_id=u and id=k
    and versions#>>'{0,words,body}'='Birch' and imported#>>'{0,before}'='Pine');
  assert public.flow_private(u,'erase',a||'{"rev":2,"yes":true}')->>'erased'='true';
  assert not exists(select from private_pages.history where id=k);
  assert public.flow_private(u,'draft',a)->>'ordinary'='false';
  assert not exists(select from public.edit_versions where item=k);
end $$;
rollback;
