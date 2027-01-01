begin;
do $$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); x jsonb; ms bigint:=public.reach_ms('2026-03-13 20:00Z');
begin
 insert into auth.users(id,email) values(a,a::text||'@example.invalid'),(b,b::text||'@example.invalid');
 x:=jsonb_build_object('owner',a,'settings','{"edge":"08:00","version":0,"rules":[{"name":"Rest","zone":"America/New_York","start":"2026-03-06T16:00","end":"2026-03-07T17:30","weekly":true,"stop":"15:30","quiet":["Reminders"]}]}'::jsonb);
 assert public.flow_quiet(a,'quiet_save',x)->>'version'='1';
 assert public.flow_quiet(b,'quiet_read',x)->>'error'='forbidden';
 assert public.flow_quiet(b,'quiet_save',x)->>'error'='forbidden';
 assert public.flow_quiet(b,'quiet_read',jsonb_build_object('owner',b))->'rules'='[]'::jsonb;
 assert public.flow_quiet(a,'quiet_save',x)->>'error'='stale';
 assert not has_table_privilege('authenticated','public.quiet_times','select');
 assert not has_function_privilege('authenticated','public.flow_quiet(uuid,text,jsonb)','execute');
 assert public.quiet_overlap(a,ms,ms+1,'Reminders');
 assert not public.quiet_overlap(b,ms,ms+1,'Reminders');
 assert not public.quiet_overlap(a,ms,ms+1,'Morning message');
 assert public.quiet_overlap(a,ms-60000,ms,'plan');
 assert not public.quiet_overlap(a,ms-60000,ms,'Reminders');
 insert into public.coach_outreach(user_id,kind,due_at,sent_at,body,state,once_key,created_at,updated_at)
 values(a,'start',ms,ms,'Example','sent','example',ms,ms);
 assert public.flow_quiet(a,'quiet_summary',jsonb_build_object('owner',a,'start',ms,'end',ms+1))->>'messages'='1';
 assert public.flow_quiet(b,'quiet_summary',jsonb_build_object('owner',b,'start',ms,'end',ms+1))->>'messages'='0';
 assert (select held and sent_at is null from public.coach_outreach where user_id=a);
 insert into public.flow_proposals(user_id,kind,title,payload,confidence,from_area,from_id,created_at,updated_at)
 values(a,'block','Walk',jsonb_build_object('startsAtMs',ms-60000,'endsAtMs',ms),1,'coach','today:example',ms,ms);
 assert (select status='rejected' from public.flow_proposals where user_id=a);
 -- Simulate a real weekly tick and a late tick. The held key must not replay.
 insert into public.outreach_settings(user_id,timezone,morning_at,evening_at,created_at,updated_at)
 values(a,'America/New_York','08:30','16:00',ms,ms);
 assert public.reach_person(a,ms)='[]'::jsonb;
 assert public.reach_person(a,ms+60000)='[]'::jsonb;
 assert exists(select from public.coach_outreach where user_id=a and kind='evening' and held);
 -- A requested repeat and a new job both return quietly to the inbox.
 insert into public.coach_outreach(user_id,kind,due_at,sent_at,body,state,once_key,created_at,updated_at)
 values(a,'job',ms,ms-3600000,'Again please','snoozed','job:s',ms,ms),
       (a,'job',ms,null,'The letter needs your yes','waiting','job:j',ms,ms);
 assert public.reach_person(a,ms)='[]'::jsonb;
 assert not exists(select from public.coach_outreach where user_id=a and kind='job' and sent_at is not null);
 assert public.reach_person(a,ms+91800000)='[]'::jsonb;
 assert (select count(*)=2 from public.coach_outreach where user_id=a and kind='job' and state='sent' and not held);
 assert public.flow_reach(a,'inbox','{}')->'items' @> '[{"body":"Again please"},{"body":"The letter needs your yes"}]'::jsonb;
 assert public.flow_reach(b,'inbox','{}')->'items'='[]'::jsonb;
 assert public.flow_quiet(a,'quiet_summary',jsonb_build_object('owner',a,'start',ms,'end',ms+1))->'words'
   @> '["Again please","The letter needs your yes"]'::jsonb;
 assert public.flow_quiet(b,'quiet_summary',jsonb_build_object('owner',a,'start',ms,'end',ms+1))->>'error'='forbidden';
 assert public.reach_person(a,ms+91860000)='[]'::jsonb;
 assert not exists(select from public.coach_outreach where user_id=a and kind='job' and sent_at<>ms+91800000);
 -- Tuesday 07:59 in New York. Only the owner with an 08:00 edge still has Monday.
 execute replace(pg_get_functiondef('public.flow_habits(uuid,text,jsonb)'::regprocedure),
    'statement_timestamp()', $clock$timestamptz '2026-03-10 11:59:00+00'$clock$);
 x:='{"browserZone":"America/New_York"}';
 assert public.flow_habits(a,'list',x)->>'day'='2026-03-09';
 assert public.flow_habits(b,'list',x)->>'day'='2026-03-10';
 insert into public.habits(id,user_id,name,cadence,created_at,updated_at) values(gen_random_uuid(),a,'Water','daily',1,1);
 perform public.flow_habits(a,'add',x || jsonb_build_object('id',(select id from public.habits where user_id=a),
   'version',1,'request',gen_random_uuid(),'date','2026-03-09','today',true));
 assert exists(select from public.habit_check_ins where user_id=a and local_date='2026-03-09');
 execute replace(pg_get_functiondef('public.flow_habits(uuid,text,jsonb)'::regprocedure),
    '11:59:00+00','12:00:00+00');
 assert public.flow_habits(a,'list',x)->>'day'='2026-03-10';
 -- Exercise the real slot finder and its pending cards across the work stop.
 execute replace(pg_get_functiondef('public.flow_today(uuid,text,jsonb)'::regprocedure),
    'clock_timestamp()', $clock$timestamptz '2026-03-13 19:28:00+00'$clock$);
 perform public.flow_today(a,'suggest_day','{"date":"2026-03-13","browserZone":"America/New_York"}');
 assert not exists(select from public.flow_proposals where user_id=a and status='pending');
 assert exists(select from public.flow_proposals where user_id=a and from_id='today:2026-03-13' and status='rejected');
end $$;
rollback;
