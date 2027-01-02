\set ON_ERROR_STOP on
-- flow_reach (docs/contracts/tempo-wave.md section 6, "How the coach speaks first"), on a real Postgres.
-- Same shape as the files in insforge/tests: it needs :owner_id and :other_id. It rolls everything back.
begin;
select set_config('test.a', :'owner_id', true), set_config('test.b', :'other_id', true) \gset
update auth.users set email_verified = true where id in (:'owner_id', :'other_id');
update public.account_gate set approval_status = 'approved', is_active = true, deleted_at = null
  where user_id in (:'owner_id', :'other_id');
insert into public.profiles(user_id, onboarded_at, created_at, updated_at)
  select id, 1, 1, 1 from auth.users where id in (:'owner_id', :'other_id')
  on conflict do nothing;
update public.profiles set onboarded_at = 1 where user_id in (:'owner_id', :'other_id');
set local role project_admin;

create function pg_temp.who(name text) returns uuid language sql as $$ select current_setting('test.' || name)::uuid $$;
create function pg_temp.r(name text, op text, a jsonb default '{}') returns jsonb language sql as $$
  select public.flow_reach(pg_temp.who(name), op, a)
$$;
create function pg_temp.ok(value boolean, label text) returns void language plpgsql as $$
begin
  if value is not true then raise exception 'FAILED: %', label; end if;
end $$;
-- A wall time in the tester's zone, which has a summer clock.
create function pg_temp.at(wall text) returns bigint language sql as $$
  select floor(extract(epoch from (wall::timestamp at time zone 'Europe/Berlin')) * 1000)::bigint
$$;
-- Ticks twice, as a scheduler may. Returns what the first tick sent to account A; the second must send nothing.
create function pg_temp.tick(wall text) returns jsonb language plpgsql as $$
declare first jsonb; again jsonb;
begin
  first := public.flow_reach('00000000-0000-0000-0000-000000000000', 'tick', jsonb_build_object('now', pg_temp.at(wall)));
  again := public.flow_reach('00000000-0000-0000-0000-000000000000', 'tick', jsonb_build_object('now', pg_temp.at(wall)));
  perform pg_temp.ok(first->>'failed' = '0' and again->>'failed' = '0', 'no person failed at ' || wall);
  perform pg_temp.ok(again->'sent' = '[]', 'the second tick sends nothing at ' || wall);
  return first->'sent';
end $$;
create function pg_temp.block(name text, title text, wall text, lasts integer default 30, task uuid default null)
returns uuid language sql as $$
  insert into public.time_blocks(user_id, local_date, title, start_minute, duration_minutes, starts_at_ms, ends_at_ms,
    kind, task_id, status, source, created_at, updated_at)
  values (pg_temp.who(name), wall::date, title, extract(hour from wall::timestamp) * 60 + extract(minute from wall::timestamp),
    lasts, pg_temp.at(wall), pg_temp.at(wall) + lasts * 60000, 'task', task, 'planned', 'user', 1, 1)
  returning id
$$;

-- Nobody is written to before their time zone is known.
do $$
begin
  -- These blocks predate quiet hours. Their reminders must still be suppressed.
  perform pg_temp.block('a', 'Night owl', '2027-03-04 23:00');
  perform pg_temp.block('a', 'Early bird', '2027-03-05 06:00');
  perform pg_temp.ok(pg_temp.tick('2027-03-01 09:00') = '[]', 'no zone, no message');
end $$;

-- Settings: defaults, a change, and what is refused.
do $$
declare s jsonb; bad jsonb; keys text[];
begin
  s := pg_temp.r('a', 'settings')->'settings';
  select array_agg(k order by k) into keys from jsonb_object_keys(s) k;
  perform pg_temp.ok(keys = array['browserOn','eveningAt','maxPerDay','morningAt','pausedUntil','quietFrom','quietTo','slowed','timezone'], 'settings shape');
  perform pg_temp.ok(s->>'maxPerDay' = '5' and s->>'browserOn' = 'false' and s->>'slowed' = 'false', 'settings defaults');
  s := pg_temp.r('a', 'settings', '{"change":{"timezone":"Europe/Berlin","morningAt":"08:30","eveningAt":"20:30","quietFrom":"22:00","quietTo":"07:00"}}')->'settings';
  perform pg_temp.ok(s->>'timezone' = 'Europe/Berlin' and s->>'quietFrom' = '22:00', 'settings change');
  for bad in select value from jsonb_array_elements('[
    {"timezone":"Mars/Base"},{"timezone":null},{"morningAt":"8:30"},{"morningAt":"24:00"},{"morningAt":"21:00"},{"eveningAt":"23:00"},
    {"morningAt":"06:00"},{"quietFrom":"07:00"},{"maxPerDay":6},{"maxPerDay":0},{"maxPerDay":2.5},{"maxPerDay":"3"},
    {"browserOn":"yes"},{"pausedUntil":"soon"},{"pausedUntil":-1},{"user_id":"x"},{"skips":0},[],"x"]') loop
    perform pg_temp.ok(pg_temp.r('a', 'settings', jsonb_build_object('change', bad)) = '{"error":"validation"}', 'refuses ' || bad::text);
  end loop;
  perform pg_temp.ok(pg_temp.r('a', 'settings')->'settings' = s, 'a refused change leaves the settings alone');
  perform pg_temp.ok(pg_temp.r('b', 'settings')->'settings'->>'timezone' is null, 'B has their own settings');
end $$;

-- Morning, the start of a block and the evening: one message each, in plain words.
do $$
declare sent jsonb; task uuid; items jsonb; keys text[];
begin
  insert into public.tasks(id, user_id, title, status, priority, created_at, updated_at)
    values (gen_random_uuid(), pg_temp.who('a'), 'Write report', 'todo', 'medium', 1, 1) returning id into task;
  perform pg_temp.block('a', 'Write report', '2027-03-01 10:00', 45, task);
  perform pg_temp.block('b', 'Secret of B', '2027-03-01 10:00');

  perform pg_temp.ok(pg_temp.tick('2027-03-01 06:59') = '[]' and pg_temp.tick('2027-03-01 08:29') = '[]', 'too early');
  sent := pg_temp.tick('2027-03-01 08:30');
  perform pg_temp.ok(jsonb_array_length(sent) = 1 and sent #>> '{0,kind}' = 'morning', 'one morning message');
  perform pg_temp.ok(sent #>> '{0,body}' like '%Write report%10:00%', 'the morning names the plan: ' || (sent #>> '{0,body}'));
  perform pg_temp.ok(sent #> '{0,subscriptions}' = '[]', 'no browser, no push');
  perform pg_temp.ok(pg_temp.tick('2027-03-01 08:31') = '[]' and pg_temp.tick('2027-03-01 09:59') = '[]', 'the morning comes once');

  sent := pg_temp.tick('2027-03-01 10:00');
  perform pg_temp.ok(jsonb_array_length(sent) = 1 and sent #>> '{0,kind}' = 'start', 'one start message');
  perform pg_temp.ok(sent #>> '{0,body}' like '%Write report%' and (sent #>> '{0,targetId}')::uuid = task, 'the start names the block');
  perform pg_temp.ok(pg_temp.tick('2027-03-01 10:01') = '[]', 'the start comes once');

  update public.tasks set status = 'done', completed_at = pg_temp.at('2027-03-01 10:40') where id = task;
  sent := pg_temp.tick('2027-03-01 20:30');
  perform pg_temp.ok(jsonb_array_length(sent) = 1 and sent #>> '{0,kind}' = 'evening', 'one evening message');
  perform pg_temp.ok(sent #>> '{0,body}' like '%Write report%', 'the evening names what was done');
  perform pg_temp.ok(pg_temp.tick('2027-03-01 21:00') = '[]', 'the evening comes once');

  -- Read back by another query, newest first.
  perform pg_temp.ok((select count(*) from public.coach_outreach where user_id = pg_temp.who('a')) = 3, 'three saved rows');
  items := pg_temp.r('a', 'inbox')->'items';
  perform pg_temp.ok((select array_agg(i->>'kind' order by n) from jsonb_array_elements(items) with ordinality x(i, n))
    = array['evening','start','morning'], 'inbox is newest first');
  select array_agg(k order by k) into keys from jsonb_object_keys(items->0) k;
  perform pg_temp.ok(keys = array['body','dueAt','id','kind','sentAt','state','targetId'], 'item shape');
  perform pg_temp.ok(not exists (select from jsonb_array_elements(items) i where i->>'body' ~* 'reminder:|overdue|late|failed|should have'),
    'no reminder label and no guilt');
  -- B sees nothing of it and cannot answer it.
  perform pg_temp.ok(pg_temp.r('b', 'inbox') = '{"items":[]}', 'B has an empty inbox');
  perform pg_temp.ok(pg_temp.r('b', 'inbox', jsonb_build_object('userId', pg_temp.who('a'), 'u', pg_temp.who('a'))) = '{"items":[]}', 'an owner in the input is ignored');
  perform pg_temp.ok(pg_temp.r('b', 'answer', jsonb_build_object('id', items #>> '{0,id}', 'action', 'open')) = '{"error":"missing"}', 'B cannot answer');
  perform pg_temp.ok((select state from public.coach_outreach where id = (items #>> '{0,id}')::uuid) = 'sent', 'and it did not change');
end $$;

-- Skip two and it slows down: every other message is held back until the person answers one.
do $$
declare first text; second text; sent jsonb;
begin
  select id into second from public.coach_outreach where user_id = pg_temp.who('a') and kind = 'evening';
  select id into first from public.coach_outreach where user_id = pg_temp.who('a') and kind = 'start';
  perform pg_temp.r('a', 'answer', jsonb_build_object('id', first, 'action', 'skip'));
  perform pg_temp.r('a', 'answer', jsonb_build_object('id', first, 'action', 'skip'));
  perform pg_temp.ok(pg_temp.r('a', 'settings') #>> '{settings,slowed}' = 'false', 'a double tap is one skip');
  perform pg_temp.ok(pg_temp.r('a', 'answer', jsonb_build_object('id', second, 'action', 'skip')) #>> '{item,state}' = 'skipped', 'skip');
  perform pg_temp.ok(pg_temp.r('a', 'settings') #>> '{settings,slowed}' = 'true', 'two skips slow it down');

  perform pg_temp.block('a', 'One', '2027-03-02 10:00');
  perform pg_temp.block('a', 'Two', '2027-03-02 11:00');
  perform pg_temp.block('a', 'Three', '2027-03-02 12:00');
  perform pg_temp.ok(pg_temp.tick('2027-03-02 08:30') = '[]', 'held');
  perform pg_temp.ok(pg_temp.tick('2027-03-02 08:31') = '[]', 'held for good, not a minute late');
  perform pg_temp.ok(jsonb_array_length(pg_temp.tick('2027-03-02 10:00')) = 1, 'the next one comes');
  perform pg_temp.ok(pg_temp.tick('2027-03-02 11:00') = '[]', 'still slow while it waits for an answer');
  sent := pg_temp.tick('2027-03-02 12:00');
  perform pg_temp.ok(jsonb_array_length(sent) = 1, 'half as many');
  perform pg_temp.ok(jsonb_array_length(pg_temp.r('a', 'inbox')->'items') = 5, 'a held message is never shown');

  perform pg_temp.ok(pg_temp.r('a', 'answer', jsonb_build_object('id', sent #>> '{0,id}', 'action', 'open')) #>> '{item,state}' = 'opened', 'open');
  perform pg_temp.ok(pg_temp.r('a', 'settings') #>> '{settings,slowed}' = 'false', 'one answer brings the pace back');
  perform pg_temp.ok(jsonb_array_length(pg_temp.tick('2027-03-02 20:30')) = 1, 'the evening comes');
end $$;

-- Fix the answer clock before the fixture sends. The transaction restores the definition.
do $$
declare
  fn regprocedure := coalesce(to_regprocedure('public.reach_clock_base(uuid,text,jsonb)'),
                              'public.flow_reach(uuid,text,jsonb)'::regprocedure);
  body text := pg_get_functiondef(fn);
begin
  if position('public.reach_ms(clock_timestamp())' in body) = 0 then raise exception 'Missing answer clock'; end if;
  execute replace(body, 'public.reach_ms(clock_timestamp())', 'pg_temp.at(''2027-03-03 09:59'')');
end $$;

-- Snooze: the same message once more, and nothing twice.
do $$
declare id text; b uuid; sent jsonb;
begin
  b := pg_temp.block('a', 'Call home', '2027-03-03 10:00', 120);
  perform pg_temp.tick('2027-03-03 08:30');
  id := pg_temp.tick('2027-03-03 10:00') #>> '{0,id}';
  perform pg_temp.ok((pg_temp.r('a', 'answer', jsonb_build_object('id', id, 'action', 'snooze', 'minutes', 10)) #>> '{item,dueAt}')::bigint
    = pg_temp.at('2027-03-03 10:10'), 'snooze counts from the message');
  perform pg_temp.ok(pg_temp.tick('2027-03-03 10:09') = '[]', 'not yet');
  sent := pg_temp.tick('2027-03-03 10:10');
  perform pg_temp.ok(jsonb_array_length(sent) = 1 and sent #>> '{0,id}' = id, 'the same message comes back');
  perform pg_temp.ok((select count(*) from public.coach_outreach where user_id = pg_temp.who('a') and once_key like 'start:' || b || '%') = 1, 'one row');
  -- A block that is done in the meantime does not come back.
  perform pg_temp.r('a', 'answer', jsonb_build_object('id', id, 'action', 'snooze', 'minutes', 10));
  update public.time_blocks set status = 'done' where time_blocks.id = b;
  perform pg_temp.ok(pg_temp.tick('2027-03-03 10:20') = '[]', 'done, so no second nudge');
  perform pg_temp.ok(pg_temp.r('a', 'answer', '{"id":"nope","action":"open"}') = '{"error":"validation"}'
    and pg_temp.r('a', 'answer', jsonb_build_object('id', gen_random_uuid(), 'action', 'open')) = '{"error":"missing"}'
    and pg_temp.r('a', 'answer', jsonb_build_object('id', id, 'action', 'delete')) = '{"error":"validation"}'
    and pg_temp.r('a', 'answer', jsonb_build_object('id', id, 'action', 'snooze', 'minutes', 0)) = '{"error":"validation"}', 'bad answers');
end $$;

-- Done tasks, moved blocks, late ticks, quiet hours and the pause.
do $$
declare b uuid; task uuid;
begin
  insert into public.tasks(id, user_id, title, status, priority, created_at, updated_at)
    values (gen_random_uuid(), pg_temp.who('a'), 'Already done', 'done', 'medium', 1, 1) returning id into task;
  perform pg_temp.block('a', 'Already done', '2027-03-04 09:30', 30, task);
  b := pg_temp.block('a', 'Late', '2027-03-04 10:00');
  perform pg_temp.tick('2027-03-04 08:30');
  perform pg_temp.ok(pg_temp.tick('2027-03-04 09:30') = '[]', 'a finished task is left alone');
  perform pg_temp.ok(pg_temp.tick('2027-03-04 10:16') = '[]', 'too late to say "start now"');
  update public.time_blocks set starts_at_ms = pg_temp.at('2027-03-04 11:00'), ends_at_ms = pg_temp.at('2027-03-04 11:30') where id = b;
  perform pg_temp.ok(jsonb_array_length(pg_temp.tick('2027-03-04 11:05')) = 1, 'the new time counts');
  begin
    perform pg_temp.block('a', 'New night block', '2027-03-05 01:00');
    raise exception 'expected the calendar guard to reject a block during quiet time';
  exception when sqlstate 'PT409' then
    perform pg_temp.ok(sqlerrm::jsonb #>> '{overlap,hits,0,key}' = 'quiet:2027-03-04', 'quiet time blocks new saves');
  end;
  perform pg_temp.ok(pg_temp.tick('2027-03-04 23:00') = '[]' and pg_temp.tick('2027-03-05 06:00') = '[]', 'quiet at night');

  perform pg_temp.r('a', 'settings', jsonb_build_object('change', jsonb_build_object('pausedUntil', pg_temp.at('2027-03-06 00:00'))));
  perform pg_temp.block('a', 'Paused', '2027-03-05 10:00');
  perform pg_temp.ok(pg_temp.tick('2027-03-05 08:30') = '[]' and pg_temp.tick('2027-03-05 10:00') = '[]' and pg_temp.tick('2027-03-05 20:30') = '[]', 'pause stops it');
  perform pg_temp.ok(jsonb_array_length(pg_temp.tick('2027-03-06 08:30')) = 1, 'and it is back the next day');
  perform pg_temp.r('a', 'settings', '{"change":{"pausedUntil":null}}');
end $$;

-- At most five a day. The evening keeps its place. A summer clock change moves nothing.
do $$
declare n integer := 0; h integer;
begin
  for h in 9..18 loop perform pg_temp.block('a', 'Block ' || h, '2027-03-28 ' || lpad(h::text, 2, '0') || ':00'); end loop;
  n := jsonb_array_length(pg_temp.tick('2027-03-28 08:30'));
  for h in 9..18 loop n := n + jsonb_array_length(pg_temp.tick('2027-03-28 ' || lpad(h::text, 2, '0') || ':00')); end loop;
  perform pg_temp.ok(n = 4, 'four before the evening, got ' || n);
  perform pg_temp.ok(pg_temp.tick('2027-03-28 20:30') #>> '{0,kind}' = 'evening', 'the fifth is the evening');
  perform pg_temp.ok(jsonb_array_length(pg_temp.tick('2027-03-29 08:30')) = 1, 'a new day starts again');
end $$;

-- The person's own words from nags.
do $$
declare body text;
begin
  insert into public.nags(user_id, label, enabled, phrases, created_at, updated_at) values
    (pg_temp.who('a'), 'laundry', true, '[{"id":"1","text":"Socks do not wash themselves","source":"user","status":"accepted"},
      {"id":"2","text":"Never this one","source":"derived","status":"proposed"}]', 1, 1),
    (pg_temp.who('a'), 'off', false, '[{"id":"3","text":"Switched off","source":"user","status":"accepted"}]', 1, 1),
    (pg_temp.who('b'), 'laundry', true, '[{"id":"4","text":"Words of B","source":"user","status":"accepted"}]', 1, 1);
  perform pg_temp.block('a', 'Do the laundry', '2027-03-29 10:00');
  body := pg_temp.tick('2027-03-29 10:00') #>> '{0,body}';
  perform pg_temp.ok(body like 'Socks do not wash themselves%Do the laundry%', 'own words first: ' || body);
end $$;

-- A finished job, or one that needs a yes. The jobs area asks; the coach says it at a fitting moment.
do $$
declare job jsonb; sent jsonb;
begin
  job := jsonb_build_object('userId', pg_temp.who('a'), 'key', 'run-1:done', 'body', 'Your job is done.', 'targetId', gen_random_uuid());
  perform pg_temp.ok(public.flow_reach('00000000-0000-0000-0000-000000000000', 'job', job) = '{"queued":true}' and public.flow_reach('00000000-0000-0000-0000-000000000000', 'job', job) = '{"queued":false}', 'queued once');
  perform pg_temp.ok(pg_temp.r('a', 'job', job) = '{"error":"validation"}', 'a person cannot queue one');
  perform pg_temp.ok(pg_temp.tick('2027-03-30 02:00') = '[]', 'not at night');
  sent := pg_temp.tick('2027-03-30 07:00');
  perform pg_temp.ok(jsonb_array_length(sent) = 1 and sent #>> '{0,body}' = 'Your job is done.', 'in the morning');
end $$;

-- A moved block never fires its old time, also when its message was snoozed.
do $$
declare id text; b uuid; sent jsonb;
begin
  b := pg_temp.block('a', 'Moved later', '2027-04-05 10:00', 60);
  perform pg_temp.tick('2027-04-05 08:30');
  id := pg_temp.tick('2027-04-05 10:00') #>> '{0,id}';
  perform pg_temp.r('a', 'answer', jsonb_build_object('id', id, 'action', 'snooze', 'minutes', 10));
  update public.time_blocks set starts_at_ms = pg_temp.at('2027-04-05 15:00'), ends_at_ms = pg_temp.at('2027-04-05 16:00') where time_blocks.id = b;
  perform pg_temp.ok(pg_temp.tick('2027-04-05 10:10') = '[]', 'the old time is not said again');
  sent := pg_temp.tick('2027-04-05 15:00');
  perform pg_temp.ok(jsonb_array_length(sent) = 1 and sent #>> '{0,id}' <> id and sent #>> '{0,body}' like '%15:00%', 'only the new time');
  -- Snoozed again, moved, and both due in one tick: one message, with the new time.
  id := sent #>> '{0,id}';
  perform pg_temp.r('a', 'answer', jsonb_build_object('id', id, 'action', 'snooze', 'minutes', 30));
  update public.time_blocks set starts_at_ms = pg_temp.at('2027-04-05 15:30'), ends_at_ms = pg_temp.at('2027-04-05 16:30') where time_blocks.id = b;
  sent := pg_temp.tick('2027-04-05 15:30');
  perform pg_temp.ok(jsonb_array_length(sent) = 1 and sent #>> '{0,body}' like '%15:30%', 'one message with the new time');
end $$;

-- Job messages, done or in need of a yes, keep the slower pace too.
do $$
declare server uuid := '00000000-0000-0000-0000-000000000000'; m text; sent jsonb; n integer := 0;
begin
  for m in select i->>'id' from jsonb_array_elements(pg_temp.r('a', 'inbox')->'items') i where i->>'state' = 'sent' limit 1 loop
    perform pg_temp.r('a', 'answer', jsonb_build_object('id', m, 'action', 'open'));
  end loop;
  perform pg_temp.tick('2027-04-06 08:30');
  -- Two skips in a row: the morning plan and a job.
  perform public.flow_reach(server, 'job', jsonb_build_object('userId', pg_temp.who('a'), 'key', 'run-2:done', 'body', 'Job two is done.'));
  sent := pg_temp.tick('2027-04-06 09:00');
  perform pg_temp.ok(sent #>> '{0,body}' = 'Job two is done.', 'at the usual pace a job is said at once');
  for m in select i->>'id' from jsonb_array_elements(pg_temp.r('a', 'inbox')->'items') i where i->>'state' = 'sent' limit 2 loop
    perform pg_temp.r('a', 'answer', jsonb_build_object('id', m, 'action', 'skip'));
  end loop;
  perform pg_temp.ok(pg_temp.r('a', 'settings') #>> '{settings,slowed}' = 'true', 'slow after two skips');
  -- Hold one, send one.
  foreach m in array array['run-3:done','run-3:approval','run-4:done','run-4:approval'] loop
    n := n + 1;
    perform public.flow_reach(server, 'job', jsonb_build_object('userId', pg_temp.who('a'), 'key', m, 'body', 'About ' || m));
    sent := pg_temp.tick('2027-04-06 1' || n || ':00');
    perform pg_temp.ok(jsonb_array_length(sent) = case when n % 2 = 1 then 0 else 1 end, 'pace of ' || m);
  end loop;
  perform pg_temp.ok((select count(*) from public.coach_outreach where user_id = pg_temp.who('a') and held and once_key in ('job:run-3:done','job:run-4:done')) = 2, 'the held ones are kept and marked');
  perform pg_temp.ok(pg_temp.tick('2027-04-06 15:00') = '[]', 'a held one never goes out later');
  perform pg_temp.ok(not exists (select from jsonb_array_elements(pg_temp.r('a', 'inbox')->'items') i where i->>'body' = 'About run-3:done'), 'and is not shown');
  -- One answer brings the pace back.
  perform pg_temp.r('a', 'answer', jsonb_build_object('id', sent #>> '{0,id}', 'action', 'open'));
  perform public.flow_reach(server, 'job', jsonb_build_object('userId', pg_temp.who('a'), 'key', 'run-5:done', 'body', 'Job five is done.'));
  perform pg_temp.ok(jsonb_array_length(pg_temp.tick('2027-04-07 08:00')) = 1, 'the usual pace again');
end $$;

-- Browsers: one owner per browser, soft delete, and only the owner's messages reach it.
do $$
declare sub jsonb; other jsonb; sent jsonb; id uuid;
begin
  sub := jsonb_build_object('endpoint', 'https://fcm.googleapis.com/fcm/send/one', 'expirationTime', null,
    'keys', jsonb_build_object('p256dh', repeat('A', 87), 'auth', repeat('B', 22)));
  other := jsonb_set(sub, '{endpoint}', '"https://fcm.googleapis.com/fcm/send/two"');
  perform pg_temp.ok(pg_temp.r('a', 'subscribe', sub) = '{"on":true}' and pg_temp.r('a', 'subscribe', sub) = '{"on":true}', 'subscribe twice');
  perform pg_temp.ok((select count(*) from public.push_subscriptions where user_id = pg_temp.who('a') and deleted_at is null) = 1, 'one row');
  perform pg_temp.ok(pg_temp.r('a', 'subscribe', sub - 'keys') = '{"error":"validation"}'
    and pg_temp.r('a', 'subscribe', jsonb_set(sub, '{endpoint}', '"http://fcm.googleapis.com/x"')) = '{"error":"validation"}'
    and pg_temp.r('a', 'subscribe', jsonb_set(sub, '{keys,auth}', '"short"')) = '{"error":"validation"}', 'bad browser details');
  sent := pg_temp.tick('2027-03-30 08:30');
  perform pg_temp.ok(sent #>> '{0,subscriptions,0,endpoint}' = sub->>'endpoint' and jsonb_array_length(sent #> '{0,subscriptions}') = 1, 'the tick hands over the browser');
  -- The next person on the same computer takes the browser over.
  perform pg_temp.r('b', 'subscribe', sub);
  perform pg_temp.ok((select count(*) from public.push_subscriptions where user_id = pg_temp.who('a') and deleted_at is null) = 0, 'A no longer writes to it');
  perform pg_temp.r('a', 'subscribe', other);
  perform pg_temp.ok(pg_temp.r('a', 'unsubscribe', jsonb_build_object('endpoint', sub->>'endpoint')) = '{"on":true}', 'A cannot switch off the browser of B');
  perform pg_temp.ok((select count(*) from public.push_subscriptions where user_id = pg_temp.who('b') and deleted_at is null) = 1, 'B still has it');
  perform pg_temp.ok(pg_temp.r('a', 'unsubscribe', jsonb_build_object('endpoint', other->>'endpoint')) = '{"on":false}', 'off');
  perform pg_temp.ok((select count(*) from public.push_subscriptions) = 3, 'nothing is deleted');
  -- Is this browser mine? Only its own person hears yes.
  perform pg_temp.ok(not pg_temp.r('b', 'settings') ? 'here', 'without a browser there is nothing to say');
  perform pg_temp.ok(pg_temp.r('b', 'settings', jsonb_build_object('endpoint', sub->>'endpoint'))->'here' = 'true'
    and pg_temp.r('a', 'settings', jsonb_build_object('endpoint', sub->>'endpoint'))->'here' = 'false', 'here');
  -- Signed in as A in the browser of B: the browser itself holds the keys, so the server drops it. A guess does not.
  perform pg_temp.r('a', 'unsubscribe', jsonb_set(sub, '{keys,auth}', to_jsonb(repeat('C', 22))));
  perform pg_temp.ok((select count(*) from public.push_subscriptions where user_id = pg_temp.who('b') and deleted_at is null) = 1, 'wrong keys drop nothing');
  perform pg_temp.r('a', 'unsubscribe', sub);
  perform pg_temp.ok((select count(*) from public.push_subscriptions where user_id = pg_temp.who('b') and deleted_at is null) = 0, 'the browser with its keys is dropped');
  perform pg_temp.r('a', 'unsubscribe', sub);
  perform pg_temp.r('b', 'subscribe', sub);
  -- A browser that is gone.
  select s.id into id from public.push_subscriptions s where s.user_id = pg_temp.who('b') and s.deleted_at is null;
  perform pg_temp.ok(pg_temp.r('b', 'gone', jsonb_build_object('ids', jsonb_build_array(id))) = '{"error":"validation"}', 'server only');
  perform pg_temp.ok(public.flow_reach('00000000-0000-0000-0000-000000000000', 'gone', jsonb_build_object('ids', jsonb_build_array(id))) = '{"gone":1}', 'gone');
end $$;

-- Who is never written to: not approved, switched off, or refused at the door.
do $$
declare refused boolean := false;
begin
  perform pg_temp.r('b', 'settings', '{"change":{"timezone":"Europe/Berlin"}}');
  update public.account_gate set approval_status = 'pending' where user_id = pg_temp.who('b');
  perform pg_temp.ok(not exists (select from jsonb_array_elements(pg_temp.tick('2027-04-01 08:30')) s where s->>'userId' = pg_temp.who('b')::text), 'pending: no message');
  insert into public.user_preferences(user_id, time_zone, in_app_notifications) values (pg_temp.who('a'), 'Europe/Berlin', false);
  perform pg_temp.ok(pg_temp.tick('2027-04-02 08:30') = '[]', 'switched off: no message');
  begin
    perform public.flow_reach(null, 'inbox', '{}');
  exception when insufficient_privilege then refused := true; end;
  perform pg_temp.ok(refused, 'no owner, no inbox');
  perform pg_temp.ok(public.flow_reach('00000000-0000-0000-0000-000000000000', 'inbox', '{}') = '{"error":"validation"}', 'the server has no inbox');
  perform pg_temp.ok(pg_temp.r('a', 'nothing') = '{"error":"validation"}', 'unknown operation');
end $$;

reset role;
do $$
declare name text; caller text;
begin
  foreach name in array array['outreach_settings','coach_outreach','push_subscriptions'] loop
    foreach caller in array array['anon','authenticated'] loop
      perform pg_temp.ok(not has_any_column_privilege(caller, 'public.' || name, 'select,insert,update')
        and not has_table_privilege(caller, 'public.' || name, 'delete'), caller || ' cannot touch ' || name);
    end loop;
    perform pg_temp.ok((select relrowsecurity from pg_class where oid = ('public.' || name)::regclass), 'row security on ' || name);
  end loop;
  perform pg_temp.ok(not exists (select from pg_proc p, unnest(array['anon','authenticated']) c
    where p.pronamespace = 'public'::regnamespace and (p.proname like 'reach\_%' or p.proname = 'flow_reach')
      and has_function_privilege(c, p.oid, 'execute')), 'no direct call');
end $$;
rollback;
