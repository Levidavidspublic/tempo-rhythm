begin;
select set_config('test.a', :'owner_id', true), set_config('test.b', :'other_id', true) \gset
update auth.users set email_verified=true where id in (:'owner_id',:'other_id');
update public.account_gate set approval_status='approved',is_active=true where user_id in (:'owner_id',:'other_id');
set local role project_admin;
-- A wake-up five hours late still sends each person one notice, and only one.
do $$
declare
  u uuid;
  due time:=((clock_timestamp()-interval '5 hours') at time zone 'UTC')::time(0);
  s jsonb;
begin
  assert not has_function_privilege('authenticated','public.flow_medtimes(uuid,text,jsonb)','execute');
  assert not has_function_privilege('anon','public.medtimes_tick()','execute');
  foreach u in array array[current_setting('test.a')::uuid,current_setting('test.b')::uuid] loop
    delete from public.medtimes where user_id=u;
    delete from public.push_subscriptions where user_id=u;
    delete from public.outreach_settings where user_id=u;
    insert into public.outreach_settings(user_id,timezone,browser_on,quiet_from,quiet_to,created_at,updated_at)
      values(u,'UTC',true,(now() at time zone 'UTC')::time+interval '2 hours',
        (now() at time zone 'UTC')::time+interval '3 hours',1,1);
    insert into public.push_subscriptions(user_id,endpoint,keys,created_at) values(u,'https://late.invalid/'||u,'{}',1);
    insert into public.medtimes(user_id,label,zone,at_time,starts,background) values
      (u,'Private','UTC',due,now()-interval '3 days',true),
      (u,'Page only','UTC',due,now()-interval '3 days',false);
    -- Without the scheduler's own field nothing late rings, for either kind.
    s:=public.flow_medtimes(u,'today','{}')->'slots';
    assert jsonb_array_length(s)=2 and not s @? '$[*] ? (@.ring == true)', 'an open page rang late';
    assert public.flow_medtimes(u,'claim',s->0)->>'error'='stale';
    s:=public.flow_medtimes(u,'today','{"catchUp":true}')->'slots';
    assert jsonb_array_length(jsonb_path_query_array(s,'$[*] ? (@.ring == true)'))=1
      and s @> '[{"name":"Private","ring":true}]', 'only a background time catches up';
  end loop;
  s:=public.medtimes_tick();
  assert jsonb_array_length(s->'sent')=2, 'a late notice was lost';
  assert s::text not like '%Private%';
  assert public.medtimes_tick()->'sent'='[]', 'a late notice came twice';
  -- A decision made meanwhile keeps the late notice away.
  u:=current_setting('test.a')::uuid;
  delete from public.medtimes_log where user_id=u;
  for s in select value from jsonb_array_elements(public.flow_medtimes(u,'today','{}')->'slots') loop
    assert public.flow_medtimes(u,'mark',s||'{"state":"taken"}')->>'claimed'='false';
  end loop;
  assert public.medtimes_tick()->'sent'='[]', 'rang after taken';
  delete from public.medtimes_log where user_id=u;
  update public.medtimes set paused=true where user_id=u;
  assert public.medtimes_tick()->'sent'='[]', 'rang while paused';
end $$;
rollback;
