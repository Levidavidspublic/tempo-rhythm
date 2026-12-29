-- Owner comes from the approved flow session. Browser roles have no direct access.
-- Undo: insforge/undo/quiet.sql
create table public.quiet_times (
  user_id uuid primary key references auth.users(id) on delete cascade,
  version bigint not null default 1,
  edge time not null,
  rules jsonb not null check (jsonb_typeof(rules)='array' and jsonb_array_length(rules)<=366)
);
alter table public.quiet_times enable row level security;
revoke all on public.quiet_times from public, anon, authenticated;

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
     'morning',coalesce(bool_or(kind='morning'),false))
     from public.coach_outreach where user_id=u and held and sent_at is null
       and updated_at>=(a->>'start')::bigint and updated_at<(a->>'end')::bigint);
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
 if new.state='sent' and (public.quiet_overlap(new.user_id,new.sent_at,new.sent_at+1,channel)
      or public.quiet_overlap(new.user_id,new.due_at,new.due_at+1,channel)) then
   new.state:='waiting'; new.sent_at:=null; new.held:=true;
 end if;
 return new;
end $$;
create trigger quiet_hold before insert or update of sent_at on public.coach_outreach
 for each row execute function public.quiet_hold();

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
