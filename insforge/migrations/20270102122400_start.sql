-- No answer history. Mutations of linked tasks and the sheet commit together.
create table public.start_answers (
  user_id uuid primary key references auth.users(id) on delete cascade,
  revision integer not null default 1,
  sheet jsonb not null check (jsonb_typeof(sheet)='object' and octet_length(sheet::text)<=262144),
  settings jsonb not null default '{}',
  -- Keep only the current effects written here, across draft saves and Undo.
  applied jsonb not null default '{}',
  task_id uuid,
  task_stamp bigint
);
alter table public.start_answers enable row level security;
revoke all on public.start_answers from public, anon, authenticated;

create function public.flow_start(u uuid, op text, a jsonb) returns jsonb
language plpgsql security invoker set search_path = pg_catalog, public as $$
declare
  saved public.start_answers;
  prior jsonb;
  reach_result jsonb;
  schedule public.outreach_settings;
  notifications boolean;
  answers jsonb := a->'sheet'->'answers';
  prefs jsonb := coalesce(a->'settings','{}');
  stamp bigint := floor(extract(epoch from clock_timestamp())*1000);
  linked uuid;
  changed bigint;
  items jsonb;
  existing jsonb := '{}';
  applied_now jsonb := '{}';
  quiet boolean := false;
begin
  perform 1 from public.account_gate g join auth.users p on p.id=g.user_id
    where g.user_id=u and g.approval_status='approved' and g.is_active is not false
      and g.deleted_at is null and p.email_verified for share of g;
  if not found then return '{"error":"forbidden"}'; end if;
  select * into saved from public.start_answers where user_id=u for update;
  select * into schedule from public.outreach_settings where user_id=u;
  select in_app_notifications into notifications from public.user_preferences
    where user_id=u and deleted_at is null;
  existing := jsonb_strip_nulls(jsonb_build_object(
    'quiet',case when schedule.quiet_from <> '22:00' or schedule.quiet_to <> '07:00'
      then to_char(schedule.quiet_from,'HH24:MI') || ' – ' || to_char(schedule.quiet_to,'HH24:MI') end,
    'first',case when notifications is false then 'No'
      when schedule.morning_at <> '08:30' or schedule.evening_at <> '20:30'
        or schedule.max_per_day <> 5 then 'Both' end));
  -- A matching Start write is reversible, not an imported preference. A later
  -- change outside Start wins. Forget ownership when the live values diverge.
  if saved.applied->'quiet' = existing->'quiet' then
    applied_now := applied_now || jsonb_build_object('quiet',existing->'quiet');
    existing := existing - 'quiet';
  end if;
  if saved.applied->'first' = jsonb_build_array(notifications,schedule.max_per_day) then
    applied_now := applied_now || jsonb_build_object('first',saved.applied->'first');
    existing := existing - 'first';
  end if;
  if op = 'save' then
    if coalesce(saved.revision,0)::text is distinct from a->>'revision' then return '{"error":"stale"}'; end if;
    prior := coalesce(saved.sheet->'answers','{}');
    -- An imported answer or a Skip must not replace a custom schedule with presets.
    if prefs ? 'REM-QUIETFROM' and existing ? 'quiet' and answers->>'quiet' is null then
      prefs := prefs || jsonb_build_object('REM-QUIETFROM',to_char(schedule.quiet_from,'HH24:MI'),
        'REM-QUIETTO',to_char(schedule.quiet_to,'HH24:MI'));
    end if;
    if prefs ? 'AI-FIRST-ON' and existing ? 'first' and
        (answers->>'first' is null or answers->>'first'=existing->>'first') then
      prefs := prefs || jsonb_build_object('AI-FIRST-ON',case when notifications is false then 'off' else 'on' end,
        'REM-MORNING',coalesce(to_char(schedule.morning_at,'HH24:MI'),'08:30'),
        'REM-EVENING',coalesce(to_char(schedule.evening_at,'HH24:MI'),'20:30'),
        'REM-MAX',coalesce(schedule.max_per_day,5));
    end if;
    if not exists(select from public.subscription_states where user_id=u and plan='max' and status='active') then
      prefs := prefs - 'ROOM-KIND' - 'CON-AGENTS';
    end if;
    if saved.user_id is null then
      insert into public.start_answers(user_id,sheet,settings) values (u,a->'sheet',prefs)
        on conflict do nothing returning * into saved;
      if not found then return '{"error":"stale"}'; end if;
    else
      update public.start_answers set sheet=a->'sheet',settings=prefs,revision=revision+1
        where user_id=u returning * into saved;
    end if;

    -- Do not overwrite any subsequent changes in the planner, even a tick.
    if answers->>'task' is distinct from prior->>'task' or
      (answers->>'task' is not null and answers->>'small' is distinct from prior->>'small') then
      if answers->>'small' in ('Yes','Smaller') then
        select jsonb_agg(jsonb_build_object('id',gen_random_uuid(),'text',value,'completed',false) order by n)
          into items from jsonb_array_elements_text(a->'steps') with ordinality t(value,n);
      end if;
      if saved.task_id is null then
        insert into public.tasks(user_id,title,status,priority,do_on,checklist,created_at,updated_at)
          values(u,answers->>'task','todo','medium',(a->>'day')::date,items,stamp,stamp)
          returning id,updated_at into linked,changed;
      else
        update public.tasks set title=coalesce(answers->>'task',title),checklist=items,
          deleted_at=case when answers->>'task' is null then stamp end,updated_at=greatest(stamp,updated_at+1)
          where user_id=u and id=saved.task_id and updated_at=saved.task_stamp and deleted_at is null and status='todo'
          returning id,updated_at into linked,changed;
        if not found then raise exception using errcode='P0002'; end if;
      end if;
      update public.start_answers set task_id=case when answers->>'task' is not null then linked end,task_stamp=changed
        where user_id=u returning * into saved;
    end if;
    if answers->'tone' is distinct from prior->'tone' and prefs ? 'AI-ALL-TONE'
      and (prior ? 'tone' or not exists(select from public.coach_settings where user_id=u and deleted_at is null)) then
      insert into public.coach_settings(user_id,dial,created_at,updated_at)
        values(u,(prefs->>'AI-ALL-TONE')::smallint,stamp,stamp)
        on conflict(user_id) where deleted_at is null do update set dial=excluded.dial,updated_at=stamp;
    end if;
    if answers->'name' is distinct from prior->'name' and prefs ? 'ME-NAME'
      and (prior ? 'name' or not exists(select from public.profiles where user_id=u and nullif(name,'') is not null)) then
      update public.profiles set name=nullif(prefs->>'ME-NAME',''),updated_at=stamp where user_id=u;
    end if;
    if answers->'quiet' is distinct from prior->'quiet' and prefs ? 'REM-QUIETFROM'
      and (not existing ? 'quiet' or (answers->>'quiet' is not null and answers->>'quiet' <> existing->>'quiet')) then
      reach_result := public.flow_reach(u,'settings',jsonb_build_object('change',jsonb_build_object(
        'quietFrom',prefs->>'REM-QUIETFROM','quietTo',prefs->>'REM-QUIETTO')));
      if reach_result ? 'error' then raise exception using errcode='P1001'; end if;
      applied_now := applied_now || jsonb_build_object('quiet',answers->>'quiet');
    end if;
    -- Reach cannot enforce one window alone. Never enable extra messages.
    if answers->'first' is distinct from prior->'first' and prefs ? 'AI-FIRST-ON'
      and (not existing ? 'first' or (answers->>'first' is not null and answers->>'first' <> existing->>'first')) then
      reach_result := public.flow_reach(u,'settings',jsonb_build_object('change',jsonb_build_object(
        'maxPerDay',prefs->'REM-MAX')));
      if reach_result ? 'error' then raise exception using errcode='P1001'; end if;
      insert into public.user_preferences(user_id,in_app_notifications) values(u,answers->>'first' is not distinct from 'Both')
        on conflict(user_id) where deleted_at is null do update set in_app_notifications=excluded.in_app_notifications,updated_at=stamp;
      applied_now := applied_now || jsonb_build_object('first',
        jsonb_build_array(answers->>'first' is not distinct from 'Both',prefs->'REM-MAX'));
    end if;
    if saved.applied <> applied_now then
      update public.start_answers set applied=applied_now where user_id=u;
    end if;
  elsif op = 'read' then
    if a ? 'day' then
      quiet := exists(select from public.day_plans where user_id=u and local_date=(a->>'day')::date and mode='small' and deleted_at is null)
        or exists(select from public.time_blocks where user_id=u and status='planned' and deleted_at is null
          and stamp between starts_at_ms and ends_at_ms)
        or exists(select from public.coach_settings where user_id=u and deleted_at is null and panic_until>stamp)
        or exists(select from public.outreach_settings where user_id=u and
          (paused_until>stamp or public.reach_quiet((clock_timestamp() at time zone timezone)::time,quiet_from,quiet_to)));
    end if;
    existing := existing || jsonb_strip_nulls(jsonb_build_object(
      'name',(select nullif(name,'') from public.profiles where user_id=u),
      'tone',(select case when dial<4 then 'Gentle' when dial>6 then 'Direct' else 'Like a friend' end
        from public.coach_settings where user_id=u and deleted_at is null)));
  else return '{"error":"validation"}';
  end if;
  return jsonb_build_object('revision',coalesce(saved.revision,0),'sheet',saved.sheet,'taskId',saved.task_id,'existing',existing,'quiet',quiet);
-- Raising first rolls back the sheet, revision and any linked effects together.
exception
  when sqlstate 'P1001' then return reach_result;
  when no_data_found then return '{"error":"conflict"}';
end $$;
revoke all on function public.flow_start(uuid,text,jsonb) from public, anon, authenticated;
