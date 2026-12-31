-- Only a time that really comes can shorten a late medicine notice or hold back a repeat.
-- Undo: insforge/undo/medtimes_next.sql. CREATE OR REPLACE keeps the owner and the grants.
create or replace function public.flow_medtimes(u uuid, op text, a jsonb) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare
  -- The longest a notice may come after its time. This is the one place for it.
  late constant interval:='2 hours';
  -- Two notices for one medicine are at least this far apart.
  apart constant interval:='10 minutes';
  same uuid[];
  next_due timestamptz;
  m public.medtimes;
  last_entry public.medtimes_log;
  moment timestamptz;
  occurrence date;
  previous_due timestamptz;
  wall timestamp;
  due timestamptz;
  gap boolean;
  can_ring boolean;
  can_log boolean;
  can_delay boolean;
  result jsonb:='[]';
  next_state text;
begin
  perform 1 from public.account_gate g join auth.users person on person.id=g.user_id
    where g.user_id=u and g.approval_status='approved' and g.is_active is not false
      and g.deleted_at is null and person.email_verified for share of g;
  if not found then return '{"error":"approval"}'; end if;
  if op='add' then
    if not exists(select from pg_timezone_names where name=a->>'zone')
      or (a->>'time') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then return '{"error":"validation"}'; end if;
    insert into public.medtimes(user_id,label,zone,at_time,background)
      values(u,a->>'name',a->>'zone',(a->>'time')::time,coalesce((a->>'background')::boolean,false)) on conflict do nothing;
    if not found then return '{"error":"conflict"}'; end if;
    return '{}';
  elsif op='history' then
    moment:=clock_timestamp();
    -- A closed browser may leave no log at all. Fill only active, elapsed
    -- dates with no decision. A claim alone is never confirmation.
    return (with schedules as (
      select * from public.medtimes where user_id=u
    ), entries as (
      select slot,day,state,stamp,revision from public.medtimes_log
        where user_id=u and state<>'seen'
      union all
      select s.id,d::date,'unsure',scheduled,0
      from schedules s
      cross join lateral generate_series((s.starts at time zone s.zone)::date::timestamp,
        (moment at time zone s.zone)::date::timestamp,interval '1 day') days(d)
      cross join lateral (select (d::date+s.at_time) at time zone s.zone as scheduled) t
      where scheduled between s.starts and moment and not scheduled <@ s.pauses
        and not exists(select from public.medtimes_log l where l.user_id=u and l.slot=s.id
          and l.day=d::date and l.state not in ('seen','later'))
    )
    select jsonb_build_object('history',coalesce(jsonb_agg(jsonb_build_object(
      'name',s.label,'time',to_char(s.at_time,'HH24:MI'),'zone',s.zone,'day',l.day,
      'state',l.state,'stamp',l.stamp,'inferred',l.revision=0) order by l.stamp desc,l.revision desc),'[]'))
      from entries l join schedules s on s.id=l.slot);
  elsif op not in ('today','pause','resume','mark','claim') then
    return '{"error":"validation"}';
  end if;

  -- Two times of one medicine are claimed one after the other, never side by side.
  if op='claim' then
    perform 1 from public.medtimes where user_id=u order by at_time,id for update;
  end if;
  -- Serialize readers with decisions. Check the clock AFTER waiting for the lock.
  for m in select * from public.medtimes where user_id=u
    and (op='today' or id=(a->>'id')::uuid) order by at_time,id for update
  loop
    if op<>'today' and m.revision is distinct from (a->>'revision')::int then
      return '{"error":"stale"}';
    end if;
    moment:=clock_timestamp();
    if op in ('pause','resume') then
      update public.medtimes set paused=op='pause',revision=revision+1,
        pauses=case when op='pause' then pauses+tstzmultirange(tstzrange(moment,null))
          else pauses-tstzmultirange(tstzrange(moment,null)) end where user_id=u and id=m.id;
      return '{}';
    end if;
    occurrence:=(moment at time zone m.zone)::date;
    -- Compare scheduled instants, not a 24-hour duration across DST.
    previous_due:=((occurrence-1)+m.at_time) at time zone m.zone;
    if moment < ((occurrence+m.at_time) at time zone m.zone)
      and previous_due>=m.starts and not previous_due <@ m.pauses
      and coalesce((select state from public.medtimes_log where user_id=u and slot=m.id
        and day=occurrence-1 order by revision desc limit 1),'unsure') not in ('taken','skipped')
    then occurrence:=occurrence-1; end if;
    wall:=occurrence+m.at_time;
    -- PostgreSQL resolves a repeated hour to one instant. Never move a skipped
    -- wall minute into another slot on the spring transition.
    due:=wall at time zone m.zone;
    gap:=(due at time zone m.zone)<>wall;
    select * into last_entry from public.medtimes_log
      where user_id=u and slot=m.id and day=occurrence order by revision desc limit 1;
    -- One medicine can have several times, also in different zones. Its name joins them,
    -- read as the unique index reads it. Only a time that really comes counts: not a paused one, not one before
    -- its start or inside a pause, and not one that the change of the clock takes out of that day.
    select array_agg(n.id) into same from public.medtimes n where n.user_id=u
      and lower(regexp_replace(normalize(n.label,NFKC),'[[:space:][:cntrl:]]','','g'))
        =lower(regexp_replace(normalize(m.label,NFKC),'[[:space:][:cntrl:]]','','g'));
    select min(t.at) into next_due from public.medtimes n
      cross join generate_series(0,2) k
      cross join lateral (select (due at time zone n.zone)::date+k+n.at_time as wall) w
      cross join lateral (select w.wall at time zone n.zone as at) t
      where n.user_id=u and n.id=any(same) and not n.paused and t.at>due
        and t.at>=n.starts and not t.at <@ n.pauses and (t.at at time zone n.zone)=w.wall;
    if last_entry.state='later' then due:=last_entry.stamp+interval '10 minutes'; end if;
    can_ring:=not m.paused and not gap and due>=m.starts and not due <@ m.pauses and moment>=due
      -- A late notice stays in the first half of the way to the next time.
      and (moment<due+interval '1 minute' or (m.background and a @> '{"catchUp":true}'
        and moment<due+least(late,(next_due-due)/2)))
      -- A repeat makes room for the next time when that is near or already here.
      and (last_entry.state is null or (last_entry.state='later' and due+apart<=next_due))
      and not exists(select from public.medtimes_log l where l.user_id=u and l.slot=any(same)
        and l.state='seen' and l.stamp>moment-apart);
    can_log:=not m.paused and not gap and (moment>=due or last_entry.state is not null)
      and ((due>=m.starts and not due <@ m.pauses) or last_entry.state is not null);
    can_delay:=((moment+interval '10 minutes') at time zone m.zone)::date=occurrence
      and not exists(select from public.medtimes_log where user_id=u and slot=m.id
        and day=occurrence and state='taken');
    if op='today' then
      result:=result||jsonb_build_object('id',m.id,'name',m.label,'time',to_char(m.at_time,'HH24:MI'),
        'zone',m.zone,'day',occurrence,'revision',m.revision,'paused',m.paused,'ring',can_ring,'background',m.background,
        'log',can_log,'delay',can_delay,'state',coalesce(last_entry.state,case when gap or (due between m.starts and moment and not due <@ m.pauses) then 'unsure'
          when due<m.starts or due <@ m.pauses then 'tomorrow' else 'planned' end));
      continue;
    end if;
    if occurrence::text is distinct from a->>'day' or not can_log then return '{"error":"stale"}'; end if;
    if op='claim' then
      if not can_ring then return '{"error":"stale"}'; end if;
      next_state:='seen';
    else
      next_state:=a->>'state';
      if next_state is null or next_state not in ('taken','later','skipped','unsure')
        or (last_entry.state in ('taken','skipped') and next_state<>'unsure')
        or (next_state='later' and not can_delay)
        then return '{"error":"validation"}'; end if;
    end if;
    update public.medtimes set revision=revision+1 where id=m.id and user_id=u;
    insert into public.medtimes_log values(u,m.id,occurrence,m.revision+1,next_state,moment);
    return jsonb_build_object('claimed',op='claim');
  end loop;
  if op='today' then return jsonb_build_object('slots',result); end if;
  return '{"error":"missing"}';
end $$;
