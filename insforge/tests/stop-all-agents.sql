-- Stop all ends the open work of connected agents, their wake-ups, and the answers of room agents. Reminders stay.
\set ON_ERROR_STOP on
begin;
select set_config('test.a', :'owner_id', true), set_config('test.b', :'other_id', true) \gset
update auth.users set email_verified=true where id in (:'owner_id',:'other_id');
update public.account_gate set approval_status='approved',is_active=true,deleted_at=null,legacy_convex_id=null
  where user_id in (:'owner_id',:'other_id');
create function pg_temp.ok(yes boolean, what text) returns void language plpgsql as $$
begin if yes is not true then raise exception 'stop all, agents: %',what; end if; end $$;
create function pg_temp.link(u uuid, h text) returns uuid language sql as $$
  select (public.agent_link(u,null,'register',jsonb_build_object('program','Codex','digest',h,'rights','[]'::jsonb,
    'expires',clock_timestamp()+interval '1 day'))->>'id')::uuid $$;
create function pg_temp.task(u uuid, link uuid) returns uuid language sql as $$
  select (public.agent_link(u,null,'send',jsonb_build_object('id',link,'words','Count the boats'))->>'job')::uuid $$;
create function pg_temp.agent(h text, op text, job uuid) returns jsonb language sql as $$
  select public.agent_link(null,h,op,jsonb_build_object('job',job,'words','Twelve boats')) $$;
create function pg_temp.room(u uuid) returns uuid language plpgsql as $$
declare r uuid:=(public.room(u,'create','{"title":"Boats"}')#>>'{room,id}')::uuid;
begin
  perform public.room(u,'add_agent',jsonb_build_object('room',r,'handle','coach','display_name','Coach','kind','builtin'));
  return r;
end $$;
create function pg_temp.answering(u uuid, r uuid, turn uuid) returns jsonb language sql as $$
  select public.room(u,'set_status',jsonb_build_object('room',r,'handle','coach','status','working','turn_id',turn)) $$;
create function pg_temp.wake() returns uuid language sql as $$
  select (public.part_ways(null,'claim','{}')->>'job')::uuid $$;
create function pg_temp.kept(u uuid) returns text language sql as $$
  select concat((select jsonb_agg(to_jsonb(m) order by m.id) from public.medtimes m where user_id=u),
    (select jsonb_agg(to_jsonb(p) order by p.id) from public.part_reminders p where user_id=u),
    (select jsonb_agg(to_jsonb(s) order by s::text) from public.repeat_slots s where user_id=u)) $$;
set local role project_admin;

do $$
declare
  a uuid:=current_setting('test.a')::uuid; b uuid:=current_setting('test.b')::uuid;
  mine uuid:=pg_temp.link(a,'stop-mine'); theirs uuid:=pg_temp.link(b,'stop-theirs'); gone uuid:=pg_temp.link(a,'stop-gone');
  fresh uuid; taken uuid; asks uuid; finished uuid; other uuid; old uuid;
  room uuid:=pg_temp.room(a); quiet uuid:=pg_temp.room(a); foreign_room uuid:=pg_temp.room(b);
  turn uuid:=gen_random_uuid(); other_turn uuid:=gen_random_uuid(); kept text; r jsonb;
begin
  perform pg_temp.ok(not has_function_privilege(who,f,'execute'),who||' '||f)
    from unnest(array['anon','authenticated']) who,
      unnest(array['public.flow_jobs(uuid,text,jsonb)','public.jobs_before_stop_agents(uuid,text,jsonb)']) f;
  perform pg_temp.ok(public.flow_jobs(a,'stopAll','{}')='{"stopped":true,"jobs":0}','nothing to stop, nothing named');

  -- A wake-up is due for the first task.
  insert into public.account_preferences(user_id,tier) values(a,50) on conflict(user_id) do update set tier=50;
  insert into public.ai_ways(user_id,company,way,wake,link,sealed,since)
    values(a,'openai','message','webhook',mine,'sealed',now()-interval '1 hour')
    on conflict(user_id) do update set company='openai',way='message',wake='webhook',link=mine,sealed='sealed',since=now()-interval '1 hour';
  fresh:=pg_temp.task(a,mine);
  perform pg_temp.ok(pg_temp.wake()=fresh,'the wake-up was due');
  update public.ai_calls set state='failed',started=clock_timestamp()-interval '10 minutes' where job=fresh;
  taken:=pg_temp.task(a,mine); perform pg_temp.agent('stop-mine','taken',taken);
  asks:=pg_temp.task(a,mine); perform pg_temp.agent('stop-mine','taken',asks); perform pg_temp.agent('stop-mine','asks',asks);
  finished:=pg_temp.task(a,mine); perform pg_temp.agent('stop-mine','taken',finished); perform pg_temp.agent('stop-mine','done',finished);
  -- The inbox above was never asked for, so only Stop all keeps the agent from being woken again.
  old:=pg_temp.task(a,gone); perform public.agent_link(a,null,'stop',jsonb_build_object('id',gone));
  other:=pg_temp.task(b,theirs);
  perform pg_temp.ok((pg_temp.answering(a,room,turn)->>'ok')::boolean and (pg_temp.answering(b,foreign_room,other_turn)->>'ok')::boolean,'two rooms at work');
  -- What a person asked to be reminded of is no job: a medicine time, a reminder, a task that repeats.
  perform pg_temp.ok(public.flow_medtimes(a,'add','{"name":"Example","time":"08:00","zone":"UTC"}')='{}','a medicine time');
  insert into public.part_reminders(user_id,step,due,channel,follow,changed) values(a,'Find the pencil',9,'app','stop',1);
  perform public.flow_repeat(a,'create',jsonb_build_object('id',gen_random_uuid(),'title','Bins','status','todo','series','{"cursor":"2027-01-01"}'::jsonb));
  perform pg_temp.ok(exists(select from public.repeat_slots where user_id=a),'a task that repeats');
  kept:=pg_temp.kept(a);

  r:=public.flow_jobs(a,'stopAll','{}');
  perform pg_temp.ok(r='{"stopped":true,"jobs":0,"connected":3,"rooms":1}','it names what it stopped: '||r::text);
  perform pg_temp.ok(public.agent_link(null,'stop-mine','inbox','{}')->'letters'='[]','the inbox is empty');
  perform pg_temp.ok(pg_temp.agent('stop-mine','taken',fresh)='{"status":409}'
    and pg_temp.agent('stop-mine','done',taken)='{"status":409}','a late step is refused');
  perform pg_temp.ok(public.agent_link(a,null,'reply',jsonb_build_object('id',mine,'job',asks,'words','The big one','question',
    (select id from public.agent_letters where job=asks and kind='asks')))='{"status":409}','the question is over');
  update public.agent_links set polled=null where id=mine;
  perform pg_temp.ok(pg_temp.wake() is null,'nobody is woken for ended work');
  perform pg_temp.ok((select count(*)=1 from public.agent_letters where job=finished and kind='done' and words='Twelve boats'),'a result stays as it is');
  perform pg_temp.ok(not exists(select from public.agent_letters where job=old and kind='done'),'an ended access is left alone');
  perform pg_temp.ok(public.room(a,'heartbeat',jsonb_build_object('room',room,'handle','coach','turn_id',turn))='{"ok":false}','the room agent has to stop');
  perform pg_temp.ok(public.room(a,'post',jsonb_build_object('room',room,'handle','coach','turn_id',turn,'status','idle','sender_kind','agent',
    'sender_handle','coach','body','Late'))->>'error'='stopped','a late answer is not saved');
  perform pg_temp.ok((select count(*)=1 from public.room_messages where room_id=room) and
    not exists(select from public.room_messages where room_id=quiet),'only the room at work says that it was stopped');

  perform pg_temp.ok(pg_temp.kept(a)=kept and (select count(*)=1 from public.medtimes where user_id=a and not paused),
    'medicine times, reminders and repeating tasks stay as they are');

  -- The other person is untouched.
  perform pg_temp.ok(jsonb_array_length(public.agent_link(null,'stop-theirs','inbox','{}')->'letters')=1
    and pg_temp.agent('stop-theirs','taken',other)->>'job'=other::text,'their agent goes on');
  perform pg_temp.ok((public.room(b,'heartbeat',jsonb_build_object('room',foreign_room,'handle','coach','turn_id',other_turn))->>'ok')::boolean,'their room goes on');

  -- Twice is once, the next task works, and an account without access can still stop.
  perform pg_temp.ok(public.flow_jobs(a,'stopAll','{}')='{"stopped":true,"jobs":0}','pressed twice');
  fresh:=pg_temp.task(a,mine);
  perform pg_temp.ok(pg_temp.wake()=fresh and pg_temp.agent('stop-mine','taken',fresh)->>'job'=fresh::text,'a new task starts again');
  perform pg_temp.answering(a,room,gen_random_uuid());
  update public.account_gate set approval_status='pending' where user_id=a;
  perform pg_temp.ok(public.flow_jobs(a,'stopAll','{}')='{"stopped":true,"jobs":0,"connected":1}','without access');
end $$;
rollback;
