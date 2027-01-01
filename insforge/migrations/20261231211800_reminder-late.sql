-- Late task reminders come as one notice. A reminder whose task is gone never leaves.
-- Undo: insforge/undo/reminder_late.sql

alter function public.reach_person_base(uuid,bigint) rename to reach_person_before_late;

-- When this reminder left in a late notice. A snooze moves due_at and sent_at, so neither can tell it afterwards.
alter table public.coach_outreach add column late_sent bigint[] not null default '{}';

create function public.reach_person_base(u uuid, now_ms bigint) returns jsonb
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
  yesterday bigint;
  used integer;
  evening_open boolean;
  sent uuid[] := '{}';
  late uuid[] := '{}';
  late_n integer := 0;
  bundle uuid;
  live boolean;
  room boolean;
begin
  insert into public.outreach_settings(user_id,created_at,updated_at) values(u,now_ms,now_ms) on conflict do nothing;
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
  yesterday := public.reach_ms((day-1)::timestamp at time zone zone);

  update public.coach_outreach o set held=o.state='waiting',
      state=case when o.state='snoozed' then 'opened' else o.state end,updated_at=now_ms
    where o.user_id=u and o.once_key like 'task:%' and o.state in ('waiting','snoozed')
      and not exists(select from public.tasks t where t.user_id=u and t.id=o.target_id
        and t.deleted_at is null and t.status in ('todo','in_progress'));

  for c in select * from public.coach_outreach where user_id=u and state='snoozed' and due_at <= now_ms order by due_at,id loop
    live := c.once_key not like 'task:%' or exists(
      select from public.tasks t where t.user_id=u and t.id=c.target_id
        and t.deleted_at is null and t.status in ('todo','in_progress'));
    -- A task snooze that found no place may still come the next day, but not days later.
    if not live or (case when c.once_key like 'task:%' then c.due_at < yesterday else c.sent_at < opens end) or (c.kind = 'start' and not exists(
        select from public.time_blocks x left join public.tasks t on t.user_id=u and t.id=x.task_id
        where x.user_id=u and x.id=split_part(c.once_key,':',2)::uuid
          and x.starts_at_ms=split_part(c.once_key,':',3)::bigint and x.deleted_at is null and x.status='planned'
          and (t.id is null or (t.deleted_at is null and t.status in ('todo','in_progress'))))) then
      update public.coach_outreach set state='opened',updated_at=now_ms where id=c.id;
    elsif c.once_key like 'task:%' and (c.due_at < now_ms - 3600000 or c.sent_at < opens or c.late_sent <> '{}') then
      -- Late, from an earlier day, or once part of a late notice: it needs a place in the day, below.
      continue;
    else
      update public.coach_outreach set state='sent',sent_at=now_ms,updated_at=now_ms where id=c.id;
      sent := sent || c.id;
    end if;
  end loop;

  select
      (select count(*) from public.coach_outreach
        where user_id=u and sent_at >= opens and sent_at < closes
          and not (once_key like 'task:%' and (due_at < sent_at - 3600000 or late_sent <> '{}')))
      + (select count(distinct moment) from public.coach_outreach o
        cross join lateral unnest(o.late_sent || case when o.late_sent <> '{}' or o.due_at < o.sent_at - 3600000 then o.sent_at end) moment
        where o.user_id=u and o.once_key like 'task:%' and moment >= opens and moment < closes)
    into used;
  evening_open := wall < day + s.evening_at + interval '3 hours'
    and not exists(select from public.coach_outreach where user_id=u and once_key='evening:'||day);

  late := late || coalesce((
    select array_agg(o.id order by o.due_at,o.id)
      from public.coach_outreach o
      where o.user_id=u and o.once_key like 'task:%' and o.state='waiting' and not o.held
        and o.due_at <= now_ms and o.due_at < now_ms - 3600000
        and exists(select from public.tasks t where t.user_id=u and t.id=o.target_id
          and t.deleted_at is null and t.status in ('todo','in_progress'))
  ), '{}');

  for m in
    select * from (
      select 1 as rank, 'morning' as kind, 'morning:'||day as once_key, null::uuid as block,
          public.reach_ms((day+s.morning_at) at time zone zone) as due_at
        where wall >= day+s.morning_at and wall < least(day+s.morning_at+interval '4 hours',day+s.evening_at)
      union all
      select 2, 'job', o.once_key, null, o.due_at from public.coach_outreach o
        where o.user_id=u and o.kind='job' and o.state='waiting' and not o.held and o.due_at <= now_ms
          and not (o.id = any(late))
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
    continue when used >= s.max_per_day - (case when m.kind in ('start','job') and evening_open and s.max_per_day > 1 then 1 else 0 end);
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

  select
      (select count(*) from public.coach_outreach
        where user_id=u and sent_at >= opens and sent_at < closes
          and not (once_key like 'task:%' and (due_at < sent_at - 3600000 or late_sent <> '{}')))
      + (select count(distinct moment) from public.coach_outreach o
        cross join lateral unnest(o.late_sent || case when o.late_sent <> '{}' or o.due_at < o.sent_at - 3600000 then o.sent_at end) moment
        where o.user_id=u and o.once_key like 'task:%' and moment >= opens and moment < closes)
    into used;
  room := used < s.max_per_day - (case when evening_open and s.max_per_day > 1 then 1 else 0 end);

  late := coalesce((
    select array_agg(o.id order by o.due_at,o.id)
      from public.coach_outreach o
      where o.user_id=u and o.once_key like 'task:%' and o.state in ('waiting','snoozed') and not o.held
        and o.due_at <= now_ms
        and (o.due_at < now_ms - 3600000 or (o.state='snoozed' and (o.sent_at < opens or o.late_sent <> '{}')))
        and exists(select from public.tasks t where t.user_id=u and t.id=o.target_id
          and t.deleted_at is null and t.status in ('todo','in_progress'))
  ), '{}');
  late_n := coalesce(cardinality(late),0);

  if late_n > 0 and room then
    if s.skips >= 2 and s.hold_next then
      update public.coach_outreach set held=true,updated_at=now_ms
        where id = any(late) and state='waiting';
      s.hold_next := false;
      update public.outreach_settings set hold_next=s.hold_next,updated_at=now_ms where user_id=u;
    else
      update public.coach_outreach set state='sent',sent_at=now_ms,held=false,updated_at=now_ms
        where id = any(late) and state in ('waiting','snoozed');
      late := coalesce((
        select array_agg(o.id order by o.due_at,o.id)
          from public.coach_outreach o
          where o.id = any(late) and o.state='sent' and o.sent_at is not null
      ), '{}');
      late_n := coalesce(cardinality(late),0);
      update public.coach_outreach set late_sent=late_sent||now_ms where id = any(late);
      if late_n = 1 then
        sent := sent || late[1];
      elsif late_n > 1 then
        bundle := late[1];
        sent := sent || bundle;
      end if;
      if late_n > 0 and s.skips >= 2 then
        s.hold_next := not s.hold_next;
        update public.outreach_settings set hold_next=s.hold_next,updated_at=now_ms where user_id=u;
      end if;
    end if;
  end if;

  return (select coalesce(jsonb_agg(
      case when bundle is not null and o.id=bundle then
        public.reach_item_json(o) || jsonb_build_object('userId',u,'body',late_n||' reminders waited',
          'waited',late_n,'targetId',null,'subscriptions',
          case when s.browser_on then (select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'endpoint',p.endpoint,'keys',p.keys)
            order by p.created_at,p.id),'[]') from public.push_subscriptions p where p.user_id=u and p.deleted_at is null)
          else '[]' end)
      else public.reach_item_json(o) || jsonb_build_object('userId',u,'subscriptions',
        case when s.browser_on then (select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'endpoint',p.endpoint,'keys',p.keys)
          order by p.created_at,p.id),'[]') from public.push_subscriptions p where p.user_id=u and p.deleted_at is null)
        else '[]' end)
      end order by array_position(sent,o.id)),'[]')
    from public.coach_outreach o where o.id = any(sent));
end $$;
revoke execute on function public.reach_person_base(uuid,bigint) from public, anon, authenticated;
revoke execute on function public.reach_person_before_late(uuid,bigint) from public, anon, authenticated;

alter function public.flow_reach(uuid,text,jsonb) rename to reach_before_late;

create function public.flow_reach(u uuid,op text,a jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare
  reply jsonb;
  task uuid;
begin
  if u is null then raise insufficient_privilege; end if;
  if op='here' then
    task := (a->>'taskId')::uuid;
    if task is null then return '{"error":"validation"}'; end if;
    if exists(select from public.tasks t where t.user_id=u and t.id=task
        and t.deleted_at is null and t.status in ('todo','in_progress'))
      then return '{"here":true}'; end if;
    return '{"here":false}';
  end if;
  reply := public.reach_before_late(u,op,a);
  if op='tick' and u='00000000-0000-0000-0000-000000000000' and reply ? 'sent' then
    return jsonb_set(reply,'{sent}',coalesce((select jsonb_agg(
        case when item ? 'waited' then item - 'previewDevice'
          when item->>'kind'='task' then item || jsonb_build_object('taskId',item->>'targetId')
          else item end order by n)
      from jsonb_array_elements(reply->'sent') with ordinality as x(item,n)),'[]'));
  end if;
  return reply;
exception when invalid_text_representation or numeric_value_out_of_range then return '{"error":"validation"}';
end $$;
revoke execute on function public.flow_reach(uuid,text,jsonb) from public, anon, authenticated;
