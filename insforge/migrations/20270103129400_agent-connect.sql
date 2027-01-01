-- Undo with insforge/undo/agent_connect.sql. Only the server invokes this function.
create table public.agent_keys (
  id uuid primary key default gen_random_uuid(),
  link uuid not null references public.agent_links on delete cascade,
  name text not null,
  created timestamptz not null default clock_timestamp(),
  seen timestamptz,
  digest text unique not null,
  rights text[] not null,
  address text,
  withdrawn boolean not null default false
);
create index on public.agent_keys(link);
create table public.agent_events (
  key_id uuid references public.agent_keys on delete cascade,
  outgoing boolean,
  event uuid,
  finished boolean not null default false,
  started timestamptz not null default clock_timestamp(),
  primary key(key_id,outgoing,event)
);
alter table public.agent_keys enable row level security;
alter table public.agent_events enable row level security;
revoke all on public.agent_keys, public.agent_events from public,anon,authenticated;

create function public.agent_connect(u uuid,h text,op text,a jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare
  l public.agent_links;
  k public.agent_keys;
  grants text[];
  requested text[];
  event_id uuid := (a->>'event')::uuid;
  answer jsonb;
begin
  if u is not null then
    if h is not null or not public.connect_allowed(u) then return '{"status":403}'; end if;
    select * into l from public.agent_links where user_id=u and id=(a->>'link')::uuid for update;
    if not found then return '{"status":404}'; end if;
    if op='withdraw' then
      update public.agent_keys set withdrawn=true where link=l.id and id=(a->>'key')::uuid;
      if not found then return '{"status":404}'; end if;
      return '{}';
    end if;
    if op='list' then
      return jsonb_build_object('keys',coalesce((select jsonb_agg(
        to_jsonb(t)-'digest'-'link' order by t.created desc) from public.agent_keys t where link=l.id),'[]'),
        'enabled',public.ways_agent_access(u));
    end if;
  else
    select * into l from public.agent_links where id=(select link from public.agent_keys where digest=h)
      for update;
    if not found or not public.connect_allowed(l.user_id) then return '{"status":401}'; end if;
  end if;
  if l.stopped or l.expires<=clock_timestamp() then return '{"status":401}'; end if;
  if not public.ways_agent_access(l.user_id) then return '{"status":403}'; end if;
  grants:=l.rights || coalesce((select p.grants from public.ways_pages p where p.link=l.id),'{}');
  if u is not null then
    if op='make' then
      requested:=array(select jsonb_array_elements_text(a->'rights'));
      if not requested <@ grants then return '{"status":403}'; end if;
      insert into public.agent_keys(link,name,digest,rights,address)
        values(l.id,a->>'name',a->>'digest',requested,a->>'address') returning * into k;
      return jsonb_build_object('id',k.id);
    end if;
    select * into k from public.agent_keys where link=l.id and id=(a->>'key')::uuid and not withdrawn;
    if not found or k.address is null then return '{"status":404}'; end if;
    -- Wake only for an outstanding assignment or reply. No task text leaves here.
    if not exists(select from public.agent_letters e where e.link=l.id and e.id=event_id
      and e.kind in ('send','reply') and not exists(select from public.agent_letters n
        where n.link=l.id and n.job=e.job and (n.sent,n.id)>(e.sent,e.id))) then
      return '{"status":409}';
    end if;
    if op='claim' then
      insert into public.agent_events(key_id,outgoing,event) values(k.id,true,event_id)
        on conflict(key_id,outgoing,event) do update set started=clock_timestamp()
        where not agent_events.finished and agent_events.started<clock_timestamp()-interval '30 seconds';
      if not found then return '{"status":409}'; end if;
    elsif op='finish' then
      update public.agent_events set finished=true where key_id=k.id and outgoing and event=event_id;
      return '{}';
    elsif op<>'active' then return '{"status":400}'; end if;
    return jsonb_build_object('address',k.address,'digest',k.digest);
  end if;

  select * into k from public.agent_keys where link=l.id and digest=h and not withdrawn;
  if not found then return '{"status":401}'; end if;
  if not k.rights <@ grants then return '{"status":403}'; end if;
  if op='auth' then return jsonb_build_object('rights',k.rights); end if;
  if op not in ('inbox','taken','working','asks','done') and not op=any(k.rights)
    then return '{"status":403}'; end if;
  -- Receipt and effect commit together under the same lock as withdrawal.
  if event_id is not null and exists(select from public.agent_events
    where key_id=k.id and not outgoing and event=event_id) then return '{"status":409}'; end if;
  answer:=public.ways_link(null,l.digest,op,a-'event');
  if answer ? 'status' then return answer; end if;
  update public.agent_keys set seen=clock_timestamp() where id=k.id;
  if event_id is not null then
    insert into public.agent_events(key_id,outgoing,event,finished) values(k.id,false,event_id,true);
  end if;
  return answer;
end $$;
revoke all on function public.agent_connect(uuid,text,text,jsonb) from public,anon,authenticated;
