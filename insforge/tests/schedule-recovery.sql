-- Fixed spring-forward morning. Replace only the wall clock in this
-- transaction so the actual loop, proposal writes and locks still run.
begin;
do $$
declare
  u uuid := gen_random_uuid();
  args jsonb := '{"date":"2026-03-08","browserZone":"America/New_York"}';
  ideas jsonb;
  s bigint;
begin
  execute replace(pg_get_functiondef('public.flow_today(uuid,text,jsonb)'::regprocedure),
    'clock_timestamp()', $clock$timestamptz '2026-03-08 06:25:00+00'$clock$);
  insert into auth.users(id,email) values(u,'schedule@example.invalid');
  insert into public.tasks(user_id,title,status,priority,do_on,time_estimate,created_at,updated_at)
    select u,'Read '||i,'todo','medium','2026-03-08',60,i,i from generate_series(1,3) i;
  ideas := public.flow_today(u,'suggest_day',args)->'proposals';
  assert jsonb_array_length(ideas)=3, ideas::text;
  for i in 1..2 loop
    assert (ideas->i->'payload'->>'startsAtMs')::bigint >=
      (ideas->(i-1)->'payload'->>'endsAtMs')::bigint+300000, ideas::text;
  end loop;
  s := (ideas#>>'{0,payload,startsAtMs}')::bigint;
  insert into public.calendar_events(user_id,title,starts_at_ms,ends_at_ms,created_at,updated_at)
    values(u,'Busy',s,s+1800000,1,1);
  ideas := public.flow_today(u,'suggest_day',args)->'proposals';
  assert jsonb_array_length(ideas)>0 and not exists(select from jsonb_array_elements(ideas) card
    where (card#>>'{payload,startsAtMs}')::bigint < s+1800000), ideas::text;

  -- Havana had two midnights. The first belongs to Nov 1 only.
  insert into public.calendar_events(user_id,title,starts_at_ms,ends_at_ms,created_at,updated_at)
    select u,'Midnight',ms,ms+60000,1,1 from (
      select (extract(epoch from timestamptz '2026-11-01 04:15+00')*1000)::bigint ms) t;
  assert public.flow_today(u,'range','{"from":"2026-11-01","to":"2026-11-01","browserZone":"America/Havana"}')
    ->'events' @> '[{"title":"Midnight"}]';
  assert public.flow_today(u,'range','{"from":"2026-10-31","to":"2026-10-31","browserZone":"America/Havana"}')
    ->'events'='[]'::jsonb;
end $$;
rollback;
