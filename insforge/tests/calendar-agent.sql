begin;
do $$
declare
 u uuid := gen_random_uuid();
 e uuid;
 stamp bigint;
 r jsonb;
 a jsonb;
 at_ms bigint := 1893498300000;
 h text := repeat('a',64);
begin
 insert into auth.users(id,email) values(u,u::text||'@example.invalid');
 update public.account_gate set approval_status='approved',is_active=true where user_id=u;
 update auth.users set email_verified=true where id=u;
 perform set_config('request.jwt.claim.sub',u::text,true);
 perform public.flow_ensure_profile();
 update public.profiles set name='Owner',onboarded_at=1 where user_id=u;
 insert into public.mcp_tokens(user_id,name,token_hash,prefix,created_at,updated_at) values(u,'Local',h,'tmcp_aaa',1,1);
 insert into public.calendar_events(user_id,title,starts_at_ms,created_at,updated_at)
 values(u,'Meeting',at_ms,1,1) returning id into e;
 stamp := public.flow_archive('calendar_events',e,false);
 insert into public.time_blocks(user_id,title,local_date,start_minute,duration_minutes,starts_at_ms,ends_at_ms,
    kind,status,source,created_at,updated_at)
    values(u,'Private1280','2030-01-01',540,25,at_ms,at_ms+1500000,'focus','planned','user',1,1);
 set local role authenticated;
 begin
   update public.calendar_events set deleted_at=null where id=e;
   raise exception 'Direct restore skipped the guard';
 exception when sqlstate 'PT409' then null;
 end;
 perform public.flow_archive('calendar_events',e,true,stamp);
 reset role;
 assert (select deleted_at is null and title='Meeting' from public.calendar_events where id=e);
 assert not exists(select from public.calendar_pairs where user_id=u);
 r := public.connect_mcp(h,'calendar_update',jsonb_build_object('eventId',e,'title','Renamed'));
 assert r#>>'{event,title}'='Renamed',r::text;
 a := jsonb_build_object('title','Read','startsAtMs',at_ms);
 r := public.connect_mcp(h,'calendar_create',a);
 assert r#>>'{overlap,hits,0,title}'='Private1280' and r#>>'{overlap,hits,0,minutes}'='25',r::text;
 assert (select window_count=2 from public.mcp_tokens where user_id=u);
 assert not exists(select from public.calendar_events where user_id=u and title='Read');
 assert public.connect_mcp(h,'calendar_create',a||'{"keepBoth":[]}') ? 'overlap';
 r := public.connect_mcp(h,'calendar_create',a||jsonb_build_object('keepBoth',r#>'{overlap,hits}'));
 assert r#>>'{event,title}'='Read',r::text;
 a := jsonb_build_object('eventId',e,'startsAtMs',at_ms+60000);
 r := public.connect_mcp(h,'calendar_update',a);
 assert r ? 'overlap' and (select starts_at_ms=at_ms from public.calendar_events where id=e),r::text;
 r := public.connect_mcp(h,'calendar_update',a||jsonb_build_object('keepBoth',r#>'{overlap,hits}'));
 assert (r#>>'{event,startsAtMs}')::bigint=at_ms+60000,r::text;
 assert (select window_count=6 from public.mcp_tokens where user_id=u);
 insert into public.calendar_events(user_id,title,start_date,end_date,created_at,updated_at)
 values(u,'All day','2030-01-03','2030-01-04',1,1) returning id into e;
 insert into public.outreach_settings(user_id,timezone,created_at,updated_at) values(u,'UTC',1,1);
 stamp := public.flow_archive('calendar_events',e,false);
 perform public.flow_archive('calendar_events',e,true,stamp);
 assert (select deleted_at is null and title='All day' from public.calendar_events where id=e);
end $$;
rollback;
