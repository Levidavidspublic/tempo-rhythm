-- Optional agent-link adapter (inreview/k-connections). Never select letter words.
create table public.ai_ways (
 user_id uuid primary key references auth.users(id) on delete cascade,
 version int not null default 0,
 company text check(company in ('anthropic','openai','google','xai','other')),
 way text check(way in ('key','message')),
 wake text not null default 'none' check(wake in ('none','webhook','claude')),
 link uuid, sealed text, since timestamptz not null default now(),
 check ((wake='none' and sealed is null and link is null) or
        (wake<>'none' and way='message' and sealed is not null and link is not null))
);
create table public.ai_calls (
 user_id uuid references auth.users(id) on delete cascade,
 job uuid, link uuid not null, attempt int not null check(attempt between 1 and 3),
 started timestamptz not null default clock_timestamp(),
 state text not null default 'calling' check(state in ('calling','called','failed')),
 primary key(user_id,job,attempt)
);
create index ai_calls_day on public.ai_calls(user_id,started);
alter table public.ai_ways enable row level security;
alter table public.ai_calls enable row level security;
revoke all on public.ai_ways,public.ai_calls from public,anon,authenticated;

-- Plans owns the grant. Missing or downgraded access pauses delivery, never deletion.
create function public.ways_agent_access(person uuid) returns boolean
language plpgsql stable security invoker set search_path=pg_catalog,pg_temp as $$
begin
 if to_regclass('public.account_preferences') is null then return false; end if;
 return exists(select from public.account_preferences where user_id=person and tier=50);
end $$;
revoke all on function public.ways_agent_access(uuid) from public,anon,authenticated;

create function public.part_ways(u uuid, op text, a jsonb) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare
 p public.ai_ways;
 links jsonb := '[]';
 available boolean := to_regclass('public.agent_links') is not null and to_regclass('public.agent_letters') is not null;
 c public.ai_calls;
 status text;
begin
 if op='claim' then
   if not available then return '{}'; end if;
   -- Row lock serialises the per-person budget. A lost response counts as an attempt.
   select w.* into p from public.ai_ways w
    join public.agent_links l on l.id=w.link and l.user_id=w.user_id
    join public.agent_letters e on e.link=l.id and e.kind='send' and e.sent>=w.since
    left join lateral (select * from public.ai_calls x where x.user_id=w.user_id and x.job=e.job
      order by attempt desc limit 1) last_call on true
    where w.wake<>'none' and (w.wake<>'claude' or a->>'claude'='true')
      and not l.stopped and l.expires>now() and public.connect_allowed(w.user_id)
      and public.ways_agent_access(w.user_id)
      and (l.polled is null or l.polled<e.sent) and e.job is not null
      and not exists(select from public.agent_letters t where t.link=l.id and t.job=e.job and t.kind in ('taken','working','asks','done'))
      and (last_call.attempt is null or (last_call.state<>'called' and last_call.attempt<3
        and last_call.started<=now()-case last_call.attempt when 1 then interval '1 minute' else interval '5 minutes' end))
      and (select count(*) from public.ai_calls d where d.user_id=w.user_id and d.started>=now()-interval '24 hours')<20
    order by e.sent limit 1 for update of w skip locked;
   if not found then return '{}'; end if;
   -- Recheck after the lock, including the budget and concurrent attempts.
   if (select count(*) from public.ai_calls where user_id=p.user_id and started>=now()-interval '24 hours')>=20 then return '{}'; end if;
   insert into public.ai_calls(user_id,job,link,attempt)
    select p.user_id,e.job,p.link,coalesce(x.attempt,0)+1
    from public.agent_links l join public.agent_letters e on e.link=l.id
    left join lateral (select * from public.ai_calls d where d.user_id=p.user_id and d.job=e.job
      order by attempt desc limit 1) x on true
    where l.id=p.link and l.user_id=p.user_id and not l.stopped and l.expires>now()
      and e.kind='send' and e.sent>=p.since and e.job is not null and (l.polled is null or l.polled<e.sent)
      and not exists(select from public.agent_letters t where t.link=l.id and t.job=e.job and t.kind in ('taken','working','asks','done'))
      and (x.attempt is null or (x.state<>'called' and x.attempt<3 and x.started<=now()-
        case x.attempt when 1 then interval '1 minute' else interval '5 minutes' end))
    order by e.sent limit 1 returning * into c;
   if not found then return '{}'; end if;
   return jsonb_build_object('owner',p.user_id,'link',p.link,'sealed',p.sealed,'wake',p.wake,'job',c.job,'attempt',c.attempt);
 end if;
 if not public.connect_allowed(u) or exists(select from public.account_gate where user_id=u and legacy_convex_id like 'agent:%') then return '{"error":"approval"}'; end if;
 if op='finish' then
   update public.ai_calls set state=case when a->>'ok'='true' then 'called' else 'failed' end
    where user_id=u and job=(a->>'job')::uuid and attempt=(a->>'attempt')::int and state='calling';
   return '{}';
 end if;
 if available then
   select coalesce(jsonb_agg(jsonb_build_object('id',id,'program',program,'expires',expires) order by expires),'[]')
    into links from public.agent_links where user_id=u and not stopped and expires>now();
 end if;
 if op in ('save','clear') then
   insert into public.ai_ways(user_id) values(u) on conflict do nothing;
   select * into p from public.ai_ways where user_id=u for update;
   if p.version is distinct from (a->>'version')::int then return '{"error":"stale"}'; end if;
   if op='clear' then a:='{}'; end if;
   if a->>'wake'<>'none' and not public.ways_agent_access(u) then return '{"error":"plan"}'; end if;
   if a->>'wake'<>'none' and not exists(select from jsonb_array_elements(links) v
       where v->>'id'=a->>'link' and (a->>'wake'<>'claude' or (v->>'program'='Claude' and a->>'company'='anthropic'))
       and (v->>'program'<>'Claude' or a->>'wake'='claude')) then return '{"error":"validation"}'; end if;
   update public.ai_ways set version=version+1,company=a->>'company',way=a->>'way',
    wake=coalesce(a->>'wake','none'),link=(a->>'link')::uuid,sealed=a->>'sealed',since=clock_timestamp()
    where user_id=u;
 elsif op<>'read' then return '{"error":"validation"}'; end if;
 select * into p from public.ai_ways where user_id=u;
 if p.link is not null and available then
   select * into c from public.ai_calls where user_id=u and link=p.link and started>=p.since order by started desc limit 1;
   select case when stopped or expires<=now() then 'stopped' when polled>=c.started then 'seen'
      when c.state='failed' and c.attempt=3 then 'exhausted' else c.state end into status
    from public.agent_links where user_id=u and id=p.link;
 end if;
 return jsonb_build_object('version',coalesce(p.version,0),'company',p.company,'way',p.way,
   'wake',coalesce(p.wake,'none'),'link',p.link,'status',status,'links',links,'available',available,'agentAccess',public.ways_agent_access(u));
end $$;
revoke all on function public.part_ways(uuid,text,jsonb) from public,anon,authenticated;
