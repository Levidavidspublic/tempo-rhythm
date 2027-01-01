\set ON_ERROR_STOP on
-- Progress updates (docs/specs/tempo-wave/wave3.md, updates, U1 to U7), on a real Postgres with a controlled clock.
-- The server calls the function as project_admin and passes the owner it read from the session.
begin;
select set_config('test.a', :'owner_id', true), set_config('test.b', :'other_id', true) \gset
update auth.users set email_verified=true where id in (:'owner_id',:'other_id');
update public.account_gate set approval_status='approved',is_active=true where user_id in (:'owner_id',:'other_id');
set local role project_admin;

create function pg_temp.id(who text) returns uuid language sql as $$ select current_setting('test.' || who)::uuid $$;
create function pg_temp.ok(value boolean, label text) returns void language plpgsql as $$
begin
  if value is not true then raise exception 'FAILED: %', label; end if;
end $$;
create function pg_temp.p(who text, op text, a jsonb default '{}') returns jsonb language sql as $$
  select public.flow_updates(pg_temp.id(who), op, a)
$$;
-- The clock starts at one fixed moment. Minutes are counted from there. Every tick runs twice.
create function pg_temp.at(minute numeric) returns bigint language sql as $$ select (1800000000000 + minute * 60000)::bigint $$;
create function pg_temp.tick(minute numeric) returns integer language plpgsql as $$
declare first jsonb; again jsonb; a jsonb := jsonb_build_object('now', pg_temp.at(minute));
  before text; after text;
begin
  select md5(coalesce(string_agg(x::text, '|' order by x::text), '')) into before from (
    select to_jsonb(j) x from public.harness_runs j union all select to_jsonb(s) from public.harness_steps s
    union all select to_jsonb(r) from public.rooms r union all select to_jsonb(g) from public.room_agents g
    union all select to_jsonb(m) from public.room_messages m union all select to_jsonb(v) from public.room_approvals v
    union all select to_jsonb(c) from public.coach_outreach c union all select to_jsonb(f) from public.flow_proposals f) every;
  first := public.flow_updates('00000000-0000-0000-0000-000000000000', '_tick', a);
  again := public.flow_updates('00000000-0000-0000-0000-000000000000', '_tick', a);
  perform pg_temp.ok((first->>'failed')::int = 0 and (again->>'failed')::int = 0, 'nobody failed: ' || first::text);
  perform pg_temp.ok((again->>'made')::int = 0, 'a second tick at minute ' || minute || ' writes nothing');
  select md5(coalesce(string_agg(x::text, '|' order by x::text), '')) into after from (
    select to_jsonb(j) x from public.harness_runs j union all select to_jsonb(s) from public.harness_steps s
    union all select to_jsonb(r) from public.rooms r union all select to_jsonb(g) from public.room_agents g
    union all select to_jsonb(m) from public.room_messages m union all select to_jsonb(v) from public.room_approvals v
    union all select to_jsonb(c) from public.coach_outreach c union all select to_jsonb(f) from public.flow_proposals f) every;
  -- B4 and B6: no jobs, rooms, proposal or coach row changes, not even one column.
  perform pg_temp.ok(before = after, 'a tick only reads jobs and rooms, and says nothing through the coach');
  return (first->>'made')::int;
end $$;
-- What the newest update of one person says.
create function pg_temp.says(who text) returns text language sql as $$
  select kind || ': ' || body from public.agent_updates where user_id = pg_temp.id(who) order by seq desc limit 1
$$;
create function pg_temp.is(want text, label text) returns void language plpgsql as $$
begin
  if pg_temp.says('a') is distinct from want then
    raise exception 'FAILED: %: % instead of %', label, pg_temp.says('a'), want;
  end if;
end $$;
create function pg_temp.job(who text, goal text, actions text[]) returns uuid language plpgsql as $$
declare
  words constant jsonb := '{"options":"List options and trade-offs","order":"Put the steps in order","actions":"Draft two small actions"}';
  r jsonb;
begin
  r := public.flow_jobs(pg_temp.id(who), 'start', jsonb_build_object('goal', goal, 'plan',
    (select jsonb_agg(jsonb_build_object('action', x, 'text', words->x) order by n) from unnest(actions) with ordinality p(x, n))));
  perform pg_temp.ok(r ? 'run', 'a job is planned: ' || r::text);
  return (r #>> '{run,id}')::uuid;
end $$;
-- A person's own button: approve, stop or resume.
create function pg_temp.tap(who text, job uuid, op text) returns void language plpgsql as $$
declare r jsonb;
begin
  r := public.flow_jobs(pg_temp.id(who), op, jsonb_build_object('id', job, 'version', (select version from public.harness_runs where id = job)));
  perform pg_temp.ok(r ? 'run', op || ': ' || r::text);
end $$;
-- The job's own worker saves a step, pauses or finishes, through the merged jobs code.
create function pg_temp.work(who text, job uuid, op text) returns void language plpgsql as $$
declare r jsonb; key uuid;
begin
  select lease into key from public.harness_runs where id = job;
  if key is null then
    r := public.flow_jobs('00000000-0000-0000-0000-000000000000', '_claim',
      jsonb_build_object('now', (select max(last_tick) + 1 from public.harness_runs)));
    select lease into key from public.harness_runs where id = job;
  end if;
  r := public.flow_jobs(pg_temp.id(who), op, jsonb_build_object('id', job, 'lease', key, 'result', 'An answer',
    'reason', 'Everything is done already.', 'body', 'A draft'));
  perform pg_temp.ok(r ? 'run', op || ': ' || r::text);
end $$;

-- U7 and the owner rules: row security, no direct grants, no browser function.
do $$
declare t text; who text;
begin
  foreach t in array array['agent_updates','update_settings'] loop
    perform pg_temp.ok((select relrowsecurity from pg_class where oid = ('public.' || t)::regclass), 'row security on ' || t);
    foreach who in array array['anon','authenticated'] loop
      perform pg_temp.ok(not has_table_privilege(who, 'public.' || t, 'select,insert,update,delete'), who || ' has no ' || t);
    end loop;
  end loop;
  perform pg_temp.ok(not exists(select from pg_proc where pronamespace = 'public'::regnamespace
    and (proname like 'updates\_%' or proname = 'flow_updates')
    and (has_function_privilege('anon', oid, 'execute') or has_function_privilege('authenticated', oid, 'execute'))), 'server only');
end $$;

-- U1: 15 is the default. Only 15, 30, 60 and 0, with the version that was seen.
do $$
declare bad jsonb; r jsonb;
begin
  r := pg_temp.p('a', 'settings');
  perform pg_temp.ok(r = '{"settings":{"everyMinutes":15,"version":1}}', 'default: ' || r::text);
  for bad in select value from jsonb_array_elements('[{"change":{"everyMinutes":10},"version":1},{"change":{"everyMinutes":"30"},"version":1},
    {"change":{"everyMinutes":null},"version":1},{"change":{"everyMinutes":30.5},"version":1},{"change":{"every":30},"version":1},
    {"change":{},"version":1},{"change":[30],"version":1},{"change":30,"version":1},{"change":{"everyMinutes":30}},
    {"change":{"everyMinutes":30},"version":"1"}]') loop
    perform pg_temp.ok(pg_temp.p('a', 'settings', bad) = '{"error":"validation"}', 'refused: ' || bad::text);
  end loop;
  r := pg_temp.p('a', 'settings', '{"change":{"everyMinutes":30},"version":1}');
  perform pg_temp.ok(r = '{"settings":{"everyMinutes":30,"version":2}}', 'changed: ' || r::text);
  perform pg_temp.ok(pg_temp.p('a', 'settings', '{"change":{"everyMinutes":30},"version":1}') = r, 'a double tap changes nothing');
  perform pg_temp.ok(pg_temp.p('a', 'settings', '{"change":{"everyMinutes":60},"version":1}') = '{"error":"stale"}', 'an old screen is stale');
  perform pg_temp.ok(pg_temp.p('a', 'settings') = r, 'and changed nothing');
  perform pg_temp.ok(pg_temp.p('b', 'settings') #>> '{settings,everyMinutes}' = '15', 'the other person keeps their own');
  -- The owner is the session's. A name in the input is ignored.
  perform pg_temp.p('b', 'settings', jsonb_build_object('change', '{"everyMinutes":60}'::jsonb, 'version', 1, 'u', pg_temp.id('a'), 'userId', pg_temp.id('a')));
  perform pg_temp.ok(pg_temp.p('a', 'settings') = r, 'b cannot change the setting of a');
  perform pg_temp.p('a', 'settings', '{"change":{"everyMinutes":15},"version":2}');
end $$;

-- One job from its plan to its draft.
do $$
declare job uuid; r jsonb; n int;
begin
  perform pg_temp.ok(pg_temp.p('a', 'map') = '{"agents":[]}' and pg_temp.p('a', 'list') = '{"updates":[]}', 'nothing yet');
  -- rooms-once.ts also runs this fixture after another account's agents have answered.
  -- The tick is global. Check their first reports before testing the empty accounts.
  select count(distinct g.id) into n from public.room_agents g
    join public.room_messages m on m.user_id=g.user_id and m.room_id=g.room_id
      and m.sender_kind='agent' and m.sender_handle=g.handle and m.created_at >= g.created_at
      and (g.deleted_at is null or m.created_at <= g.deleted_at)
    where g.user_id not in (pg_temp.id('a'), pg_temp.id('b'));
  if n > 0 then
    perform pg_temp.ok(pg_temp.tick(-11) = n, 'one first report per answering agent');
    perform pg_temp.ok((select count(distinct who_key) from public.agent_updates
      where at=pg_temp.at(-11) and kind='done' and who_kind='room'
        and user_id not in (pg_temp.id('a'), pg_temp.id('b'))) = n, 'reports belong to the other account');
  end if;
  perform pg_temp.ok(pg_temp.tick(-10) = 0, 'nothing to say without a job');
  job := pg_temp.job('a', 'Garden  checklist', array['options','order','actions']);
  perform set_config('test.job', job::text, true);
  perform pg_temp.ok(pg_temp.p('a', 'map') #>> '{agents,0,state}' = 'needs_yes', 'the map does not wait for a tick');
  perform pg_temp.ok(pg_temp.tick(-1) = 1, 'the plan needs a yes');
  perform pg_temp.is('needs_yes: The plan for “Garden checklist” is ready. I need your yes before I start.', 'plan');
  perform pg_temp.ok(pg_temp.tick(-0.5) = 0, 'it asks once');

  perform pg_temp.tap('a', job, 'approve');
  perform pg_temp.ok(pg_temp.tick(0) = 1, 'start');
  perform pg_temp.is('start: I started “Garden checklist”. Step 1 of 3 is “List options and trade-offs”.', 'start');
  perform pg_temp.ok(pg_temp.tick(14.9) = 0, 'not before 15 minutes');
  perform pg_temp.ok(pg_temp.tick(15) = 1, 'at 15 minutes');
  -- U4: nothing is finished, and it says so.
  perform pg_temp.is('working: I am on step 1 of 3 of “Garden checklist”: “List options and trade-offs”. No step is finished yet and 3 are left.', '15');
  perform pg_temp.work('a', job, '_save');
  -- U2: from the start, not from the last update. A late tick keeps the next moment where it was.
  perform pg_temp.ok(pg_temp.tick(37) = 1, 'a late tick');
  perform pg_temp.is('working: I am on step 2 of 3 of “Garden checklist”: “Put the steps in order”. So far 1 step is finished and 2 are left.', '37');
  perform pg_temp.ok(pg_temp.tick(44) = 0, 'not 7 minutes later');
  perform pg_temp.ok(pg_temp.tick(45) = 1, 'counted from the start');
  -- A tick that arrives with an older moment has nothing new to say.
  perform pg_temp.ok(pg_temp.tick(31) = 0 and pg_temp.tick(-5) = 0, 'an older moment');
  -- Three hours off give one update, not twelve.
  perform pg_temp.ok(pg_temp.tick(230) = 1 and pg_temp.tick(231) = 0, 'missed moments give one');

  -- The map while it works.
  r := pg_temp.p('a', 'map') #> '{agents,0}';
  perform pg_temp.ok(r->'who' = jsonb_build_object('kind','job','id',job,'handle',null,'name','Tempo'), 'who: ' || r::text);
  perform pg_temp.ok(r->>'state' = 'working' and r->>'doing' = 'Garden  checklist' and (r->>'startedAt')::bigint = pg_temp.at(0)
    and (r #>> '{last,at}')::bigint = pg_temp.at(230), 'map row: ' || r::text);
  perform pg_temp.ok((select array_agg(k order by k) from jsonb_object_keys(r) k) = array['doing','last','since','startedAt','state','who'], 'map shape');

  -- 30 and 60 minutes, still from the start: 240 is a moment of both, 255 is not.
  perform pg_temp.p('a', 'settings', '{"change":{"everyMinutes":30},"version":3}');
  perform pg_temp.ok(pg_temp.tick(232) = 0 and pg_temp.tick(239) = 0, 'a longer wait says nothing early');
  perform pg_temp.ok(pg_temp.tick(240) = 1 and pg_temp.tick(255) = 0 and pg_temp.tick(270) = 1, 'every 30 minutes');
  perform pg_temp.p('a', 'settings', '{"change":{"everyMinutes":60},"version":4}');
  perform pg_temp.ok(pg_temp.tick(299) = 0 and pg_temp.tick(300) = 1 and pg_temp.tick(330) = 0, 'every hour');
  -- 0: nothing in between.
  perform pg_temp.p('a', 'settings', '{"change":{"everyMinutes":0},"version":5}');
  perform pg_temp.ok(pg_temp.tick(360) = 0 and pg_temp.tick(900) = 0, 'no updates in between');

  -- With 0, "needs a yes", "start" and "done" still come (U1, U5).
  perform pg_temp.work('a', job, '_pause');
  perform pg_temp.ok(pg_temp.tick(901) = 1, 'needs a yes');
  perform pg_temp.is('needs_yes: I paused “Garden checklist” with 1 of 3 steps finished. The job says why, and I need your yes to go on.', 'pause');
  -- The reason came from a model. It says that everything is done. The update does not repeat it.
  perform pg_temp.ok(not exists(select from public.agent_updates where body like '%done already%'), 'no words of a model');
  perform pg_temp.ok(pg_temp.p('a', 'map') #>> '{agents,0,state}' = 'needs_yes' and pg_temp.p('a', 'map') #> '{agents,0,startedAt}' = 'null', 'paused');
  perform pg_temp.tap('a', job, 'resume');
  perform pg_temp.ok(pg_temp.tick(910) = 1, 'it goes on');
  perform pg_temp.is('start: I picked up “Garden checklist” again at step 2 of 3, “Put the steps in order”. So far 1 step is finished and 2 are left.', 'resume');
  perform pg_temp.work('a', job, '_save');
  perform pg_temp.work('a', job, '_save');
  perform pg_temp.p('a', 'settings', '{"change":{"everyMinutes":15},"version":6}');
  perform pg_temp.ok(pg_temp.tick(925) = 1, 'counted from the new start');
  -- Every step is finished and the job is not. It does not say "done".
  perform pg_temp.is('working: All 3 steps of “Garden checklist” are finished. I am checking the draft now.', 'checking');
  perform pg_temp.work('a', job, '_finish');
  perform pg_temp.ok(pg_temp.tick(926) = 1, 'done');
  perform pg_temp.is('done: I finished “Garden checklist”, all 3 steps. There is a draft for you to check.', 'done');
  perform pg_temp.ok(pg_temp.p('a', 'map') #>> '{agents,0,state}' = 'needs_yes', 'the draft waits for a yes');
  perform pg_temp.ok(pg_temp.tick(2000) = 0, 'done ends the updates');

  -- Undone: the person takes the draft back.
  r := public.flow_proposal(pg_temp.id('a'), 'accept', jsonb_build_object('id', (select id from public.flow_proposals where from_id = job::text)));
  perform pg_temp.ok(r ? 'savedId' and pg_temp.tick(2001) = 0, 'a yes to the draft is no news: ' || r::text);
  perform pg_temp.ok(pg_temp.p('a', 'map') #>> '{agents,0,state}' = 'resting', 'resting');
  r := public.flow_proposal(pg_temp.id('a'), 'undo', jsonb_build_object('id', (select id from public.flow_proposals where from_id = job::text)));
  perform pg_temp.ok(pg_temp.tick(2002) = 1 and pg_temp.tick(2100) = 0, 'undone once: ' || r::text);
  perform pg_temp.is('done: You took back the draft from “Garden checklist”. The job is over.', 'undone');
end $$;

-- U5: stopped, not now, and moments that nobody saw.
do $$
declare job uuid;
begin
  job := pg_temp.job('a', 'Stop me', array['options','actions']);
  perform pg_temp.tap('a', job, 'approve');
  perform pg_temp.ok(pg_temp.tick(3000) = 1, 'started');
  perform pg_temp.tap('a', job, 'stop');
  perform pg_temp.ok(pg_temp.tick(3015) = 1 and pg_temp.tick(3030) = 0, 'stopped ends the updates');
  perform pg_temp.is('done: “Stop me” is stopped. No step was finished.', 'stopped');
  -- Stopped and on again between two ticks: one update, for what is true now.
  perform pg_temp.tap('a', job, 'resume');
  perform pg_temp.work('a', job, '_save');
  perform pg_temp.tap('a', job, 'stop');
  perform pg_temp.tap('a', job, 'resume');
  perform pg_temp.ok(pg_temp.tick(3040) = 1, 'one for all of that');
  perform pg_temp.is('start: I picked up “Stop me” again at step 2 of 2, “Draft two small actions”. So far 1 step is finished and 1 is left.', 'again');
  perform pg_temp.tap('a', job, 'stop');
  perform pg_temp.ok(pg_temp.tick(3041) = 1, 'stopped again');
  perform pg_temp.is('done: “Stop me” is stopped with 1 of 2 steps finished. What I finished is saved.', 'stopped with a step');
  perform pg_temp.ok(pg_temp.p('a', 'map') #>> '{agents,0,state}' = 'resting', 'stopped rests');

  job := pg_temp.job('a', 'Later', array['actions']);
  perform pg_temp.tap('a', job, 'stop');
  perform pg_temp.ok(pg_temp.tick(3050) = 1, 'not now');
  perform pg_temp.is('done: You said not now to “Later”. I have not started it.', 'not now');

  -- Not now, then yes after all: that is a first start, and it says so.
  perform pg_temp.tap('a', job, 'resume');
  perform pg_temp.tap('a', job, 'approve');
  perform pg_temp.ok(pg_temp.tick(3055) = 1, 'yes after all');
  perform pg_temp.is('start: I started “Later”. Step 1 of 1 is “Draft two small actions”.', 'a first start');
  perform pg_temp.tap('a', job, 'stop');
  perform pg_temp.tick(3056);

  -- Planned, approved, worked and finished while no tick came: one update, and no start in the past.
  job := pg_temp.job('a', 'Quick one', array['actions']);
  perform pg_temp.tap('a', job, 'approve');
  perform pg_temp.work('a', job, '_save');
  perform pg_temp.work('a', job, '_finish');
  perform pg_temp.ok(pg_temp.tick(3060) = 1, 'one update');
  perform pg_temp.is('done: I finished “Quick one”. There is a draft for you to check.', 'quick');
end $$;

-- The longest saved words still fit, on one line.
do $$
declare job uuid;
begin
  job := pg_temp.job('a', rpad(E'Long\ngoal ', 500, 'x'), array['options','options','options','options','options']);
  perform pg_temp.tick(3100);
  perform pg_temp.tap('a', job, 'approve');
  perform pg_temp.tick(3101);
  perform pg_temp.work('a', job, '_save');
  perform pg_temp.tick(3116);
  perform pg_temp.work('a', job, '_pause');
  perform pg_temp.tick(3117);
  perform pg_temp.tap('a', job, 'resume');
  perform pg_temp.tick(3118);
  perform pg_temp.tap('a', job, 'stop');
  perform pg_temp.tick(3119);
  perform pg_temp.ok((select count(*) from public.agent_updates where who_id = job) = 6, 'six updates');
  perform pg_temp.ok(not exists(select from public.agent_updates where length(body) > 280 or body ~ E'[\n\r]'), 'short, on one line');
end $$;

-- Rooms: only what the saved rows say.
create function pg_temp.room(op text, a jsonb) returns jsonb language sql as $$ select public.room(pg_temp.id('a'), op, a) $$;
create function pg_temp.set(status text) returns void language sql as $$
  select pg_temp.room('set_status', jsonb_build_object('room', current_setting('test.room'), 'handle', 'scout', 'status', status))
$$;
create function pg_temp.answers() returns void language sql as $$
  select pg_temp.room('post', jsonb_build_object('room', current_setting('test.room'), 'sender_kind', 'agent',
    'sender_handle', 'scout', 'verb', 'report', 'body', 'Here it is'))
$$;
do $$
declare r jsonb; card uuid; n int;
begin
  r := pg_temp.room('create', '{"title":"Trip"}');
  perform set_config('test.room', r #>> '{room,id}', true);
  perform pg_temp.room('add_agent', jsonb_build_object('room', current_setting('test.room'), 'handle', 'scout', 'display_name', 'Scout', 'kind', 'webhook'));
  perform pg_temp.ok(pg_temp.tick(4000) = 0, 'an agent that did nothing has nothing to say');
  select value into r from jsonb_array_elements(pg_temp.p('a', 'map')->'agents') where value #>> '{who,kind}' = 'room';
  perform pg_temp.ok(r->'who' = jsonb_build_object('kind','room','id',current_setting('test.room'),'handle','scout','name','Scout')
    and r->>'state' = 'resting' and r->>'doing' = 'Trip' and r->'last' = 'null', 'resting: ' || r::text);

  perform pg_temp.set('working');
  perform pg_temp.ok(pg_temp.tick(4001) = 1, 'start');
  perform pg_temp.is('start: Scout started in “Trip”. There is no answer yet.', 'room start');
  perform pg_temp.ok(pg_temp.tick(4015) = 0 and pg_temp.tick(4016) = 1, 'after 15 minutes');
  perform pg_temp.is('working: Scout is still working in “Trip”. It started 15 minutes ago and has not answered yet.', 'room working');
  perform pg_temp.answers();
  perform pg_temp.set('idle');
  perform pg_temp.ok(pg_temp.tick(4017) = 1 and pg_temp.tick(4040) = 0, 'done');
  perform pg_temp.is('done: Scout answered in “Trip”. It is resting now.', 'room done');

  -- Stopped without an answer: it does not say that it answered.
  perform pg_temp.set('working');
  perform pg_temp.tick(4050);
  perform pg_temp.set('idle');
  perform pg_temp.ok(pg_temp.tick(4051) = 1, 'stopped');
  perform pg_temp.is('done: Scout stopped in “Trip” without a new answer. It is resting now.', 'room stopped');

  -- One answer given and at work on the next one, between two ticks: a new start, not the old one going on.
  perform pg_temp.set('working');
  perform pg_temp.tick(4060);
  perform pg_temp.answers();
  perform pg_temp.set('working');
  perform pg_temp.ok(pg_temp.tick(4080) = 2, 'the answer, and the next turn');
  perform pg_temp.ok((select kind || ': ' || body from public.agent_updates where user_id = pg_temp.id('a') order by seq desc offset 1 limit 1)
    = 'done: Scout answered in “Trip”. It is working again.', 'the answer is told once');
  perform pg_temp.is('start: Scout started in “Trip”. There is no answer yet.', 'next turn');

  -- It needs a yes, by its own question or by a rule, once for each card.
  perform pg_temp.set('waiting');
  r := pg_temp.room('approval_add', jsonb_build_object('room', current_setting('test.room'), 'reason', 'send', 'payload', '{"from":"scout","message":"I already sent it"}'::jsonb));
  card := (r #>> '{approval,id}')::uuid;
  perform pg_temp.ok(pg_temp.tick(4081) = 1 and pg_temp.tick(4100) = 0, 'needs a yes once');
  perform pg_temp.is('needs_yes: Scout needs your yes in “Trip”. Until then it waits.', 'room yes');
  perform pg_temp.ok((select value->>'state' from jsonb_array_elements(pg_temp.p('a', 'map')->'agents') where value #>> '{who,kind}' = 'room') = 'needs_yes', 'map yes');
  perform pg_temp.room('decide', jsonb_build_object('id', card, 'decision', 'declined'));
  perform pg_temp.set('idle');
  perform pg_temp.ok(pg_temp.tick(4101) = 1, 'after a no');
  perform pg_temp.is('done: Scout stopped in “Trip” without a new answer. It is resting now.', 'declined');
  perform pg_temp.room('approval_add', jsonb_build_object('room', current_setting('test.room'), 'reason', 'instruct', 'payload', '{"from":"you","to":"scout"}'::jsonb));
  perform pg_temp.room('approval_add', jsonb_build_object('room', current_setting('test.room'), 'reason', 'instruct', 'payload', '{"from":"scout","to":"helper"}'::jsonb));
  perform pg_temp.ok(pg_temp.tick(4102) = 1, 'a card made by a rule');
  perform pg_temp.is('needs_yes: Scout needs your yes in “Trip”. Until then it waits.', 'rule card');
  update public.room_approvals set status='declined' where user_id=pg_temp.id('a');
  perform pg_temp.tick(4103);

  -- Failed and no answer in time.
  perform pg_temp.set('working');
  perform pg_temp.tick(4110);
  perform pg_temp.set('failed');
  perform pg_temp.ok(pg_temp.tick(4111) = 1 and pg_temp.tick(4200) = 0, 'failed ends it');
  perform pg_temp.is('done: Scout ran into a problem in “Trip”. It is not working now.', 'failed');
  perform pg_temp.set('working');
  perform pg_temp.tick(4210);
  perform pg_temp.set('offline');
  perform pg_temp.ok(pg_temp.tick(4211) = 1 and pg_temp.tick(4300) = 0, 'offline ends it');
  perform pg_temp.is('done: Scout did not answer in time in “Trip”. It is not working now.', 'offline');

  -- A server that went down in the middle leaves "working" behind. That is not work.
  perform pg_temp.set('working');
  perform pg_temp.tick(4310);
  update public.room_agents set kind='builtin', updated_at=clock_timestamp()-interval '1 day' where user_id=pg_temp.id('a');
  perform pg_temp.ok(pg_temp.tick(4325) = 1 and pg_temp.tick(4400) = 0, 'a lost call');
  perform pg_temp.is('done: Scout did not answer in time in “Trip”. It is not working now.', 'lost');
  perform pg_temp.ok((select value->>'state' from jsonb_array_elements(pg_temp.p('a', 'map')->'agents') where value #>> '{who,kind}' = 'room') = 'resting', 'lost rests');

  -- Taken out of the room while it works.
  perform pg_temp.set('working');
  perform pg_temp.tick(4410);
  perform pg_temp.room('remove_agent', jsonb_build_object('room', current_setting('test.room'), 'handle', 'scout'));
  perform pg_temp.ok(pg_temp.tick(4411) = 1 and pg_temp.tick(4500) = 0, 'removed');
  perform pg_temp.is('done: Scout is no longer in “Trip”. Its updates end here.', 'removed');
  perform pg_temp.ok(not exists(select from jsonb_array_elements(pg_temp.p('a', 'map')->'agents') where value #>> '{who,kind}' = 'room'), 'not on the map');
end $$;

-- Fix round 1, M1: an answer between two ticks is told, once, also without updates in between.
create function pg_temp.said(who uuid) returns text[] language sql as $$
  select coalesce(array_agg(kind || ': ' || body order by seq), '{}') from public.agent_updates where who_id = who
$$;
do $$
declare home uuid; every jsonb; m int := 4600;
begin
  foreach every in array array['{"everyMinutes":15}','{"everyMinutes":0}']::jsonb[] loop
    perform pg_temp.p('a', 'settings', jsonb_build_object('change', every, 'version', pg_temp.p('a', 'settings') #> '{settings,version}'));
    home := (pg_temp.room('create', '{"title":"Brief"}') #>> '{room,id}')::uuid;
    perform set_config('test.room', home::text, true);
    perform pg_temp.room('add_agent', jsonb_build_object('room', home, 'handle', 'scout', 'display_name', 'Scout', 'kind', 'webhook'));
    -- The first tick sees only answers since this agent joined, even for a reused handle.
    insert into public.room_messages(user_id, room_id, sender_kind, sender_handle, body, created_at)
      select user_id, room_id, 'agent', handle, 'Earlier reply', created_at - interval '1 microsecond'
      from public.room_agents where room_id=home and handle='scout';
    perform pg_temp.answers();
    perform pg_temp.ok(pg_temp.tick(m) = 1 and pg_temp.tick(m+1) = 0, 'first answer before first tick, once');
    perform pg_temp.ok(pg_temp.said(home) = array['done: Scout answered in “Brief”. It is resting now.'], 'only the new answer');
    -- The reviewer's steps: working, one answer, resting, all between two ticks.
    perform pg_temp.set('working'); perform pg_temp.answers(); perform pg_temp.set('idle');
    perform pg_temp.ok(pg_temp.tick(m+2) = 1 and pg_temp.tick(m+3) = 0 and pg_temp.tick(m+60) = 0, 'one answer, one update');
    perform pg_temp.ok(pg_temp.said(home) = array_fill('done: Scout answered in “Brief”. It is resting now.'::text, array[2]), 'short turn: ' || pg_temp.said(home)::text);
    -- Three turns between two ticks: one update that says how many.
    for i in 1..3 loop perform pg_temp.set('working'); perform pg_temp.answers(); perform pg_temp.set('idle'); end loop;
    perform pg_temp.ok(pg_temp.tick(m+61) = 1 and pg_temp.tick(m+62) = 0, 'three answers, one update');
    perform pg_temp.is('done: Scout answered 3 times in “Brief”. It is resting now.', 'three answers');
    -- The answer is saved and the status not yet: no new start, and no "without a new answer" afterwards.
    perform pg_temp.set('working');
    perform pg_temp.tick(m+63);
    perform pg_temp.answers();
    perform pg_temp.ok(pg_temp.tick(m+64) = 1, 'saved, not resting yet');
    perform pg_temp.is('done: Scout answered in “Brief”.', 'saved, not resting yet');
    perform pg_temp.set('idle');
    perform pg_temp.ok(pg_temp.tick(m+65) = 0, 'and nothing after it');
    -- Answered, and then something else happened before the tick.
    perform pg_temp.set('working'); perform pg_temp.answers(); perform pg_temp.set('failed');
    perform pg_temp.ok(pg_temp.tick(m+66) = 1 and pg_temp.tick(m+67) = 0, 'answered, then failed');
    perform pg_temp.is('done: Scout answered in “Brief”. After that it ran into a problem, and it is not working now.', 'answered, then failed');
    perform pg_temp.set('working'); perform pg_temp.answers(); perform pg_temp.set('offline');
    perform pg_temp.ok(pg_temp.tick(m+68) = 1 and pg_temp.tick(m+69) = 0, 'answered, then offline');
    perform pg_temp.is('done: Scout answered in “Brief”. After that it did not answer in time, and it is not working now.', 'answered, then offline');
    perform pg_temp.answers(); perform pg_temp.set('waiting');
    perform pg_temp.ok(pg_temp.tick(m+70) = 2 and pg_temp.tick(m+71) = 0, 'answered, and needs a yes');
    perform pg_temp.is('needs_yes: Scout needs your yes in “Brief”. Until then it waits.', 'answered, and needs a yes');
    perform pg_temp.answers(); perform pg_temp.set('idle');
    perform pg_temp.ok(pg_temp.tick(m+72) = 1, 'answered after the yes');
    perform pg_temp.is('done: Scout answered in “Brief”. It is resting now.', 'answered after the yes');
    perform pg_temp.answers();
    perform pg_temp.room('remove_agent', jsonb_build_object('room', home, 'handle', 'scout'));
    -- Another agent with the same handle. Its answers are not those of the first one.
    perform pg_temp.room('add_agent', jsonb_build_object('room', home, 'handle', 'scout', 'display_name', 'Scout two', 'kind', 'webhook'));
    perform pg_temp.answers();
    perform pg_temp.ok(pg_temp.tick(m+73) = 2 and pg_temp.tick(m+74) = 0, 'one answer each, even with the same handle');
    perform pg_temp.ok((select array_agg(body order by name) from public.agent_updates
      where who_id=home and at=pg_temp.at(m+73) and kind='done') = array[
      'Scout answered in “Brief”. It is no longer there.', 'Scout two answered in “Brief”. It is resting now.'], 'both answers');
    perform pg_temp.answers();
    perform pg_temp.ok(pg_temp.tick(m+75) = 1 and pg_temp.tick(m+76) = 0, 'only the new one answered');
    perform pg_temp.is('done: Scout two answered in “Brief”. It is resting now.', 'the new one');
    perform pg_temp.room('remove_agent', jsonb_build_object('room', home, 'handle', 'scout'));
    perform pg_temp.tick(m+77);
    m := m + 100;
  end loop;
end $$;

-- Fix round 1, M2: a draft is offered only while it waits. S2: since when, from the moment the state changed.
create function pg_temp.row(what uuid) returns jsonb language sql as $$
  select value from jsonb_array_elements(pg_temp.p('a', 'map')->'agents') where value #>> '{who,id}' = what::text
$$;
do $$
declare job uuid; draft uuid; op text; r jsonb; m int := 4850; card uuid; home uuid := current_setting('test.room')::uuid;
begin
  foreach op in array array['pending','accept','reject','undo','gone'] loop
    job := pg_temp.job('a', 'Draft ' || op, array['options']);
    update public.harness_runs set updated_at = 1000 where id = job;
    perform pg_temp.ok(pg_temp.row(job)->>'state' = 'needs_yes' and pg_temp.row(job)->'since' = '1000', 'waits since the plan was made');
    perform pg_temp.tap('a', job, 'approve');
    perform pg_temp.tick(m);
    perform pg_temp.ok(pg_temp.row(job)->>'state' = 'working' and pg_temp.row(job)->'since' = 'null', 'working has its own start');
    perform pg_temp.work('a', job, '_save');
    perform pg_temp.work('a', job, '_finish');
    update public.harness_runs set updated_at = 2000 where id = job;
    select id into draft from public.flow_proposals where from_id = job::text;
    if op in ('accept','undo') then perform public.flow_proposal(pg_temp.id('a'), 'accept', jsonb_build_object('id', draft)); end if;
    if op in ('reject','undo') then perform public.flow_proposal(pg_temp.id('a'), op, jsonb_build_object('id', draft)); end if;
    if op = 'gone' then delete from public.flow_proposals where id = draft; end if;
    perform pg_temp.ok(pg_temp.tick(m+1) = 1 and pg_temp.tick(m+2) = 0, op || ' before the tick: one update');
    perform pg_temp.is('done: ' || case op when 'pending' then 'I finished “Draft pending”. There is a draft for you to check.'
      when 'accept' then 'I finished “Draft accept”. You saved it.' when 'reject' then 'I finished “Draft reject”. You said not now.'
      when 'undo' then 'You took back the draft from “Draft undo”. The job is over.' else 'I finished “Draft gone”.' end, op);
    r := pg_temp.row(job);
    perform pg_temp.ok(r->>'state' = case op when 'pending' then 'needs_yes' else 'resting' end, op || ' state');
    perform pg_temp.ok(r->'since' = case when op = 'pending' then '2000' when op in ('undo','gone') then 'null'
      else (select to_jsonb(updated_at) from public.flow_proposals where id = draft) end, op || ' since: ' || r::text);
    if op = 'pending' then
      -- Saved after the update. The screen stops offering the draft, and no second update comes.
      perform public.flow_proposal(pg_temp.id('a'), 'accept', jsonb_build_object('id', draft));
      perform pg_temp.ok(pg_temp.row(job) #>> '{last,body}' = 'I finished “Draft pending”. You saved it.', 'the map says what is true now');
      perform pg_temp.ok(pg_temp.row(job)->'since' = (select to_jsonb(updated_at) from public.flow_proposals where id = draft), 'rests since the yes');
      perform pg_temp.ok(pg_temp.tick(m+3) = 0, 'and no second update');
    end if;
    m := m + 10;
  end loop;

  job := pg_temp.job('a', 'Since', array['options']);
  perform pg_temp.tap('a', job, 'approve');
  perform pg_temp.work('a', job, '_pause');
  update public.harness_runs set updated_at = 3000 where id = job;
  perform pg_temp.ok(pg_temp.row(job)->'since' = '3000', 'paused since');
  perform pg_temp.tap('a', job, 'resume');
  perform pg_temp.tap('a', job, 'stop');
  update public.harness_runs set updated_at = 4000 where id = job;
  perform pg_temp.ok(pg_temp.row(job)->'since' = '4000', 'stopped since');
  perform pg_temp.tick(m);

  -- A room agent: its own status, or the card that waits or was answered.
  perform pg_temp.room('add_agent', jsonb_build_object('room', home, 'handle', 'scout', 'display_name', 'Scout', 'kind', 'webhook'));
  perform pg_temp.ok(pg_temp.tick(m+0.5) = 0, 'answers before this agent joined say nothing');
  update public.room_agents set updated_at = to_timestamp(5) where room_id = home and deleted_at is null;
  perform pg_temp.ok(pg_temp.row(home)->'since' = '5000', 'rests since');
  perform pg_temp.set('idle');
  perform pg_temp.ok(pg_temp.row(home)->'since' = '5000', 'another idle status does not restart rest');
  card := (pg_temp.room('approval_add', jsonb_build_object('room', home, 'reason', 'instruct', 'payload', '{"from":"you","to":"scout"}'::jsonb)) #>> '{approval,id}')::uuid;
  update public.room_approvals set created_at = to_timestamp(6) where id = card;
  perform pg_temp.ok(pg_temp.row(home)->>'state' = 'needs_yes' and pg_temp.row(home)->'since' = '6000', 'waits since the card');
  perform pg_temp.room('decide', jsonb_build_object('id', card, 'decision', 'declined'));
  update public.room_approvals set decided_at = to_timestamp(7) where id = card;
  perform pg_temp.ok(pg_temp.row(home)->>'state' = 'resting' and pg_temp.row(home)->'since' = '7000', 'rests since the answer to the card');
  perform pg_temp.set('idle');
  perform pg_temp.ok(pg_temp.row(home)->'since' = '7000', 'the decision still marks the start of rest');
  perform pg_temp.set('waiting');
  update public.room_agents set updated_at = to_timestamp(8) where room_id = home and deleted_at is null;
  perform pg_temp.ok(pg_temp.row(home)->'since' = '8000', 'waits since its question');
  -- Left behind by a server that went down: nobody saved when.
  perform pg_temp.set('working');
  update public.room_agents set updated_at = to_timestamp(9), kind = 'builtin' where room_id = home and deleted_at is null;
  perform pg_temp.ok(pg_temp.row(home)->>'state' = 'resting' and pg_temp.row(home)->'since' = 'null', 'no moment is saved');
  perform pg_temp.room('remove_agent', jsonb_build_object('room', home, 'handle', 'scout'));
  perform pg_temp.tick(m+1);
end $$;

-- Fix round 1, M4: the map leaves no job out, and the resting ones come newest first.
do $$
declare job uuid; agents jsonb; rest uuid[];
begin
  for i in 1..23 loop
    job := pg_temp.job('a', 'Rest ' || i, array['options']);
    perform pg_temp.tap('a', job, 'stop');
    update public.harness_runs set updated_at = 10000 + i where id = job;
    rest := job || rest;
  end loop;
  perform pg_temp.tick(4950);
  agents := pg_temp.p('a', 'map')->'agents';
  perform pg_temp.ok((select count(*) from jsonb_array_elements(agents) where value #>> '{who,kind}' = 'job')
    = (select count(*) from public.harness_runs where user_id = pg_temp.id('a')), 'every job is on the map');
  perform pg_temp.ok((select array_agg((value #>> '{who,id}')::uuid order by n) from jsonb_array_elements(agents) with ordinality x(value,n)
    where value->>'doing' like 'Rest %') = rest, 'newest first');
end $$;

-- Fix round 1, S1: the clock goes back. The list and the map agree on what was said last.
do $$
declare job uuid;
begin
  job := pg_temp.job('a', 'Clock', array['options']);
  perform pg_temp.tap('a', job, 'approve');
  perform pg_temp.ok(pg_temp.tick(4980) = 1, 'started late');
  perform pg_temp.tap('a', job, 'stop');
  perform pg_temp.ok(pg_temp.tick(4975) = 1, 'stopped earlier, by the clock');
  perform pg_temp.is('done: “Clock” is stopped. No step was finished.', 'clock back');
  perform pg_temp.ok(pg_temp.p('a', 'list') #> '{updates,0}' = pg_temp.row(job)->'last', 'one order');
  perform pg_temp.ok(pg_temp.p('a', 'list', '{"limit":1}') #> '{updates,0}' = pg_temp.row(job)->'last', 'one order on a short page');
end $$;

-- U3: one key per moment and person, whatever writes it.
do $$
begin
  insert into public.agent_updates(user_id,who_kind,who_id,who_key,name,kind,run,moment,body,at,once_key,created_at,updated_at)
    select user_id,who_kind,who_id,who_key,name,kind,run,moment,body,at,once_key,1,1 from public.agent_updates limit 1;
  raise exception 'FAILED: the same moment twice';
exception when unique_violation then null;
end $$;

-- list: newest first, 50 at most, page by page with nothing twice and nothing lost.
do $$
declare r jsonb; page jsonb; seen text[] := '{}'; want text[]; next jsonb := '{"limit":7}'; bad jsonb;
begin
  select array_agg(id::text order by seq desc) into want from public.agent_updates where user_id=pg_temp.id('a');
  loop
    page := pg_temp.p('a', 'list', next)->'updates';
    exit when jsonb_array_length(page) = 0;
    seen := seen || (select array_agg(value->>'id' order by n) from jsonb_array_elements(page) with ordinality x(value,n));
    next := jsonb_build_object('limit', 7, 'before', page->-1->>'id');
  end loop;
  perform pg_temp.ok(cardinality(want) > 30 and seen = want, 'pages: ' || cardinality(seen) || ' of ' || cardinality(want));
  r := pg_temp.p('a', 'list', '{"limit":1}') #> '{updates,0}';
  perform pg_temp.ok((select array_agg(k order by k) from jsonb_object_keys(r) k) = array['at','body','id','kind','who'], 'list shape');
  r := pg_temp.p('a', 'list', jsonb_build_object('before', pg_temp.at(15)));
  want := array(select id::text from public.agent_updates where user_id=pg_temp.id('a')
    and deleted_at is null and at < pg_temp.at(15) order by seq desc limit 50);
  perform pg_temp.ok((not (r ? 'error') and cardinality(want)>0 and
    array(select value->>'id' from jsonb_array_elements(r->'updates'))=want) is true, 'older updates in order');
  perform pg_temp.ok(not exists(select from jsonb_array_elements(r->'updates')
    where (value->>'at')::bigint >= pg_temp.at(15)), 'before a time');
  for bad in select value from jsonb_array_elements('[{"limit":0},{"limit":51},{"limit":"7"},{"before":"soon"},{"before":true},{"before":-1}]') loop
    perform pg_temp.ok(pg_temp.p('a', 'list', bad) = '{"error":"validation"}', 'refused: ' || bad::text);
  end loop;
end $$;

-- Account b reads and changes nothing of a.
do $$
declare spoof jsonb := jsonb_build_object('u', pg_temp.id('a'), 'userId', pg_temp.id('a'), 'before', null);
  theirs jsonb;
begin
  perform pg_temp.ok(pg_temp.p('b', 'list', spoof) = '{"updates":[]}' and pg_temp.p('b', 'map', spoof) = '{"agents":[]}', 'b sees none of it');
  theirs := jsonb_build_object('before', (select id from public.agent_updates where user_id=pg_temp.id('a') limit 1));
  perform pg_temp.ok(pg_temp.p('b', 'list', theirs) = '{"error":"missing"}', 'not even that an update of a exists');
  -- And the tick writes to the owner of the job only.
  perform pg_temp.job('b', 'Private', array['actions']);
  perform pg_temp.ok(pg_temp.tick(5000) = 1 and pg_temp.says('b') like '%“Private”%', 'b has their own');
  perform pg_temp.ok(not exists(select from public.agent_updates where user_id=pg_temp.id('a') and body like '%Private%'), 'a sees none of b');
end $$;

-- A person without access: nothing answers, and the tick leaves them alone.
do $$
declare state text; job uuid;
begin
  perform pg_temp.job('b', 'Waiting', array['actions']);
  foreach state in array array['pending','revoked'] loop
    update public.account_gate set approval_status=state where user_id=pg_temp.id('b');
    perform pg_temp.ok(pg_temp.tick(5001) = 0, state || ' gets no updates');
    perform pg_temp.ok(pg_temp.p('b', 'list') = '{"error":"approval"}' and pg_temp.p('b', 'map') = '{"error":"approval"}'
      and pg_temp.p('b', 'settings') = '{"error":"approval"}', state || ' gets no answer');
  end loop;
  update public.account_gate set approval_status='approved' where user_id=pg_temp.id('b');
  perform pg_temp.ok(pg_temp.tick(5002) = 1, 'back again');
end $$;

-- What was over before updates existed stays quiet. What still needs a yes does not.
do $$
declare job uuid;
begin
  job := pg_temp.job('b', 'Old news', array['actions']);
  perform pg_temp.tap('b', job, 'stop');
  update public.update_settings set since=9000000000000 where user_id=pg_temp.id('b');
  perform pg_temp.ok(pg_temp.tick(5010) = 0, 'old news is no news');
  update public.update_settings set since=0 where user_id=pg_temp.id('b');
end $$;

-- The agent test account's reset takes its updates along, and the next tick does not bring them back.
do $$
declare home jsonb;
begin
  home := public.room(pg_temp.id('b'), 'create', '{"title":"Test room"}');
  home := jsonb_build_object('room', home #> '{room,id}', 'handle', 'scout', 'sender_handle', 'scout', 'sender_kind', 'agent',
    'display_name', 'Scout', 'kind', 'webhook', 'body', 'Not told yet');
  perform public.room(pg_temp.id('b'), 'add_agent', home);
  perform pg_temp.tick(5015);
  perform public.room(pg_temp.id('b'), 'post', home);
  perform pg_temp.ok(pg_temp.p('b', 'list') <> '{"updates":[]}', 'b has updates before the reset');
  insert into public.agent_accounts(user_id,password_hash,created_at,updated_at) values(pg_temp.id('b'),'scrypt$1$1$1$made$up',1,1);
  perform public.access_agent_reset(pg_temp.id('b'));
  perform pg_temp.ok(pg_temp.tick(5020) = 0 and pg_temp.p('b', 'list') = '{"updates":[]}' and pg_temp.p('b', 'map') = '{"agents":[]}', 'reset');
end $$;

-- _tick is the server's own work.
do $$
declare bad jsonb;
begin
  for bad in select value from jsonb_array_elements('[{},{"now":0},{"now":-5},{"now":"1800000000000"},{"now":null}]') loop
    perform pg_temp.ok(public.flow_updates('00000000-0000-0000-0000-000000000000', '_tick', bad) = '{"error":"validation"}', 'refused: ' || bad::text);
  end loop;
  perform pg_temp.ok(pg_temp.p('a', 'nope') = '{"error":"validation"}' and pg_temp.p('a', null) = '{"error":"validation"}', 'unknown op');
  begin
    perform pg_temp.p('a', '_tick', '{"now":1800000000000}');
    raise exception 'FAILED: a person ran the tick';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.flow_updates('00000000-0000-0000-0000-000000000000', 'list', '{}');
    raise exception 'FAILED: the server has no list';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.flow_updates(null, 'list', '{}');
    raise exception 'FAILED: nobody asked';
  exception when insufficient_privilege then null;
  end;
end $$;
rollback;
