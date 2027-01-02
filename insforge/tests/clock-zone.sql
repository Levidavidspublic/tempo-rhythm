-- The zone a person chose, and the zone their browser was seen in (20261225180000_clock-zone.sql).
begin;
update auth.users set email_verified = true where id in (:'owner_id', :'other_id');
update public.account_gate set approval_status = 'approved' where user_id in (:'owner_id', :'other_id');
select set_config('tempo_test.owner_id', :'owner_id', true), set_config('tempo_test.other_id', :'other_id', true);

do $$
declare
  a constant uuid := current_setting('tempo_test.owner_id')::uuid;
  b constant uuid := current_setting('tempo_test.other_id')::uuid;
  server constant uuid := '00000000-0000-0000-0000-000000000000';
  step constant jsonb := '{"action":"actions","text":"Draft two small actions"}';
  reply jsonb;
  job jsonb;
begin
  -- A new account: the observation is kept, and no preferences row is made for it.
  reply := public.flow_reach(a, 'zone', '{}');
  if reply->>'seenTimeZone' is not null or (reply->>'chosen')::boolean then raise exception 'a new account has no zone'; end if;
  reply := public.flow_reach(a, 'seen', '{"timeZone":"Asia/Kathmandu"}');
  if reply->>'seenTimeZone' is distinct from 'Asia/Kathmandu' or (reply->>'chosen')::boolean or (reply->>'accepted')::boolean is not true then
    raise exception 'the first observation was not kept: %', reply; end if;
  if exists (select from public.user_preferences where user_id = a) then raise exception 'an observation made a preferences row'; end if;
  if public.flow_reach(b, 'zone', '{}')->>'seenTimeZone' is not null then raise exception 'the other account got the zone'; end if;

  -- What is no zone here changes nothing, and the caller is told.
  foreach job in array array['{"timeZone":"+04:30"}','{"timeZone":"UTC+2"}','{"timeZone":"Not/AZone"}','{"timeZone":null}','{}']::jsonb[] loop
    reply := public.flow_reach(a, 'seen', job);
    if (reply->>'accepted')::boolean is distinct from false or reply->>'seenTimeZone' is distinct from 'Asia/Kathmandu' then raise exception 'accepted %', job; end if;
  end loop;

  -- Work without a browser: the same order for the job claim.
  job := public.flow_jobs(a, 'start', jsonb_build_object('goal', 'Garden checklist', 'plan', jsonb_build_array(step)))->'run';
  perform public.flow_jobs(a, 'approve', jsonb_build_object('id', job->>'id', 'version', job->'version'));
  job := public.flow_jobs(b, 'start', jsonb_build_object('goal', 'Trip notes', 'plan', jsonb_build_array(step)))->'run';
  perform public.flow_jobs(b, 'approve', jsonb_build_object('id', job->>'id', 'version', job->'version'));
  reply := public.flow_jobs(server, '_claim', '{"now":1800000000000}')->'work';
  if jsonb_array_length(reply) is distinct from 2
    or not exists (select from jsonb_array_elements(reply) w where w->>'owner' = a::text and w->>'timeZone' = 'Asia/Kathmandu' and (w->>'zoneKnown')::boolean)
    or not exists (select from jsonb_array_elements(reply) w where w->>'owner' = b::text and w->>'timeZone' = 'UTC' and not (w->>'zoneKnown')::boolean)
    then raise exception 'the claim reads another zone: %', reply; end if;

  -- Moving on tells nobody that a preference changed.
  perform public.flow_reach(a, 'seen', '{"timeZone":"America/New_York"}');
  if exists (select from realtime.messages m where m.channel_name like 'user_preferences:%'
      and m.channel_name in ('user_preferences:' || a, 'user_preferences:' || b)) then
    raise exception 'an observation published a preference change'; end if;

  -- The server's own id is no person.
  if not public.flow_reach(server, 'seen', '{"timeZone":"UTC"}') ? 'error'
    or exists (select from public.zone_seen where user_id = server) then raise exception 'the server id was given a zone'; end if;
end $$;

-- What the browser may do itself.
set local role authenticated;
select set_config('request.jwt.claims', jsonb_build_object('role', 'authenticated', 'sub', :'owner_id')::text, true);
do $$
declare p public.user_preferences%rowtype;
begin
  begin perform from public.zone_seen; raise exception 'the browser read zone_seen' using errcode = 'P0004';
  exception when insufficient_privilege then null; end;
  begin insert into public.zone_seen values (auth.uid(), 'UTC', 1); raise exception 'the browser wrote zone_seen' using errcode = 'P0004';
  exception when insufficient_privilege then null; end;

  -- Another setting first: the calendar keeps the seen zone, and that is no choice.
  insert into public.user_preferences (theme) values ('dark') returning * into p;
  if p.zone_chosen or p.time_zone <> 'America/New_York' then raise exception 'a theme chose a zone: %', p; end if;
  update public.user_preferences set theme = 'light', week_starts_on = 0 returning * into p;
  if p.zone_chosen then raise exception 'a second theme chose a zone'; end if;
  begin update public.user_preferences set zone_chosen = true; raise exception 'the owner wrote zone_chosen' using errcode = 'P0004';
  exception when insufficient_privilege then null; end;

  -- UTC over whatever stood there, sent by the person, is a choice. So is the same zone again.
  update public.user_preferences set time_zone = 'UTC' returning * into p;
  if not p.zone_chosen or p.time_zone <> 'UTC' then raise exception 'UTC was not chosen'; end if;
  update public.user_preferences set theme = 'dark' returning * into p;
  if not p.zone_chosen or p.time_zone <> 'UTC' then raise exception 'a theme undid the choice'; end if;
end $$;

-- The very first save is UTC. It is a choice too, and the browser's zone does not win over it.
select set_config('request.jwt.claims', jsonb_build_object('role', 'authenticated', 'sub', :'other_id')::text, true);
do $$
declare p public.user_preferences%rowtype;
begin
  insert into public.user_preferences (time_zone, theme) values ('UTC', 'system') returning * into p;
  if not p.zone_chosen or p.time_zone <> 'UTC' then raise exception 'a first save of UTC was not chosen'; end if;
  begin update public.user_preferences set time_zone = 'Mars/Olympus'; raise exception 'an unknown zone was saved' using errcode = 'P0004';
  exception when check_violation then null; end;
end $$;
reset role;
do $$
declare
  a constant uuid := current_setting('tempo_test.owner_id')::uuid;
  b constant uuid := current_setting('tempo_test.other_id')::uuid;
  reply jsonb;
begin
  perform public.flow_reach(b, 'seen', '{"timeZone":"Asia/Kathmandu"}');
  -- Leases end after a while. The same jobs are claimed again.
  update public.harness_runs set lease_until = clock_timestamp() - interval '1 minute' where user_id in (a, b);
  reply := public.flow_jobs('00000000-0000-0000-0000-000000000000', '_claim', '{"now":1800009000000}')->'work';
  if jsonb_array_length(reply) is distinct from 2 or exists (select from jsonb_array_elements(reply) w
      where w->>'timeZone' is distinct from 'UTC' or (w->>'zoneKnown')::boolean is not true) then
    raise exception 'a chosen UTC lost to the browser: %', reply; end if;

  if not (select relrowsecurity from pg_class where oid = 'public.zone_seen'::regclass)
    or has_table_privilege('anon', 'public.zone_seen', 'select,insert,update,delete')
    or has_table_privilege('authenticated', 'public.zone_seen', 'select,insert,update,delete')
    or has_function_privilege('anon', 'public.flow_reach(uuid,text,jsonb)', 'execute')
    or has_function_privilege('authenticated', 'public.flow_reach(uuid,text,jsonb)', 'execute')
    or has_function_privilege('authenticated', 'public.flow_jobs(uuid,text,jsonb)', 'execute')
    or has_function_privilege('authenticated', 'public.mark_zone_chosen()', 'execute')
    then raise exception 'too much is open'; end if;
end $$;
rollback;
