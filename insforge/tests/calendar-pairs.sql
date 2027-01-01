begin;
do $$
declare
  u uuid := gen_random_uuid();
  v uuid := gen_random_uuid();
  r jsonb;
  card uuid;
  b uuid := gen_random_uuid();
  e uuid := gen_random_uuid();
  at_ms bigint := 1893498300000;
  a jsonb := jsonb_build_object('kind','event','id',e,'version',1,'startsAtMs',at_ms,'endsAtMs',at_ms+900000);
begin
  insert into auth.users(id,email) values(u,u::text||'@example.invalid'),(v,v::text||'@example.invalid');
  insert into public.time_blocks(id,user_id,title,local_date,start_minute,duration_minutes,starts_at_ms,ends_at_ms,
    kind,status,source,created_at,updated_at)
    values(b,u,'Rest','2030-01-01',700,20,at_ms-300000,at_ms+900000,'break','planned','user',1,1);
  insert into public.calendar_events(id,user_id,title,starts_at_ms,ends_at_ms,created_at,updated_at)
    values(e,u,'Meeting',at_ms+900000,at_ms+1800000,1,1);
  r := public.flow_today(u,'move',a);
  assert r#>>'{overlap,hits,0,minutes}'='15' and r#>>'{overlap,hits,0,title}'='Rest', r::text;
  assert (r#>>'{overlap,nearest}')::bigint=at_ms+900000;
  assert (select starts_at_ms from public.calendar_events where id=e)=at_ms+900000;
  assert public.flow_today(v,'check_time',r->'overlap')='{}';
  assert public.flow_today(u,'check_time',(r->'overlap')||jsonb_build_object('keep',r#>'{overlap,hits}'))='{}';
  assert public.flow_today(u,'move',a) ? 'item';
  update public.time_blocks set title='Short rest',starts_at_ms=starts_at_ms,ends_at_ms=ends_at_ms where id=b;
  assert exists(select from public.time_blocks where id=b and title='Short rest');
  update public.calendar_events set starts_at_ms=at_ms+60000 where id=e;
  begin
    insert into public.calendar_events(user_id,title,starts_at_ms,ends_at_ms,created_at,updated_at)
      values(u,'Other device',at_ms,at_ms+600000,1,1);
    raise exception 'unchecked save';
  exception when sqlstate 'PT409' then
    assert sqlerrm::jsonb#>>'{overlap,hits,0,minutes}'='10';
  end;
  r := public.flow_proposal(u,'propose','{"from":{"area":"coach","id":"chat-1"},"items":[
    {"kind":"event","title":"Read","confidence":1,"why":null,
    "payload":{"title":"Read","startsAtMs":1893498300000,"endsAtMs":1893498900000}}]}');
  card := (r#>>'{proposals,0,id}')::uuid;
  r := public.flow_proposal(u,'accept',jsonb_build_object('id',card));
  assert r ? 'overlap' and r#>>'{payload,title}'='Read',r::text;
  assert (select status from public.flow_proposals where id=card)='pending';
  assert not exists(select from public.calendar_events where id=card);
  assert public.flow_today(u,'check_time',(r->'overlap')||jsonb_build_object('keep',r#>'{overlap,hits}'))='{}';
  r := public.flow_proposal(u,'accept',jsonb_build_object('id',card));
  assert r->>'savedId'=card::text,r::text;
  assert (select starts_at_ms from public.calendar_events where id=card)=at_ms;
  insert into public.outreach_settings(user_id,timezone,created_at,updated_at) values(u,'UTC',1,1);
  r := public.flow_today(u,'check_time',jsonb_build_object('key','event:'||e,'start',at_ms+43200000,'end',at_ms+43800000));
  assert r#>>'{overlap,hits,0,title}'='Quiet time',r::text;
  update public.outreach_settings set quiet_from='11:00',quiet_to='12:30' where user_id=u;
  update public.time_blocks set title='Break',starts_at_ms=starts_at_ms,ends_at_ms=ends_at_ms where id=b;
  assert exists(select from public.time_blocks where id=b and title='Break');
  begin
    update public.time_blocks set starts_at_ms=starts_at_ms+60000 where id=b;
    raise exception 'unchecked block move';
  exception when sqlstate 'PT409' then null;
  end;
end $$;
rollback;
