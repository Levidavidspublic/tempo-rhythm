begin;
select set_config('test.a', :'owner_id', true), set_config('test.b', :'other_id', true) \gset
update auth.users set email_verified=true where id in (:'owner_id',:'other_id');
update public.account_gate set approval_status='approved',is_active=true where user_id in (:'owner_id',:'other_id');
set local role project_admin;
do $$
declare
  a uuid:=current_setting('test.a')::uuid;
  b uuid:=current_setting('test.b')::uuid;
  x jsonb:=jsonb_build_object('name','Example','time',to_char(clock_timestamp() at time zone 'UTC','HH24:MI'),'zone','UTC');
  s jsonb;
begin
  assert not has_table_privilege('authenticated','public.medtimes','select');
  assert not has_table_privilege('authenticated','public.medtimes_log','insert');
  assert not has_function_privilege('anon','public.flow_medtimes(uuid,text,jsonb)','execute');
  assert public.flow_medtimes(a,'add',x)='{}';
  assert public.flow_medtimes(a,'add',x||'{"name":" EXAMPLE "}') ->> 'error'='conflict';
  update public.medtimes set starts=starts-interval '2 minutes' where user_id=a;
  s:=public.flow_medtimes(a,'today','{}')->'slots'->0;
  assert (s->>'ring')::boolean;
  assert public.flow_medtimes(b,'today','{}')->'slots'='[]';
  assert public.flow_medtimes(b,'pause',s)->>'error'='missing';
  assert public.flow_medtimes(a,'claim',s)->>'claimed'='true';
  assert public.flow_medtimes(a,'claim',s)->>'error'='stale';
  s:=public.flow_medtimes(a,'today','{}')->'slots'->0;
  assert not (s->>'ring')::boolean;
  assert public.flow_medtimes(a,'mark',s||'{"day":"2001-01-01","state":"taken"}')->>'error'='stale';
  assert public.flow_medtimes(a,'mark',s||'{"state":"taken"}')->>'claimed'='false';
  assert public.flow_medtimes(a,'mark',s||'{"state":"skipped"}')->>'error'='stale';
  s:=public.flow_medtimes(a,'today','{}')->'slots'->0;
  assert s->>'state'='taken' and not (s->>'ring')::boolean;
  assert public.flow_medtimes(a,'mark',s||'{"state":"later"}')->>'error'='validation';
  assert public.flow_medtimes(a,'mark',s||'{"state":"unsure"}')->>'claimed'='false';
  s:=public.flow_medtimes(a,'today','{}')->'slots'->0;
  assert public.flow_medtimes(a,'mark',s||'{"state":"later"}')->>'error'='validation','Later after Undo';
  assert jsonb_array_length(public.flow_medtimes(a,'history','{}')->'history')=2;
  assert public.flow_medtimes(b,'history','{}')->'history'='[]';
  assert not has_function_privilege('authenticated','public.medtimes_tick()','execute');
  insert into public.outreach_settings(user_id,timezone,browser_on,quiet_from,quiet_to,created_at,updated_at)
    values(a,'UTC',true,(now() at time zone 'UTC')::time+interval '2 hours',
      (now() at time zone 'UTC')::time+interval '3 hours',1,1);
  insert into public.push_subscriptions(user_id,endpoint,keys,created_at)
    values(a,'https://one.invalid','{}',1),(a,'https://two.invalid','{}',2);
  assert public.flow_medtimes(a,'add',x||'{"name":"Private","background":true}')='{}';
  update public.medtimes set starts=starts-interval '2 minutes' where user_id=a and background;
  s:=public.medtimes_tick();
  assert jsonb_array_length(s->'sent')=1 and s#>>'{sent,0,target,endpoint}'='https://two.invalid';
  assert s::text not like '%Private%';
  assert public.medtimes_tick()->'sent'='[]';
  update public.account_gate set is_active=false where user_id=a;
  assert public.flow_medtimes(a,'today','{}')->>'error'='approval';
  assert ('2026-03-08 02:30'::timestamp at time zone 'America/New_York' at time zone 'America/New_York')::time='03:30';
  assert ('2026-11-01 01:30'::timestamp at time zone 'America/New_York')='2026-11-01 06:30Z'::timestamptz;
end $$;
-- Replace only the clock inside this rolled-back fixture, never the public API.
do $$
begin
  execute replace(pg_get_functiondef('public.flow_medtimes(uuid,text,jsonb)'::regprocedure),
    'clock_timestamp()', 'current_setting(''test.instant'')::timestamptz');
end $$;
do $$
declare
  u uuid:=current_setting('test.b')::uuid;
  s jsonb;
  h jsonb;
begin
  perform set_config('test.instant','2026-12-28 23:30Z',true);
  assert public.flow_medtimes(u,'add','{"name":"Evening","time":"23:30","zone":"UTC"}')='{}';
  update public.medtimes set starts='2026-12-28 20:00Z' where user_id=u;
  s:=public.flow_medtimes(u,'today','{}')->'slots'->0;
  assert (s->>'ring')::boolean;
  perform set_config('test.instant','2026-12-29 00:05Z',true);
  h:=public.flow_medtimes(u,'history','{}')->'history';
  assert public.flow_medtimes(u,'mark',s||'{"day":"2026-12-29","state":"taken"}')->>'error'='stale';
  assert public.flow_medtimes(u,'today','{}')->'slots'->0 = s||'{"ring":false,"delay":false}', 'lost unanswered evening';
  assert h->0 @> '{"day":"2026-12-28","state":"unsure"}';
  assert public.flow_medtimes(u,'mark',s||'{"state":"taken"}')->>'claimed'='false';
  assert public.flow_medtimes(u,'today','{}')#>>'{slots,0,state}'='planned';
  h:=public.flow_medtimes(u,'history','{}')->'history';
  assert jsonb_array_length(h)=1 and h->0 @> '{"day":"2026-12-28","state":"taken"}';

  perform set_config('test.instant','2026-12-29 23:30Z',true);
  s:=public.flow_medtimes(u,'today','{}')->'slots'->0;
  assert public.flow_medtimes(u,'claim',s)->>'claimed'='true';
  s:=public.flow_medtimes(u,'today','{}')->'slots'->0;
  perform set_config('test.instant','2026-12-30 00:05Z',true);
  assert public.flow_medtimes(u,'today','{}')->'slots'->0=s||'{"delay":false}';
  assert public.flow_medtimes(u,'history','{}')#>'{history,0}' @> '{"day":"2026-12-29","state":"unsure"}';
  perform set_config('test.instant','2026-12-30 23:30Z',true);
  assert public.flow_medtimes(u,'mark',s||'{"state":"taken"}')->>'error'='stale';
  assert public.flow_medtimes(u,'today','{}')#>>'{slots,0,ring}'='true';
  perform set_config('test.instant','2027-01-01 00:05Z',true);
  h:=public.flow_medtimes(u,'history','{}')->'history';
  assert jsonb_array_length(h)=4 and h->0 @> '{"day":"2026-12-31","state":"unsure"}';
  s:=public.flow_medtimes(u,'today','{}')->'slots'->0;
  assert public.flow_medtimes(u,'pause',s)='{}';
  s:=public.flow_medtimes(u,'today','{}')->'slots'->0;
  assert s @> '{"paused":true,"state":"unsure","log":false}';
  assert public.flow_medtimes(u,'resume',s)='{}';
  s:=public.flow_medtimes(u,'today','{}')->'slots'->0;
  assert s @> '{"day":"2026-12-31","state":"unsure","log":true,"ring":false}';
  assert public.flow_medtimes(u,'pause',s)='{}';
  perform set_config('test.instant','2027-01-02 00:05Z',true);
  s:=public.flow_medtimes(u,'today','{}')->'slots'->0;
  assert public.flow_medtimes(u,'resume',s)='{}';
  assert public.flow_medtimes(u,'history','{}')->'history'=h;
  assert public.flow_medtimes(u,'today','{}')#>>'{slots,0,state}'='planned';
end $$;
reset role;
delete from auth.users where id=:'owner_id';
do $$ begin
  assert not exists(select from public.medtimes where user_id=current_setting('test.a')::uuid);
  assert not exists(select from public.medtimes_log where user_id=current_setting('test.a')::uuid);
end $$;
rollback;
