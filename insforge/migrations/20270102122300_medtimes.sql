-- Only the session-checked server calls this. Each time has a permanent identity,
-- including while paused. A date is a civil date in the original zone.
create table public.medtimes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  label text not null check(length(btrim(label)) between 1 and 100),
  zone text not null,
  at_time time not null,
  starts timestamptz not null default clock_timestamp(),
  background boolean not null default false,
  pauses tstzmultirange not null default '{}',
  paused boolean not null default false,
  revision integer not null default 1,
  unique(user_id,id)
);
create unique index medtimes_once on public.medtimes
  (user_id,lower(regexp_replace(normalize(label,NFKC),'[[:space:][:cntrl:]]','','g')),at_time);

create table public.medtimes_log (
  user_id uuid not null references auth.users on delete cascade,
  slot uuid not null,
  day date not null,
  revision integer not null,
  state text not null check(state in ('seen','taken','later','skipped','unsure')),
  stamp timestamptz not null,
  primary key(user_id,slot,day,revision),
  foreign key(user_id,slot) references public.medtimes(user_id,id) on delete cascade
);
alter table public.medtimes enable row level security;
alter table public.medtimes_log enable row level security;
revoke all on public.medtimes,public.medtimes_log from public,anon,authenticated;

create function public.flow_medtimes(u uuid, op text, a jsonb) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare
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
    if last_entry.state='later' then due:=last_entry.stamp+interval '10 minutes'; end if;
    can_ring:=not m.paused and not gap and due>=m.starts and not due <@ m.pauses and moment>=due
      and moment<due+interval '1 minute' and (last_entry.state is null or last_entry.state='later');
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
revoke all on function public.flow_medtimes(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.flow_medtimes(uuid,text,jsonb) to project_admin;

-- The existing private minute tick and the open page compete for the same
-- occurrence. Return only one subscribed browser and an opaque replacement tag.
create function public.medtimes_tick() returns jsonb
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare
  target record;
  item jsonb;
  sent jsonb:='[]';
begin
  for target in
    select s.user_id,p.id,p.endpoint,p.keys from public.outreach_settings s
      join lateral (select * from public.push_subscriptions b
        where b.user_id=s.user_id and b.deleted_at is null order by b.created_at desc,b.id limit 1) p on true
      where s.browser_on and s.timezone is not null and coalesce(s.paused_until,0)<=public.access_ms()
        and not public.reach_quiet((clock_timestamp() at time zone s.timezone)::time,s.quiet_from,s.quiet_to)
        and exists(select from public.medtimes m where m.user_id=s.user_id and m.background and not m.paused)
      order by s.user_id
  loop
    for item in select value from jsonb_array_elements(public.flow_medtimes(target.user_id,'today','{}')->'slots')
    loop
      if (item->>'background')::boolean and (item->>'ring')::boolean
          and public.flow_medtimes(target.user_id,'claim',item)->>'claimed'='true' then
        sent:=sent||jsonb_build_object('id',item->'id','target',to_jsonb(target)-'user_id');
      end if;
    end loop;
  end loop;
  return jsonb_build_object('sent',sent);
end $$;
revoke all on function public.medtimes_tick() from public,anon,authenticated;
grant execute on function public.medtimes_tick() to project_admin;
