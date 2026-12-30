-- Owner comes from the approved flow session. Browser roles have no direct access.
-- Undo: insforge/undo/20261231211000_quiet.sql
create table public.quiet_times (
  user_id uuid primary key references auth.users(id) on delete cascade,
  version bigint not null default 1,
  edge time not null,
  rules jsonb not null check (jsonb_typeof(rules)='array' and jsonb_array_length(rules)<=366)
);
alter table public.quiet_times enable row level security;
revoke all on public.quiet_times from public, anon, authenticated;

-- Separate a quiet hold from the coach's own pacing. Keep the time for the return list.
alter table public.coach_outreach add column quiet_at bigint;

-- Half-open interval. Only expand weeks that can touch the requested span.
create function public.quiet_overlap(u uuid, lo bigint, hi bigint, channel text)
returns boolean language sql stable set search_path=pg_catalog,pg_temp as $$
 select exists (
   select from public.quiet_times q cross join lateral jsonb_array_elements(q.rules) r
   cross join lateral (select (r->>'start')::timestamp as first_at,
     (r->>'end')::timestamp as last_at, r->>'zone' as zone) z
   cross join lateral generate_series(
     case when (r->>'weekly')::boolean then greatest(0,
       ((to_timestamp(lo/1000.0) at time zone z.zone)::date-z.first_at::date)/7-1) else 0 end,
     case when (r->>'weekly')::boolean then
       ((to_timestamp(hi/1000.0) at time zone z.zone)::date-z.first_at::date)/7 else 0 end
   ) w(n)
   where q.user_id=u and (channel='plan' or r->'quiet' ? channel)
     and ((case when channel='plan' and r->>'stop'<>''
       then z.first_at::date+(r->>'stop')::time else z.first_at end
       + w.n*interval '7 days') at time zone z.zone) < to_timestamp(hi/1000.0)
     and ((z.last_at + w.n*interval '7 days') at time zone z.zone) > to_timestamp(lo/1000.0)
 )
$$;

create function public.flow_quiet(u uuid,op text,a jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare q public.quiet_times; s jsonb:=a->'settings'; stamp bigint:=public.reach_ms(clock_timestamp());
begin
 if a->>'owner' is distinct from u::text then return '{"error":"forbidden"}'; end if;
 if op='quiet_summary' then
   return (select jsonb_build_object('messages',count(*) filter(where kind<>'morning'),
     'morning',coalesce(bool_or(kind='morning'),false),
     'words',(array_agg(body order by quiet_at,id) filter(where kind='job'))[1:3])
     from public.coach_outreach where user_id=u
       and quiet_at>=(a->>'start')::bigint and quiet_at<(a->>'end')::bigint);
 end if;
 if op='quiet_save' then
   insert into public.quiet_times(user_id,edge,rules,version)
     select u,(s->>'edge')::time,s->'rules',1 where (s->>'version')::bigint=0
     on conflict do nothing returning * into q;
   if not found then
     update public.quiet_times set edge=(s->>'edge')::time,rules=s->'rules',version=version+1
       where user_id=u and version=(s->>'version')::bigint returning * into q;
     if not found then return '{"error":"stale"}'; end if;
   end if;
   update public.flow_proposals set status='rejected',updated_at=stamp
     where user_id=u and status='pending' and kind='block' and from_id like 'today:%'
       and public.quiet_overlap(u,(payload->>'startsAtMs')::bigint,(payload->>'endsAtMs')::bigint,'plan');
 elsif op='quiet_read' then
   select * into q from public.quiet_times where user_id=u;
 else return '{"error":"validation"}'; end if;
 return jsonb_build_object('edge',coalesce(to_char(q.edge,'HH24:MI'),'00:00'),
   'rules',coalesce(q.rules,'[]'),'version',coalesce(q.version,0));
end $$;

-- Existing tick skips held rows, including on reconnect. Keep the once key.
create function public.quiet_hold() returns trigger language plpgsql set search_path=pg_catalog,pg_temp as $$
declare channel text:=case when new.kind='morning' then 'Morning message' else 'Reminders' end;
begin
 if tg_op='UPDATE' and old.held and old.quiet_at is not null and not new.held then return new; end if;
 if new.state<>'sent' then return new; end if;
 if public.quiet_overlap(new.user_id,new.sent_at,new.sent_at+1,channel) then
   new.quiet_at:=new.sent_at;
 elsif public.quiet_overlap(new.user_id,new.due_at,new.due_at+1,channel) then
   new.quiet_at:=new.due_at;
 else return new;
 end if;
 new.state:='waiting'; new.sent_at:=null; new.held:=true;
 return new;
end $$;
create trigger quiet_hold before insert or update of sent_at on public.coach_outreach
 for each row execute function public.quiet_hold();

-- The normal scheduler still owns pushes and its daily limits. Restore quiet
-- messages to the inbox only, under its per-person lock and pause settings.
alter function public.reach_person(uuid,bigint) rename to reach_before_quiet;
create function public.reach_person(u uuid, now_ms bigint) returns jsonb
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare sent jsonb:=public.reach_before_quiet(u,now_ms);
begin
 update public.coach_outreach o set state='sent',held=false,sent_at=now_ms,updated_at=now_ms
 from public.outreach_settings s left join public.user_preferences p
   on p.user_id=s.user_id and p.deleted_at is null
 where o.user_id=u and s.user_id=u and o.held and o.state='waiting' and o.quiet_at is not null
   and coalesce(s.paused_until,0)<=now_ms and p.in_app_notifications is not false
   and not public.reach_quiet((to_timestamp(now_ms/1000.0) at time zone coalesce(s.timezone,p.time_zone))::time,
     s.quiet_from,s.quiet_to)
   and not public.quiet_overlap(u,now_ms,now_ms+1,case when o.kind='morning' then 'Morning message' else 'Reminders' end)
   and exists(select from public.outreach_settings where user_id=u for update skip locked);
 -- Snoozed rows enter the scheduler's output even when a trigger held them.
 return (select coalesce(jsonb_agg(item),'[]') from jsonb_array_elements(sent) item where item->>'state'<>'waiting');
end $$;
revoke execute on function public.reach_person(uuid,bigint) from public, anon, authenticated;

-- Guard both generation and acceptance of a card whose time was edited.
create function public.quiet_plan() returns trigger language plpgsql set search_path=pg_catalog,pg_temp as $$
begin
 if new.kind='block' and new.from_id like 'today:%' and new.status in ('pending','accepted')
   and (public.quiet_overlap(new.user_id,(new.payload->>'startsAtMs')::bigint,
     (new.payload->>'endsAtMs')::bigint,'plan') or
     (new.status='pending' and public.quiet_overlap(new.user_id,new.created_at,new.created_at+1,'Suggestions'))) then
   if new.status='accepted' then raise invalid_parameter_value; end if;
   new.status:='rejected';
 end if;
 return new;
end $$;
create trigger quiet_plan before insert or update of status on public.flow_proposals
 for each row execute function public.quiet_plan();
revoke execute on function public.flow_quiet(uuid,text,jsonb), public.quiet_overlap(uuid,bigint,bigint,text),
 public.quiet_hold(), public.quiet_plan() from public, anon, authenticated;

-- Adjust the local wall clock before taking the date, including on DST days.
-- List and write validation share this assignment. Keep the existing function grants.
do $$
declare src text := pg_get_functiondef('public.flow_habits(uuid,text,jsonb)'::regprocedure);
  before_day text := $old$d := (statement_timestamp() at time zone zone)::date;$old$;
begin
  if strpos(src,before_day)=0 then raise exception 'Unexpected habit day calculation'; end if;
  execute replace(src,before_day,$new$d := ((statement_timestamp() at time zone zone) -
    coalesce((select edge - time '00:00' from public.quiet_times where user_id=u), interval '0'))::date;$new$);
end $$;
