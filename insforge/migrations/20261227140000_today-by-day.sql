-- Undo: insforge/undo/today_by_day.sql. Match taskDay in lib/projects/board.ts.
-- A past day or deadline wins so the task appears once, with its recovery actions.
create function public.task_day_bucket(planned date, deadline bigint, d date, zone text)
returns text language sql stable set search_path = pg_catalog, pg_temp as $$
  select case
    when coalesce(planned,due)<d or due<d then 'left'
    when coalesce(planned,due)=d or due=d then 'today'
    when coalesce(planned,due) is null then 'loose'
    else 'future' end
  from (select (to_timestamp(deadline/1000.0) at time zone zone)::date as due) dates
$$;
revoke execute on function public.task_day_bucket(date,bigint,date,text) from public, anon, authenticated;

create or replace function public.flow_today(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  stamp bigint := floor(extract(epoch from clock_timestamp())*1000);
  zone text;
  task_zone text;
  d date;
  last_day date;
  lo bigint;
  hi bigint;
  s bigint;
  e bigint;
  minute integer;
  duration integer;
  key_id uuid;
  step_key text;
  ver bigint;
  m integer;
  plan public.day_plans%rowtype;
  task public.tasks%rowtype;
  block public.time_blocks%rowtype;
  event public.calendar_events%rowtype;
  fresh public.today_fresh%rowtype;
  moved integer;
  events jsonb;
  blocks jsonb;
  current_tasks jsonb;
  later jsonb;
  items jsonb := '[]';
  source_ref jsonb;
  pending jsonb := '[]';
  card jsonb;
  cursor_minute integer;
  i integer;
  label text;
  total integer;
  wall timestamp;
begin
  if u is null then raise insufficient_privilege; end if;
  if jsonb_typeof(a) is distinct from 'object' then raise invalid_parameter_value; end if;
  select coalesce((select time_zone from public.user_preferences
    where user_id=u and deleted_at is null),
    (select name from pg_timezone_names where name=a->>'browserZone'),'UTC') into zone;

  -- A legacy Today card can have a wall minute inconsistent with its stored
  -- instant even in the plan zone. Take only its ID and use the shared decision
  -- transaction for all validation, ownership checks, saving and undo.
  if op='accept_repaired_block' then
    key_id := (a->>'id')::uuid;
    select payload,substring(from_id from 7)::date into strict card,d
      from public.flow_proposals where user_id=u and id=key_id and kind='block'
        and from_area='coach' and from_id like 'today:%' for update;
    select coalesce((select timezone from public.day_plans where user_id=u
      and local_date=d and deleted_at is null),zone) into zone;
    s := public.flow_proposal_int(card,'startsAtMs');
    wall := to_timestamp(s/1000.0) at time zone zone;
    if wall::date<>d then raise invalid_parameter_value; end if;
    minute := extract(hour from wall)*60+extract(minute from wall);
    return public.flow_proposal(u,'accept',jsonb_build_object('id',key_id,
      'payload',card || jsonb_build_object('localDate',d,'startMinute',minute)));
  end if;

  if op='move' then
    key_id := (a->>'id')::uuid;
    ver := public.flow_proposal_int(a,'version');
    s := public.flow_proposal_int(a,'startsAtMs');
    e := public.flow_proposal_int(a,'endsAtMs');
    if num_nulls(key_id,ver,s,e)>0 or s>=e then raise invalid_parameter_value; end if;
    if a->>'kind'='event' then
      select * into strict event from public.calendar_events
        where user_id=u and id=key_id and deleted_at is null for update;
      if event.updated_at<>ver then return '{"error":"stale"}'; end if;
      if event.starts_at_ms is null then raise invalid_parameter_value; end if;
      update public.calendar_events set starts_at_ms=s,ends_at_ms=e,updated_at=greatest(stamp,ver+1)
        where user_id=u and id=key_id returning * into event;
      return jsonb_build_object('item',jsonb_build_object('id',key_id,'title',event.title,
        'startsAtMs',s,'endsAtMs',e,'version',event.updated_at));
    elsif a->>'kind'='block' then
      select * into strict block from public.time_blocks
        where user_id=u and id=key_id and deleted_at is null for update;
      if block.updated_at<>ver then return '{"error":"stale"}'; end if;
      if s%60000<>0 or (e-s)%60000<>0 or (e-s)/60000 not between 5 and 720
        then raise invalid_parameter_value; end if;
      select coalesce((select timezone from public.day_plans where user_id=u
        and local_date=block.local_date and deleted_at is null),zone) into zone;
      wall := to_timestamp(s/1000.0) at time zone zone;
      d := wall::date;
      select * into plan from public.day_plans where user_id=u and local_date=d and deleted_at is null;
      if plan.timezone is not null and plan.timezone<>zone then raise invalid_parameter_value; end if;
      update public.time_blocks set day_plan_id=plan.id,local_date=d,
        start_minute=extract(hour from wall)*60+extract(minute from wall),duration_minutes=(e-s)/60000,
        starts_at_ms=s,ends_at_ms=e,updated_at=greatest(stamp,ver+1)
        where user_id=u and id=key_id returning * into block;
    else raise invalid_parameter_value;
    end if;
  else
    if op='range' then
      d := public.flow_proposal_day(a,'from');
      last_day := public.flow_proposal_day(a,'to');
    else
      d := public.flow_proposal_day(a,'date');
      last_day := d;
    end if;
    if d is null or last_day is null or last_day-d not between 0 and 41 then raise invalid_parameter_value; end if;
    select * into plan from public.day_plans where user_id=u and local_date=d and deleted_at is null;
    task_zone := zone; -- Blocks keep the saved plan clock. Tasks use the person’s current zone.
    if op<>'range' then zone := coalesce(plan.timezone,zone); end if;
    lo := extract(epoch from (d::timestamp at time zone zone))*1000;
    hi := extract(epoch from ((last_day+1)::timestamp at time zone zone))*1000;
  end if;

  if op='block_from_task' then
    minute := public.flow_proposal_int(a,'startMinute');
    duration := public.flow_proposal_int(a,'durationMinutes');
    if num_nulls(minute,duration)>0 or minute not between 0 and 1439 or duration not between 5 and 720
      then raise invalid_parameter_value; end if;
    select * into strict task from public.tasks
      where user_id=u and id=(a->>'taskId')::uuid and deleted_at is null for share;
    wall := d + make_interval(mins=>minute);
    s := extract(epoch from (wall at time zone zone))*1000;
    if (to_timestamp(s/1000.0) at time zone zone)<>wall then raise invalid_parameter_value; end if;
    insert into public.time_blocks(user_id,day_plan_id,local_date,title,start_minute,duration_minutes,
      starts_at_ms,ends_at_ms,kind,task_id,status,source,created_at,updated_at)
      values(u,plan.id,d,task.title,minute,duration,s,s+duration*60000,'task',task.id,'planned','user',stamp,stamp)
      returning * into block;
  end if;
  if op in ('block_from_task','move') then
    return jsonb_build_object(case when op='move' then 'item' else 'block' end,
      jsonb_build_object('id',block.id,'version',block.updated_at,'title',block.title,'taskId',block.task_id,
        'localDate',block.local_date,'startMinute',block.start_minute,'durationMinutes',block.duration_minutes,
        'startsAtMs',block.starts_at_ms,'endsAtMs',block.ends_at_ms));
  end if;

  if op='set_mood' then
    m := public.flow_proposal_int(a,'mood');
    if m is null or m not between 1 and 5 then raise invalid_parameter_value; end if;
    insert into public.day_plans(user_id,local_date,status,mood,mode,created_at,updated_at)
      values(u,d,'draft',m,case when m<=2 then 'small' else 'normal' end,stamp,stamp)
      on conflict(user_id,local_date) where deleted_at is null do update
        set mood=excluded.mood,mode=excluded.mode,updated_at=greatest(stamp,day_plans.updated_at+1)
      returning * into plan;
    return jsonb_build_object('plan',jsonb_build_object('id',plan.id,'mood',m,'mode',plan.mode,'date',d));
  end if;

  if op='set_step' then
    step_key := a->>'key';
    if step_key is null or jsonb_typeof(a->'done') is distinct from 'boolean'
      then raise invalid_parameter_value; end if;
    if step_key not in ('Take a sip of water','Rest your eyes for a moment','Take one slow breath') then
      select id::text into strict step_key from public.tasks
        where user_id=u and id=step_key::uuid and deleted_at is null;
    end if;
    -- Apply one explicit choice to the latest row, preserving other tabs' steps.
    update public.day_plans set done_keys=case
      when not (a->>'done')::boolean then array_remove(done_keys,step_key)
      when step_key=any(done_keys) then done_keys
      else array_append(done_keys,step_key) end,
      updated_at=greatest(stamp,updated_at+1)
      where user_id=u and local_date=d and deleted_at is null and mode='small'
      returning * into strict plan;
    return jsonb_build_object('doneKeys',plan.done_keys);
  end if;

  if op='start_fresh' then
    if d<>(to_timestamp(stamp/1000.0) at time zone task_zone)::date then raise invalid_parameter_value; end if;
    perform pg_advisory_xact_lock(hashtextextended(u::text,1));
    select * into fresh from public.today_fresh where user_id=u for update;
    if a ? 'undo' then
      if fresh.local_date is distinct from d or fresh.until_ms<=stamp
        or fresh.until_ms is distinct from public.flow_proposal_int(a,'undo') then return '{"error":"expired"}'; end if;
      update public.tasks t set do_on=x.do_on,updated_at=greatest(stamp,t.updated_at+1)
        from jsonb_to_recordset(fresh.previous) x(id uuid,do_on date,version bigint)
        where t.user_id=u and t.id=x.id and t.deleted_at is null and t.do_on is null and x.do_on is not null and t.updated_at=x.version;
      get diagnostics moved = row_count;
      update public.today_fresh set previous='[]',until_ms=0 where user_id=u;
      return jsonb_build_object('moved',moved,'skipped',jsonb_array_length(fresh.previous)-moved);
    else
      if fresh.until_ms>stamp then return '{"error":"conflict"}'; end if;
      with old as (
        select id,do_on from public.tasks where user_id=u and deleted_at is null and do_on is not null
          and public.task_day_bucket(do_on,due_at,d,task_zone)='left'
          and status in ('todo','in_progress') for update
      ), changed as (
        update public.tasks t set do_on=null,updated_at=greatest(stamp,t.updated_at+1)
          from old where t.user_id=u and t.id=old.id returning t.id,old.do_on,t.updated_at as version
      ) select coalesce(jsonb_agg(changed),'[]') into items from changed;
      moved := jsonb_array_length(items);
      if moved>0 then
        insert into public.today_fresh values(u,d,stamp+300000,items)
          on conflict(user_id) do update set local_date=d,until_ms=stamp+300000,previous=items;
      end if;
    end if;
    return jsonb_build_object('moved',moved);
  end if;

  if op in ('open_day','range','suggest_day') then
    select coalesce(jsonb_agg(jsonb_build_object('id',id,'title',title,'version',updated_at,
      'startsAtMs',starts_at_ms,'endsAtMs',ends_at_ms,'startDate',start_date,'endDate',end_date)
      order by starts_at_ms,id),'[]') into events
      from public.calendar_events where user_id=u and deleted_at is null and
        ((start_date<=last_day and end_date>d) or (starts_at_ms<hi and coalesce(ends_at_ms,starts_at_ms+1)>lo));
    select coalesce(jsonb_agg(jsonb_build_object('id',id,'title',title,'version',updated_at,
      'startsAtMs',starts_at_ms,'endsAtMs',ends_at_ms,'taskId',task_id,'localDate',local_date,
      'startMinute',start_minute,'durationMinutes',duration_minutes,'status',status,
      'bufferMinutes',buffer_minutes,'firstStep',first_step) order by starts_at_ms,id),'[]'),
      coalesce(sum(duration_minutes+buffer_minutes) filter(where status<>'skipped'),0)
      into blocks,total from public.time_blocks
      where user_id=u and deleted_at is null and starts_at_ms<hi and ends_at_ms>lo;
    if op='range' then return jsonb_build_object('events',events,'blocks',blocks); end if;

    with candidates as (
      select jsonb_build_object('id',id,'title',title,'doOn',do_on,'dueAt',due_at,'timeEstimate',time_estimate) as item,
        public.task_day_bucket(do_on,due_at,d,task_zone) as bucket,array_position(plan.top_task_ids,id) as rank,
        priority,created_at,id,due_at
      from public.tasks where user_id=u and deleted_at is null and status in ('todo','in_progress')
    ) select
      coalesce(jsonb_agg(item order by rank,bucket='loose',due_at,case priority when 'high' then 1 when 'medium' then 2 else 3 end,
        created_at,id) filter(where bucket in ('today','loose')),'[]'),
      coalesce(jsonb_agg(item order by due_at desc,id) filter(where bucket='left'),'[]')
      into current_tasks,later from candidates;
    if op='open_day' then
      select * into fresh from public.today_fresh where user_id=u and local_date=d and until_ms>stamp;
      return jsonb_build_object('plan',jsonb_build_object('id',plan.id,'date',d,'timezone',zone,
        'intention',plan.intention,'topTaskIds',plan.top_task_ids,'mood',plan.mood,
        'doneKeys',coalesce(plan.done_keys,'{}'),'mode',coalesce(plan.mode,'normal'),'undoUntil',fresh.until_ms),
        'tasks',current_tasks,'later',later,'events',events,'blocks',blocks,
        'load',jsonb_build_object('minutes',total,'limit',case when plan.mode='small' then 15 else 240 end));
    end if;

    -- Only the local day can receive suggestions. Recheck after the lock too.
    if stamp<lo or stamp>=hi then return '{"proposals":[]}'; end if;
    -- A repeat tap recovers pending cards. Only proposal acceptance can create these blocks.
    perform pg_advisory_xact_lock(hashtextextended(u::text||d::text,2));
    source_ref := jsonb_build_object('area','coach','id','today:'||d::text);
    items := public.flow_proposal(u,'list',jsonb_build_object('status','pending','from',source_ref))->'proposals';
    stamp := floor(extract(epoch from clock_timestamp())*1000);
    if stamp<lo or stamp>=hi then return '{"proposals":[]}'; end if;
    for card in select value from jsonb_array_elements(items) loop
      if (card#>>'{payload,taskId}' is not null and not exists (
          select from jsonb_array_elements(current_tasks) t where t->>'id'=card#>>'{payload,taskId}'))
        or (card#>>'{payload,startsAtMs}')::bigint<=stamp
        or (card#>>'{payload,startsAtMs}')::bigint<lo
        or (card#>>'{payload,endsAtMs}')::bigint>hi then
        perform public.flow_proposal(u,'reject',jsonb_build_object('id',card->>'id'));
      else
        pending := pending || card;
        blocks := blocks || ((card->'payload') || '{"status":"planned","bufferMinutes":5}');
      end if;
    end loop;
    if pending=items and pending<>'[]' then return jsonb_build_object('proposals',pending); end if;
    items := '[]';
    -- The server supplies only validated choices. Resolve titles and IDs again
    -- against this owner's still available tasks, preserving fallback order.
    select coalesce(jsonb_agg(t.value || jsonb_strip_nulls(jsonb_build_object(
        'coachMinutes',pick.value->'minutes','why',pick.value->'why'))
        order by pick.n nulls last,t.n),'[]') into current_tasks
      from jsonb_array_elements(current_tasks) with ordinality t(value,n)
      left join jsonb_array_elements(a->'picks') with ordinality pick(value,n)
        on pick.value->>'id'=t.value->>'id'
      where not exists (select from jsonb_array_elements(blocks) b
        where b->>'taskId'=t.value->>'id' and b->>'status'<>'skipped');
    wall := to_timestamp(stamp/1000.0) at time zone zone;
    cursor_minute := (floor(extract(epoch from wall::time)/300)::integer+1)*5;
    for i in 0..(2-jsonb_array_length(pending)) loop
      label := left(coalesce(current_tasks->i->>'title',
        (array['Choose one thing to start','Take a short break','Write down the next step'])[i+1]),500);
      duration := case when plan.mode='small' or current_tasks->i is null then 5
        when current_tasks->i ? 'coachMinutes' then (current_tasks->i->>'coachMinutes')::integer
        else least(60,greatest(5,coalesce((current_tasks->i->>'timeEstimate')::bigint,25))) end;
      -- Leave a gap after each idea and fit around actual timed commitments.
      <<fit>>
      loop
        minute := cursor_minute;
        -- Keep room for two more short starts when estimates would fill the evening.
        if minute+duration+10*(2-i-jsonb_array_length(pending))>1440 then duration := 5; end if;
        while minute+duration<=1440 loop
          wall := d+make_interval(mins=>minute);
          s := extract(epoch from (wall at time zone zone))*1000;
          e := s+duration*60000;
          if s>stamp and e<=hi and (to_timestamp(s/1000.0) at time zone zone)=wall and not exists (
            select from jsonb_array_elements(events||blocks) x where x->>'status' is distinct from 'skipped'
              and (x->>'startsAtMs')::bigint<e+300000
              and coalesce((x->>'endsAtMs')::bigint,(x->>'startsAtMs')::bigint+1800000)
                +coalesce((x->>'bufferMinutes')::integer,0)*60000>s
          ) then
            items := items || jsonb_build_object('kind','block','title',label,'confidence',0.75,
              'why',coalesce(current_tasks->i->>'why','There is room here, with a little time to pause.'),
              'payload',jsonb_strip_nulls(jsonb_build_object('title',label,'localDate',d,
                'startMinute',minute,'durationMinutes',duration,'startsAtMs',s,'endsAtMs',e,
                'taskId',current_tasks->i->>'id')));
            cursor_minute := minute+((duration+4)/5)*5+5;
            exit fit;
          end if;
          minute := minute+5;
        end loop;
        exit when duration=5;
        duration := 5;
      end loop fit;
    end loop;
    if items<>'[]' then
      items := public.flow_proposal(u,'propose',jsonb_build_object('from',source_ref,'items',items))->'proposals';
    end if;
    return jsonb_build_object('proposals',pending || items);
  end if;
  raise invalid_parameter_value;
exception
  when no_data_found or foreign_key_violation then return '{"error":"missing"}';
  when serialization_failure then return '{"error":"stale"}';
  when data_exception or check_violation or not_null_violation then return '{"error":"validation"}';
end $$;

create or replace function public.reach_morning(u uuid, day date, zone text, now_ms bigint) returns text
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
            and public.task_day_bucket(t.do_on,t.due_at,day,zone) in ('today','loose')
        union all
        select coalesce(b.task_id,b.id)::text, b.id, b.title, 10, b.starts_at_ms from public.time_blocks b
          left join public.tasks t on t.user_id=u and t.id=b.task_id
          where b.user_id=u and b.local_date=day and b.deleted_at is null and b.status='planned' and b.kind <> 'break'
            and b.ends_at_ms > now_ms and (t.id is null or (t.deleted_at is null and t.status in ('todo','in_progress')
              and public.task_day_bucket(t.do_on,t.due_at,day,zone) in ('today','loose')))
        union all
        select t.id::text, t.id, t.title, case when slot.bucket='loose' then 21 else 20 end, null
          from public.tasks t
          cross join lateral (select public.task_day_bucket(t.do_on,t.due_at,day,zone) as bucket) slot
          where t.user_id=u and t.deleted_at is null and t.status in ('todo','in_progress')
            and slot.bucket in ('today','loose')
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
