-- Reach: how the coach speaks first (docs/contracts/tempo-wave.md section 6). Additive only.
-- Undo: insforge/undo/reach_functions.sql
-- Server only. With an owner (u) flow_reach does that person's operations. With the all-zero id, which no account
-- has, it does the server's own work: tick, job and gone. The route only ever passes the owner of the session.
-- Helpers are named reach_*: insforge/tests/tempo-flow.sql counts the functions named flow_*.

create function public.reach_ms(t timestamptz) returns bigint
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select floor(extract(epoch from t) * 1000)::bigint
$$;

create function public.reach_quiet(t time, from_at time, to_at time) returns boolean
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select case when from_at < to_at then t >= from_at and t < to_at else t >= from_at or t < to_at end
$$;

create function public.reach_settings_json(s public.outreach_settings) returns jsonb
language sql stable set search_path = pg_catalog, pg_temp as $$
  select jsonb_build_object('timezone',s.timezone,'morningAt',to_char(s.morning_at,'HH24:MI'),
    'eveningAt',to_char(s.evening_at,'HH24:MI'),'quietFrom',to_char(s.quiet_from,'HH24:MI'),
    'quietTo',to_char(s.quiet_to,'HH24:MI'),'maxPerDay',s.max_per_day,'browserOn',s.browser_on,
    'pausedUntil',s.paused_until,'slowed',s.skips >= 2)
$$;

create function public.reach_item_json(c public.coach_outreach) returns jsonb
language sql stable set search_path = pg_catalog, pg_temp as $$
  select jsonb_build_object('id',c.id,'kind',c.kind,'body',c.body,'dueAt',c.due_at,'sentAt',c.sent_at,
    'state',c.state,'targetId',c.target_id)
$$;

-- “A” at 10:00, “B”. Titles are the person's own, cut to one line.
create function public.reach_title(title text) returns text
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select '“' || case when length(t) > 80 then rtrim(left(t,79)) || '…' else t end || '”'
  from (select btrim(regexp_replace(title,'[[:space:]]+',' ','g')) t) x
$$;
create function public.reach_list(parts text[]) returns text
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select case when cardinality(parts) > 1
    then array_to_string(parts[1:cardinality(parts)-1],', ') || ' and ' || parts[cardinality(parts)]
    else parts[1] end
$$;

-- The person's own words from an enabled reminder. One whose label is in the title wins.
create function public.reach_phrase(u uuid, about text, any_label boolean, seed text) returns text
language sql stable set search_path = pg_catalog, pg_temp as $$
  select left(btrim(p->>'text'),300)
  from public.nags n cross join lateral jsonb_array_elements(n.phrases) p
  cross join lateral (select strpos(lower(about),lower(btrim(n.label))) > 0 as fits) f
  where n.user_id = u and n.enabled and n.deleted_at is null and p->>'status' = 'accepted'
    and p->>'text' ~ '[^[:space:]]' and (any_label or f.fits)
  order by f.fits desc, md5(seed || (p->>'id')) limit 1
$$;

create function public.reach_morning(u uuid, day date, zone text, now_ms bigint) returns text
language plpgsql stable set search_path = pg_catalog, pg_temp as $$
declare
  hello text := coalesce(public.reach_phrase(u,'morning',false,day::text) || E'\n','Good morning. ');
  plan text[];
  events text[];
begin
  -- The person's main things first, then the blocks of the day, then tasks with this day on them.
  select array_agg(line order by rank, at_ms, id) into plan from (
    select rank, at_ms, id, public.reach_title(title)
      || coalesce(' at ' || to_char(to_timestamp(at_ms/1000.0) at time zone zone,'HH24:MI'),'') line
    from (
      select distinct on (key) key, id, title, rank, at_ms from (
        select t.id::text as key, t.id, t.title, 0 + top.n as rank, (select min(b.starts_at_ms) from public.time_blocks b
            where b.user_id=u and b.task_id=t.id and b.local_date=day and b.status='planned' and b.deleted_at is null) as at_ms
          from public.day_plans d cross join lateral unnest(d.top_task_ids) with ordinality top(id,n)
          join public.tasks t on t.user_id=u and t.id=top.id
          where d.user_id=u and d.local_date=day and d.deleted_at is null
            and t.deleted_at is null and t.status in ('todo','in_progress')
        union all
        select coalesce(b.task_id,b.id)::text, b.id, b.title, 10, b.starts_at_ms from public.time_blocks b
          left join public.tasks t on t.user_id=u and t.id=b.task_id
          where b.user_id=u and b.local_date=day and b.deleted_at is null and b.status='planned' and b.kind <> 'break'
            and b.ends_at_ms > now_ms and (t.id is null or (t.deleted_at is null and t.status in ('todo','in_progress')))
        union all
        select t.id::text, t.id, t.title, 20, null from public.tasks t
          where t.user_id=u and t.deleted_at is null and t.status in ('todo','in_progress') and t.due_at is not null
            and (to_timestamp(t.due_at/1000.0) at time zone zone)::date = day
      ) every order by key, rank, at_ms nulls last
    ) once order by rank, at_ms nulls last, id limit 3
  ) three;
  select array_agg(line order by at_ms, id) into events from (
    select e.id, e.starts_at_ms at_ms, public.reach_title(e.title) || ' at '
      || to_char(to_timestamp(e.starts_at_ms/1000.0) at time zone zone,'HH24:MI') line
    from public.calendar_events e where e.user_id=u and e.deleted_at is null and e.starts_at_ms >= now_ms
      and (to_timestamp(e.starts_at_ms/1000.0) at time zone zone)::date = day
    order by e.starts_at_ms, e.id limit 2) two;
  return hello || case coalesce(cardinality(plan),0)
      when 0 then 'Nothing is set for today yet. Shall we pick one small thing?'
      when 1 then 'One thing for today: ' || plan[1] || '. Shall we start there?'
      else 'For today: ' || public.reach_list(plan) || '. The first one is enough to begin with.' end
    || coalesce(' You also have ' || public.reach_list(events) || '.','');
end $$;

create function public.reach_start(u uuid, b public.time_blocks, zone text) returns text
language sql stable set search_path = pg_catalog, pg_temp as $$
  select case
    when own is not null then own || E'\n' || title || ', from ' || clock || '.'
    when b.kind = 'break' then 'It’s ' || clock || '. Time for a break: ' || title || '. Everything else can wait.'
    else (array[
      'It’s ' || clock || '. ' || title || ' can start now. Just open it, that is enough to begin.',
      title || ' is up, from ' || clock || '. Shall we do the first two minutes together?',
      'Ready when you are: ' || title || ', from ' || clock || '. One small step is a start.'
    ])[1 + abs(hashtext(b.id::text)::bigint) % 3] end
  from (select public.reach_title(b.title) title, to_char(to_timestamp(b.starts_at_ms/1000.0) at time zone zone,'HH24:MI') clock,
    public.reach_phrase(u,b.title,b.kind <> 'break',b.id::text || b.starts_at_ms) own) x
$$;

create function public.reach_evening(u uuid, day date, zone text, now_ms bigint) returns text
language plpgsql stable set search_path = pg_catalog, pg_temp as $$
declare
  hello text := coalesce(public.reach_phrase(u,'evening',false,day::text) || E'\n','That’s the day. ');
  finished text[];
begin
  select array_agg(public.reach_title(title) order by at_ms, id) into finished from (
    select id, title, at_ms from (
      select t.id, t.title, t.completed_at at_ms from public.tasks t
        where t.user_id=u and t.deleted_at is null and t.status='done' and t.completed_at <= now_ms
          and (to_timestamp(t.completed_at/1000.0) at time zone zone)::date = day
      union all
      -- A finished block without a finished task of its own.
      select b.id, b.title, b.ends_at_ms from public.time_blocks b
        left join public.tasks t on t.user_id=u and t.id=b.task_id
        where b.user_id=u and b.deleted_at is null and b.status='done' and b.local_date=day and b.kind <> 'break'
          and (t.id is null or t.status <> 'done')
    ) every order by at_ms desc, id limit 3) three;
  return hello || case when finished is null
    then 'Whatever it held, you can put it down now. Anything you want to leave for tomorrow?'
    else 'You did ' || public.reach_list(finished) || '. The rest can wait until tomorrow.' end;
end $$;

-- Everything due for one person at one moment. Returns what was sent just now.
create function public.reach_person(u uuid, now_ms bigint) returns jsonb
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  s public.outreach_settings;
  c public.coach_outreach;
  b public.time_blocks;
  m record;
  pref record;
  zone text;
  wall timestamp;
  day date;
  opens bigint;
  closes bigint;
  used integer;
  evening_open boolean;
  sent uuid[] := '{}';
begin
  insert into public.outreach_settings(user_id,created_at,updated_at) values(u,now_ms,now_ms) on conflict do nothing;
  -- A second tick at the same moment finds the row locked and leaves this person to the first one.
  select * into s from public.outreach_settings where user_id=u for update skip locked;
  if not found then return '[]'; end if;
  select time_zone, in_app_notifications as wanted into pref from public.user_preferences
    where user_id=u and deleted_at is null;
  zone := coalesce(s.timezone,pref.time_zone);
  if zone is null or pref.wanted is false or coalesce(s.paused_until,0) > now_ms then return '[]'; end if;
  wall := to_timestamp(now_ms/1000.0) at time zone zone;
  if public.reach_quiet(wall::time,s.quiet_from,s.quiet_to) then return '[]'; end if;
  day := wall::date;
  opens := public.reach_ms(day::timestamp at time zone zone);
  closes := public.reach_ms((day+1)::timestamp at time zone zone);

  -- What the person asked to hear again. It is the same message, so it takes no new place in the day.
  -- A block that was moved has a new moment of its own, so its old time is never said again.
  for c in select * from public.coach_outreach where user_id=u and state='snoozed' and due_at <= now_ms order by due_at,id loop
    if c.sent_at < opens or (c.kind = 'start' and not exists(
        select from public.time_blocks x left join public.tasks t on t.user_id=u and t.id=x.task_id
        where x.user_id=u and x.id=split_part(c.once_key,':',2)::uuid
          and x.starts_at_ms=split_part(c.once_key,':',3)::bigint and x.deleted_at is null and x.status='planned'
          and (t.id is null or (t.deleted_at is null and t.status in ('todo','in_progress'))))) then
      -- Its moment is over. Close it without a word.
      update public.coach_outreach set state='opened',updated_at=now_ms where id=c.id;
    else
      update public.coach_outreach set state='sent',sent_at=now_ms,updated_at=now_ms where id=c.id;
      sent := sent || c.id;
    end if;
  end loop;

  select count(*) into used from public.coach_outreach where user_id=u and sent_at >= opens and sent_at < closes;
  evening_open := wall < day + s.evening_at + interval '3 hours'
    and not exists(select from public.coach_outreach where user_id=u and once_key='evening:'||day);

  for m in
    select * from (
      -- A morning plan is still useful for four hours, an evening wrap-up for three, "start now" for 15 minutes.
      select 1 as rank, 'morning' as kind, 'morning:'||day as once_key, null::uuid as block,
          public.reach_ms((day+s.morning_at) at time zone zone) as due_at
        where wall >= day+s.morning_at and wall < least(day+s.morning_at+interval '4 hours',day+s.evening_at)
      union all
      select 2, 'job', o.once_key, null, o.due_at from public.coach_outreach o
        where o.user_id=u and o.kind='job' and o.state='waiting' and not o.held and o.due_at <= now_ms
      union all
      select 3, 'start', 'start:'||x.id||':'||x.starts_at_ms, x.id, x.starts_at_ms from public.time_blocks x
        left join public.tasks t on t.user_id=u and t.id=x.task_id
        where x.user_id=u and x.deleted_at is null and x.status='planned'
          and x.starts_at_ms between now_ms-899999 and now_ms and x.ends_at_ms > now_ms
          and (t.id is null or (t.deleted_at is null and t.status in ('todo','in_progress')))
      union all
      select 4, 'evening', 'evening:'||day, null, public.reach_ms((day+s.evening_at) at time zone zone)
        where wall >= day+s.evening_at and wall < day+s.evening_at+interval '3 hours'
    ) due order by due.rank, due.due_at, due.once_key
  loop
    continue when m.kind <> 'job' and exists(
      select from public.coach_outreach where user_id=u and once_key=m.once_key);
    -- The last place of the day is kept for the evening.
    continue when used >= s.max_per_day - (case when m.kind in ('start','job') and evening_open and s.max_per_day > 1 then 1 else 0 end);
    -- Slower after two skips: hold one, send one. That counts for every kind, also a job that is done or needs a yes.
    c := null;
    if m.kind = 'job' then
      update public.coach_outreach set state=case when s.skips >= 2 and s.hold_next then 'waiting' else 'sent' end,
          sent_at=case when s.skips >= 2 and s.hold_next then null else now_ms end,
          held=s.skips >= 2 and s.hold_next,updated_at=now_ms
        where user_id=u and once_key=m.once_key returning * into c;
    else
      if m.kind = 'start' then select * into b from public.time_blocks where id=m.block; end if;
      insert into public.coach_outreach(user_id,kind,due_at,sent_at,body,target_id,state,held,once_key,created_at,updated_at)
        values(u,m.kind,m.due_at,case when s.skips >= 2 and s.hold_next then null else now_ms end,
          case m.kind when 'morning' then public.reach_morning(u,day,zone,now_ms)
            when 'evening' then public.reach_evening(u,day,zone,now_ms) else public.reach_start(u,b,zone) end,
          case when m.kind = 'start' then coalesce(b.task_id,b.id) end,
          case when s.skips >= 2 and s.hold_next then 'waiting' else 'sent' end,
          s.skips >= 2 and s.hold_next,m.once_key,now_ms,now_ms)
        on conflict do nothing returning * into c;
    end if;
    continue when c.id is null;
    if s.skips >= 2 then
      s.hold_next := not s.hold_next;
      update public.outreach_settings set hold_next=s.hold_next,updated_at=now_ms where user_id=u;
    end if;
    continue when c.held;
    used := used + 1;
    sent := sent || c.id;
  end loop;

  return (select coalesce(jsonb_agg(public.reach_item_json(o) || jsonb_build_object('userId',u,'subscriptions',
      case when s.browser_on then (select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'endpoint',p.endpoint,'keys',p.keys)
        order by p.created_at,p.id),'[]') from public.push_subscriptions p where p.user_id=u and p.deleted_at is null)
      else '[]' end) order by array_position(sent,o.id)),'[]')
    from public.coach_outreach o where o.id = any(sent));
end $$;

create or replace function public.flow_reach(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  stamp bigint := public.reach_ms(clock_timestamp());
  s public.outreach_settings;
  c public.coach_outreach;
  change jsonb;
  who record;
  out jsonb := '[]';
  n integer := 0;
  k text;
begin
  if u is null then raise insufficient_privilege; end if;
  if jsonb_typeof(a) is distinct from 'object' then return jsonb_build_object('error','validation'); end if;

  -- The server's own work.
  if u = '00000000-0000-0000-0000-000000000000' then
    if op = 'tick' then
      stamp := (a->>'now')::bigint;
      if stamp is null or stamp <= 0 then raise invalid_parameter_value; end if;
      for who in select g.user_id from public.account_gate g
          join auth.users x on x.id=g.user_id and x.email_verified
          join public.profiles p on p.user_id=g.user_id and p.onboarded_at is not null
          where g.approval_status='approved' and coalesce(g.is_active,true) and g.deleted_at is null
          order by g.user_id loop
        begin
          out := out || public.reach_person(who.user_id,stamp);
        exception when others then n := n+1; -- One person's trouble never silences the others.
        end;
      end loop;
      return jsonb_build_object('sent',out,'failed',n);
    elsif op = 'job' then
      insert into public.coach_outreach(user_id,kind,due_at,body,target_id,once_key,created_at,updated_at)
        values((a->>'userId')::uuid,'job',stamp,btrim(a->>'body'),(a->>'targetId')::uuid,'job:'||(a->>'key'),stamp,stamp)
        on conflict do nothing;
      return jsonb_build_object('queued',found);
    elsif op = 'gone' then
      update public.push_subscriptions set deleted_at=stamp where deleted_at is null
        and id in (select value::uuid from jsonb_array_elements_text(a->'ids'));
      get diagnostics n = row_count;
      return jsonb_build_object('gone',n);
    end if;
    raise invalid_parameter_value;
  end if;

  if op = 'inbox' then
    return jsonb_build_object('items',(select coalesce(jsonb_agg(public.reach_item_json(o) order by o.sent_at desc,o.due_at desc,o.id),'[]')
      from (select * from public.coach_outreach where user_id=u and sent_at is not null
        order by sent_at desc,due_at desc,id limit 50) o));
  end if;
  if op is null or op not in ('settings','answer','subscribe','unsubscribe') then raise invalid_parameter_value; end if;

  -- The same lock as the tick, so an answer and a tick never cross.
  insert into public.outreach_settings(user_id,created_at,updated_at) values(u,stamp,stamp) on conflict do nothing;
  select * into s from public.outreach_settings where user_id=u for update;

  if op = 'settings' then
    change := coalesce(nullif(a->'change','null'),'{}');
    if jsonb_typeof(change) <> 'object' or change - array['timezone','morningAt','eveningAt','quietFrom','quietTo',
        'maxPerDay','browserOn','pausedUntil'] <> '{}' then raise invalid_parameter_value; end if;
    foreach k in array array['morningAt','eveningAt','quietFrom','quietTo'] loop
      if change ? k and (jsonb_typeof(change->k) <> 'string' or change->>k !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
        then raise invalid_parameter_value; end if;
    end loop;
    if (change ? 'timezone' and (jsonb_typeof(change->'timezone') <> 'string'
          or not exists(select from pg_timezone_names where name=change->>'timezone')))
      or (change ? 'maxPerDay' and (jsonb_typeof(change->'maxPerDay') <> 'number' or change->>'maxPerDay' !~ '^[1-5]$'))
      or (change ? 'browserOn' and jsonb_typeof(change->'browserOn') <> 'boolean')
      or (change ? 'pausedUntil' and jsonb_typeof(change->'pausedUntil') <> 'null'
        and (jsonb_typeof(change->'pausedUntil') <> 'number' or change->>'pausedUntil' !~ '^[0-9]{1,15}$'))
      then raise invalid_parameter_value; end if;
    if change <> '{}' then
      s.timezone := coalesce(change->>'timezone',s.timezone);
      s.morning_at := coalesce((change->>'morningAt')::time,s.morning_at);
      s.evening_at := coalesce((change->>'eveningAt')::time,s.evening_at);
      s.quiet_from := coalesce((change->>'quietFrom')::time,s.quiet_from);
      s.quiet_to := coalesce((change->>'quietTo')::time,s.quiet_to);
      s.max_per_day := coalesce((change->>'maxPerDay')::smallint,s.max_per_day);
      s.browser_on := coalesce((change->>'browserOn')::boolean,s.browser_on);
      if change ? 'pausedUntil' then s.paused_until := (change->>'pausedUntil')::bigint; end if;
      -- A message inside the quiet hours would never arrive.
      if s.morning_at >= s.evening_at or s.quiet_from = s.quiet_to
        or public.reach_quiet(s.morning_at,s.quiet_from,s.quiet_to)
        or public.reach_quiet(s.evening_at,s.quiet_from,s.quiet_to) then raise invalid_parameter_value; end if;
      update public.outreach_settings set timezone=s.timezone,morning_at=s.morning_at,evening_at=s.evening_at,
        quiet_from=s.quiet_from,quiet_to=s.quiet_to,max_per_day=s.max_per_day,browser_on=s.browser_on,
        paused_until=s.paused_until,updated_at=stamp where user_id=u;
    end if;
    -- A browser that names its address also hears whether its messages are for this person.
    return jsonb_build_object('settings',public.reach_settings_json(s)) || case when jsonb_typeof(a->'endpoint') = 'string'
      then jsonb_build_object('here',exists(select from public.push_subscriptions
        where user_id=u and endpoint=a->>'endpoint' and deleted_at is null)) else '{}' end;
  end if;

  if op = 'answer' then
    if coalesce(a->>'action','') not in ('open','snooze','skip') then raise invalid_parameter_value; end if;
    if a->>'action' = 'snooze' and coalesce(jsonb_typeof(a->'minutes'),'null') <> 'null'
      and (jsonb_typeof(a->'minutes') <> 'number' or a->>'minutes' !~ '^[0-9]{1,4}$' or (a->>'minutes')::integer not between 1 and 1440)
      then raise invalid_parameter_value; end if;
    select * into c from public.coach_outreach where user_id=u and id=(a->>'id')::uuid and sent_at is not null for update;
    if not found then return jsonb_build_object('error','missing'); end if;
    if a->>'action' = 'open' and c.state <> 'opened' then
      c.state := 'opened';
    elsif a->>'action' = 'snooze' and c.state in ('sent','snoozed') then
      c.state := 'snoozed';
      c.due_at := greatest(stamp,c.sent_at) + coalesce((a->>'minutes')::bigint,10) * 60000;
    elsif a->>'action' = 'skip' and c.state in ('sent','snoozed') then
      c.state := 'skipped';
    else
      -- A second tap. Nothing changes.
      return jsonb_build_object('item',public.reach_item_json(c));
    end if;
    update public.coach_outreach set state=c.state,due_at=c.due_at,updated_at=stamp where id=c.id;
    update public.outreach_settings set skips=case when c.state = 'skipped' then skips+1 else 0 end,
      hold_next=case when c.state = 'skipped' then hold_next else true end,updated_at=stamp where user_id=u;
    return jsonb_build_object('item',public.reach_item_json(c));
  end if;

  if op = 'subscribe' then
    if jsonb_typeof(a->'endpoint') is distinct from 'string' or a->>'endpoint' !~ '^https://[^[:space:]]+$'
      or length(a->>'endpoint') > 2048
      or coalesce(a #>> '{keys,p256dh}','') !~ '^[A-Za-z0-9_-]{87}=?$' or coalesce(a #>> '{keys,auth}','') !~ '^[A-Za-z0-9_-]{22}={0,2}$'
      then raise invalid_parameter_value; end if;
    -- The browser now speaks for this person only. Whoever used it before stops writing to it.
    update public.push_subscriptions set deleted_at=stamp where endpoint=a->>'endpoint' and deleted_at is null and user_id <> u;
    insert into public.push_subscriptions(user_id,endpoint,keys,created_at)
      values(u,a->>'endpoint',jsonb_build_object('p256dh',a #>> '{keys,p256dh}','auth',a #>> '{keys,auth}'),stamp)
      on conflict (endpoint) where deleted_at is null do update set keys=excluded.keys where push_subscriptions.user_id=u;
    if not found then return jsonb_build_object('error','conflict'); end if;
    -- Ten browsers are plenty. The oldest make room.
    update public.push_subscriptions set deleted_at=stamp where id in (select id from public.push_subscriptions
      where user_id=u and deleted_at is null order by created_at desc,id offset 10);
    update public.outreach_settings set browser_on=true,updated_at=stamp where user_id=u;
    return jsonb_build_object('on',true);
  end if;

  -- unsubscribe: this browser, or every browser of this person when none is named. Someone else may have used this
  -- browser before. Only the browser itself knows the keys as well, so with both it is dropped for them too.
  update public.push_subscriptions set deleted_at=stamp where deleted_at is null
    and case when a->>'endpoint' is null then user_id=u else endpoint=a->>'endpoint' and (user_id=u
      or keys=jsonb_build_object('p256dh',a #>> '{keys,p256dh}','auth',a #>> '{keys,auth}')) end;
  s.browser_on := exists(select from public.push_subscriptions where user_id=u and deleted_at is null);
  update public.outreach_settings set browser_on=s.browser_on,updated_at=stamp where user_id=u;
  return jsonb_build_object('on',s.browser_on);
exception
  when unique_violation then return jsonb_build_object('error','conflict');
  when foreign_key_violation then return jsonb_build_object('error','missing');
  when invalid_parameter_value or check_violation or not_null_violation or invalid_text_representation
    or invalid_datetime_format or datetime_field_overflow or numeric_value_out_of_range
    then return jsonb_build_object('error','validation');
end $$;

revoke execute on function
  public.reach_ms(timestamptz),
  public.reach_quiet(time,time,time),
  public.reach_settings_json(public.outreach_settings),
  public.reach_item_json(public.coach_outreach),
  public.reach_title(text),
  public.reach_list(text[]),
  public.reach_phrase(uuid,text,boolean,text),
  public.reach_morning(uuid,date,text,bigint),
  public.reach_start(uuid,public.time_blocks,text),
  public.reach_evening(uuid,date,text,bigint),
  public.reach_person(uuid,bigint),
  public.flow_reach(uuid,text,jsonb)
  from public, anon, authenticated;
