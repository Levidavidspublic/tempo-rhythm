begin;
set local role project_admin;
do $$
declare
  d uuid := gen_random_uuid();
  c uuid := gen_random_uuid();
  result jsonb;
  failures text[] := '{}';
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  draft jsonb := '{"day":"2027-01-02","revision":0,"settings":{"AI-ALL-TONE":2,"REM-QUIETFROM":"22:00","REM-QUIETTO":"07:00","REM-MAX":1,"AI-FIRST-ON":"off"},"sheet":{"answers":{"task":"Fern","tone":"Gentle","quiet":null,"first":"No"}}}';
begin
  insert into auth.users(id,email,email_verified) values
    (a,a::text||'@example.invalid',true),(b,b::text||'@example.invalid',true);
  if public.flow_start(a,'save',draft)->>'error' is distinct from 'forbidden' then raise exception 'pending'; end if;
  update public.account_gate set approval_status='approved' where user_id in (a,b);
  if public.flow_start(a,'save',draft)->>'revision' is distinct from '1' or
     public.flow_start(a,'read','{}')->'sheet' is distinct from draft->'sheet'
    then raise exception 'resume'; end if;
  if public.flow_start(b,'read','{}')->>'revision' is distinct from '0' then raise exception 'leak'; end if;
  if public.flow_start(a,'save',draft)->>'error' is distinct from 'stale' then raise exception 'duplicate'; end if;
  if (select count(*) from public.tasks where user_id=a and title='Fern' and do_on='2027-01-02')<>1
     or not exists(select from public.coach_settings where user_id=a and dial=2)
     or not exists(select from public.user_preferences where user_id=a and not in_app_notifications)
    then raise exception 'effects'; end if;
  draft := '{"revision":1,"sheet":{"answers":{}}}';
  if public.flow_start(a,'save',draft)->>'revision' is distinct from '2' then raise exception 'remove'; end if;
  if public.flow_start(a,'save',draft)->>'error' is distinct from 'stale' then raise exception 'race'; end if;
  if exists(select from public.tasks where user_id=a and deleted_at is null) then raise exception 'still visible'; end if;
  draft := '{"day":"2027-01-02","revision":0,"sheet":{"answers":{"task":"Read a page"}}}';
  if public.flow_start(b,'save',draft)->>'revision' is distinct from '1' then raise exception 'other'; end if;
  draft := '{"day":"2027-01-02","revision":1,"steps":["Open","Read","Pause"],"sheet":{"answers":{"task":"Read a page","small":"Smaller"}}}';
  if public.flow_start(b,'save',draft)->>'revision' is distinct from '2' then raise exception 'split'; end if;
  if not exists(select from public.tasks where user_id=b and jsonb_array_length(checklist)=3 and checklist->0->>'text'='Open')
    then raise exception 'steps'; end if;
  -- The server sends no steps for a medicine. Then the task is saved whole, also after a task that had steps.
  draft := '{"day":"2027-01-02","revision":2,"steps":[],"sheet":{"answers":{"task":"Take my Ritalin","small":"Yes"}}}';
  if public.flow_start(b,'save',draft)->>'revision' is distinct from '3' then raise exception 'medicine'; end if;
  if not exists(select from public.tasks where user_id=b and title='Take my Ritalin' and checklist is null)
    then raise exception 'medicine steps'; end if;
  update public.tasks set title='My newer title',updated_at=updated_at+1 where user_id=b;
  if public.flow_start(b,'save','{"revision":3,"sheet":{"answers":{"task":"Old words"}}}')->>'error' is distinct from 'conflict'
     or public.flow_start(b,'read','{"day":"2027-01-02"}')->>'revision' is distinct from '3'
    then raise exception 'planner conflict'; end if;
  insert into public.day_plans(user_id,local_date,mode,status,created_at,updated_at)
    values(b,'2027-01-02','small','draft',1,1);
  if public.flow_start(b,'read','{"day":"2027-01-02"}')->>'quiet' is distinct from 'true'
    then raise exception 'hard day'; end if;
  insert into public.time_blocks(user_id,local_date,title,start_minute,duration_minutes,starts_at_ms,ends_at_ms,kind,status,source,created_at,updated_at)
    values(b,current_date,'Rest',0,10,public.reach_ms(clock_timestamp())-60000,
      public.reach_ms(clock_timestamp())+540000,'break','planned','user',1,1);
  if public.flow_start(b,'read','{"day":"2027-01-03"}')->>'quiet' is distinct from 'true'
    then raise exception 'rest block'; end if;
  insert into auth.users(id,email,email_verified) values(c,c::text||'@example.invalid',true);
  update public.account_gate set approval_status='approved' where user_id=c;
  insert into public.user_preferences(user_id,in_app_notifications) values(c,true);
  perform public.flow_reach(c,'settings','{"change":{"quietFrom":"20:00","quietTo":"09:30","morningAt":"09:45","eveningAt":"19:00","maxPerDay":4}}');
  result := public.flow_start(c,'read','{}');
  if not (result->'existing' @> '{"quiet":"20:00 – 09:30","first":"Both"}') then
    failures := failures || array['missing existing settings'];
  end if;
  draft := '{"revision":0,"settings":{"REM-QUIETFROM":"22:00","REM-QUIETTO":"07:00","REM-MAX":1,"AI-FIRST-ON":"off"},"sheet":{"answers":{"quiet":null,"first":null}}}';
  result := public.flow_start(c,'save',draft);
  if result->>'revision' is distinct from '1' or not exists(select from public.outreach_settings where user_id=c
    and quiet_from='20:00' and quiet_to='09:30' and morning_at='09:45' and evening_at='19:00' and max_per_day=4)
    or not exists(select from public.user_preferences where user_id=c and in_app_notifications)
    then failures := failures || array['skip overwrote settings']; end if;
  result := public.flow_start(c,'save','{"revision":1,"sheet":{"answers":{}}}');
  if not exists(select from public.outreach_settings where user_id=c and max_per_day=4)
    then failures := failures || array['undo lost schedule']; end if;

  perform public.flow_reach(c,'settings','{"change":{"quietFrom":"22:00","quietTo":"07:00","eveningAt":"21:30"}}');
  draft := '{"revision":2,"settings":{"REM-QUIETFROM":"21:00","REM-QUIETTO":"08:00"},"sheet":{"answers":{"quiet":"21:00 – 08:00"}}}';
  result := public.flow_start(c,'save',draft);
  if result->>'error' is distinct from 'validation' or
    public.flow_start(c,'read','{}')->>'revision' is distinct from '2' or
    not exists(select from public.outreach_settings where user_id=c and quiet_from='22:00')
    then failures := failures || array['quiet refusal committed']; end if;
  result := public.flow_start(c,'save',jsonb_build_object('revision',public.flow_start(c,'read','{}')->'revision',
    'sheet','{"answers":{"first":"No"}}'::jsonb,'settings','{"REM-MAX":6,"AI-FIRST-ON":"off"}'::jsonb));
  if result->>'error' is distinct from 'validation' or
    not exists(select from public.user_preferences where user_id=c and in_app_notifications)
    then failures := failures || array['message refusal committed']; end if;
  result := public.flow_start(c,'save','{"revision":2,"sheet":{"answers":{"first":"Both","quiet":"22:00 – 07:00"}},
    "settings":{"AI-FIRST-ON":"on","REM-MAX":2,"REM-QUIETFROM":"22:00","REM-QUIETTO":"07:00"}}');
  if result->>'revision' is distinct from '3' or not exists(select from public.start_answers where user_id=c
    and settings @> '{"REM-MAX":4,"REM-MORNING":"09:45","REM-EVENING":"21:30"}')
    then failures := failures || array['import reset custom schedule']; end if;
  insert into auth.users(id,email,email_verified) values(d,d::text||'@example.invalid',true);
  update public.account_gate set approval_status='approved' where user_id=d;
  insert into public.user_preferences(user_id,theme) values(d,'dark');
  if public.flow_start(d,'read','{}')->'existing' ? 'first' then
    failures := failures || array['theme answered messages'];
  end if;
  insert into public.outreach_settings(user_id,created_at,updated_at) values(d,1,1);
  if public.flow_start(d,'read','{}')->'existing' ?| array['first','quiet'] then
    failures := failures || array['default schedule answered questions'];
  end if;
  delete from public.user_preferences where user_id=d;
  draft := '{"revision":0,"sheet":{"answers":{"first":"Both","quiet":"21:00 – 08:00"}},
    "settings":{"AI-FIRST-ON":"on","REM-MAX":2,"REM-QUIETFROM":"21:00","REM-QUIETTO":"08:00"}}';
  result := public.flow_start(d,'save',draft);
  if result->>'revision' is distinct from '1' or not exists(select from public.outreach_settings
    where user_id=d and max_per_day=2 and quiet_from='21:00' and quiet_to='08:00')
    then raise exception 'start choices'; end if;
  result := public.flow_start(d,'save','{"revision":1,"sheet":{"answers":{"first":null,"quiet":null}},
    "settings":{"AI-FIRST-ON":"off","REM-MAX":1,"REM-QUIETFROM":"22:00","REM-QUIETTO":"07:00"}}');
  if not exists(select from public.user_preferences where user_id=d and not in_app_notifications)
    or not exists(select from public.outreach_settings where user_id=d and max_per_day=1)
    then failures := failures || array['remove left messages on']; end if;
  if not exists(select from public.outreach_settings where user_id=d and quiet_from='22:00' and quiet_to='07:00')
    then failures := failures || array['remove left quiet time']; end if;
  perform public.flow_start(d,'save',draft || '{"revision":2}'::jsonb);
  perform public.flow_start(d,'save','{"revision":3,"sheet":{"answers":{}}}');
  result := public.flow_start(d,'save','{"revision":4,"sheet":{"answers":{"first":null,"quiet":null}},
    "settings":{"AI-FIRST-ON":"off","REM-MAX":1,"REM-QUIETFROM":"22:00","REM-QUIETTO":"07:00"}}');
  if result->>'revision' is distinct from '5'
    or not exists(select from public.user_preferences where user_id=d and not in_app_notifications)
    or not exists(select from public.outreach_settings where user_id=d and max_per_day=1 and quiet_from='22:00' and quiet_to='07:00')
    then failures := failures || array['undo then skip left settings']; end if;
  -- A newer edit in Settings has priority over Start's old answer.
  perform public.flow_start(d,'save',draft || '{"revision":5}'::jsonb);
  perform public.flow_reach(d,'settings','{"change":{"quietFrom":"22:30","quietTo":"07:30","maxPerDay":4}}');
  result := public.flow_start(d,'save','{"revision":6,"sheet":{"answers":{"first":null,"quiet":null}},
    "settings":{"AI-FIRST-ON":"off","REM-MAX":1,"REM-QUIETFROM":"22:00","REM-QUIETTO":"07:00"}}');
  if result->>'revision' is distinct from '7'
    or not exists(select from public.user_preferences where user_id=d and in_app_notifications)
    or not exists(select from public.outreach_settings where user_id=d and max_per_day=4 and quiet_from='22:30' and quiet_to='07:30')
    then failures := failures || array['remove overwrote newer settings']; end if;
  if cardinality(failures)>0 then raise exception '%',failures; end if;
  update public.account_gate set approval_status='revoked' where user_id=a;
  if public.flow_start(a,'read','{}')->>'error' is distinct from 'forbidden' then raise exception 'revoked'; end if;
  if has_function_privilege('authenticated','public.flow_start(uuid,text,jsonb)','execute')
    or has_function_privilege('anon','public.flow_start(uuid,text,jsonb)','execute')
    or has_table_privilege('authenticated','public.start_answers','insert,update,select')
    then raise exception 'client access'; end if;
  delete from auth.users where id=a;
  if exists(select from public.start_answers where user_id=a) then raise exception 'cascade'; end if;
end $$;
rollback;
