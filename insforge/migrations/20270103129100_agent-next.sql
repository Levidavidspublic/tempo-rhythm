-- The one next thing from a person's agents. Undo: insforge/undo/agent_next.sql
-- The jobs, letters, cards and results stay where they are and are only read here.
-- Saved here: what the person put off or has seen, and what was already announced.
create table public.agent_next_marks (
  user_id uuid not null references auth.users(id) on delete cascade,
  key text not null check (length(key) between 1 and 200),
  later bigint,
  seen bigint,
  noticed bigint,
  primary key (user_id, key)
);
-- News from before "upto" was read, or was there before this person first looked.
create table public.agent_next_days (
  user_id uuid primary key references auth.users(id) on delete cascade,
  upto bigint not null
);
alter table public.agent_next_marks enable row level security;
alter table public.agent_next_days enable row level security;
revoke all on public.agent_next_marks, public.agent_next_days from public, anon, authenticated;

-- An agent that says plainly that it could not do it.
create function public.agent_next_refused(words text) returns boolean
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select coalesce(left(words,200) ~* '^\W*(sorry\W+|unfortunately\W+|i.m sorry\W+|i am sorry\W+)?(but )?((i|we) )?(can(.)?t|cannot|can not|could ?n.t|could not|(am |was )?unable to|(am|was) not able to|do not have|don.t have)\M'
    or left(words,200) ~ '^\W*(מצטער(ת)?\W+|סליחה\W+)?(אני )?(לא יכול|לא הצלחתי|אין לי)', false)
$$;

-- Saved workflows come with a later database step, so this looks for them when it is asked. "step" rows only name the
-- jobs that belong to a run: the run speaks for them, and nothing is said twice.
create function public.agent_next_flows(u uuid) returns table(
  key text, id uuid, kind text, who text, about text, words text, moment timestamptz)
language plpgsql stable set search_path = pg_catalog, pg_temp as $$
begin
  if to_regclass('public.workflow_steps') is null then return; end if;
  return query execute $q$
    select 'flow:'||s.run||':'||s.n,s.run,'yes',s.agent_name,r.name,'The next step is ready: '||s.words,t.created
      from public.workflow_steps s join public.workflow_runs r on r.user_id=s.user_id and r.id=s.run and r.state='working'
      join public.crew_tasks t on t.uid=s.user_id and t.id=s.task and t.state in ('review','return')
      where s.user_id=$1
    union all
    select 'flow:'||r.id||':'||r.state,r.id,case r.state when 'done' then 'result' else 'stuck' end,'Your workflow',r.name,
        (select s.answer from public.workflow_steps s where s.user_id=r.user_id and s.run=r.id and s.answer is not null order by s.n desc limit 1),
        coalesce(r.ended_at,r.seen_at)
      from public.workflow_runs r where r.user_id=$1 and r.state in ('done','failed')
    union all
    select '',s.task,'step','','','',null from public.workflow_steps s where s.user_id=$1 and s.task is not null
  $q$ using u;
end $$;

-- Everything from one person's agents that is open or ended in the last 30 days, each once.
-- question, yes and stuck need the person. result and news can wait.
create function public.agent_next_items(u uuid) returns table(
  key text, source text, id uuid, kind text, who text, about text, words text, at bigint)
language sql stable set search_path = pg_catalog, pg_temp as $$
  with bound as (select clock_timestamp() - interval '30 days' as old),
  flows as materialized (select * from public.agent_next_flows(u)),
  letters as (
    -- The newest line of each job says where that job stands.
    select distinct on (e.link,e.job) e.*, l.program, l.stopped or l.expires <= clock_timestamp() as ended
      from public.agent_links l join public.agent_letters e on e.link=l.id
      where l.user_id=u and e.job is not null order by e.link,e.job,e.sent desc,e.id desc
  ), found as (
    select 'link:'||e.id as key,'link' as source,e.job as id,
        case when e.kind='asks' then 'question' when e.kind='working' then 'news'
          when public.agent_next_refused(e.words) then 'stuck' else 'result' end as kind,
        case when e.program='Another one' then 'Your agent' else e.program end as who,
        (select s.words from public.agent_letters s where s.link=e.link and s.job=e.job and s.kind='send' limit 1) as about,
        e.words, e.sent as moment
      from letters e where e.kind in ('asks','working','done') and not (e.ended and e.kind='asks')
    union all
    select 'crew:'||t.id||':'||t.state,'crew',t.id,
        case when t.state in ('review','return') then 'yes' when t.state='failed' or public.agent_next_refused(t.answer) then 'stuck' else 'result' end,
        g.name, t.brief->>'goal', t.answer,
        coalesce((select max(e.at) from public.crew_events e where e.uid=u and e.task=t.id),t.created)
      from public.crew_tasks t join public.crew_agents g on g.uid=u and g.id=t.worker
      where t.uid=u and coalesce(t.brief->>'morning','false') <> 'true'
        and not exists(select from flows f where f.kind='step' and f.id=t.id)
        and (t.state in ('review','return') or (t.state in ('completed','failed') and t.parent is null))
    union all
    select 'job:'||j.id||':'||j.version,'job',j.id,
        case when j.status in ('waiting','paused') or d.draft='pending' then 'yes' else 'result' end,
        'Tempo', j.goal,
        case when j.status='waiting' then 'The plan is ready. It starts after your yes.'
          when j.status='paused' then 'It stopped part way. The job says why.'
          when d.draft='pending' then 'There is a draft for you to check.' end,
        to_timestamp(j.updated_at/1000.0)
      from public.harness_runs j
      cross join lateral (select case when j.status='done' then (public.updates_draft(u,j.id)).status end as draft) d
      where j.user_id=u and j.parent is null and (j.status in ('waiting','paused') or (j.status='done' and d.draft is distinct from 'undone'))
    union all
    select 'room:'||p.id,'room',p.id,'yes',coalesce(p.payload->>'from','Your agent'),r.title,
        coalesce(p.payload->>'text',p.payload->>'message'),p.created_at
      from public.room_approvals p join public.rooms r on r.user_id=u and r.id=p.room_id and r.archived_at is null
      where p.user_id=u and p.status='pending'
    union all
    select 'tool:'||c.id||':'||c.version,'tool',c.id,
        case c.state when 'needs you' then 'yes' when 'unknown' then 'stuck' else 'result' end,
        c.path,t.title,case when c.state='unknown' then 'Nobody can tell if it worked. Have a look there first.' else c.result end,c.updated_at
      from public.connect_jobs c join public.tasks t on t.user_id=u and t.id=c.task_id and t.deleted_at is null
      where c.user_id=u and c.state in ('needs you','done','unknown')
        and not exists(select from public.room_approvals p where p.user_id=u and p.connect_job_id=c.id and p.status='pending')
    union all
    select f.key,'flow',f.id,f.kind,f.who,f.about,f.words,f.moment from flows f where f.kind<>'step'
  )
  select f.key,f.source,f.id,f.kind,left(f.who,120),left(f.about,2000),left(f.words,8000),public.reach_ms(f.moment)
    from found f, bound b where f.kind in ('question','yes') or f.moment > b.old
$$;

-- The last morning that has passed, in the person's own time. What is older comes together, once a day.
create function public.agent_next_morning(u uuid, now_ms bigint) returns bigint
language sql stable set search_path = pg_catalog, pg_temp as $$
  select public.reach_ms((w.wall::date - case when w.wall::time < w.morning then 1 else 0 end + w.morning) at time zone w.zone)
  from (select z.zone,z.morning,to_timestamp(now_ms/1000.0) at time zone z.zone as wall from (
    select coalesce(s.timezone,p.time_zone,'UTC') as zone,coalesce(s.morning_at,time '08:30') as morning
      from (select u as id) me left join public.outreach_settings s on s.user_id=me.id
      left join public.user_preferences p on p.user_id=me.id and p.deleted_at is null limit 1) z) w
$$;

create function public.agent_next(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  stamp bigint := public.reach_ms(clock_timestamp());
  cut bigint;
  back bigint;
  since bigint;
  person record;
  open_n integer;
  new_n integer;
  failed integer := 0;
begin
  if u is null then raise insufficient_privilege; end if;
  -- The server itself. Only what needs the person is announced, and only by a row in the coach's own list:
  -- quiet hours, a pause, the number a day and "never twice" are decided there.
  if u='00000000-0000-0000-0000-000000000000' then
    if op is distinct from 'tick' then return '{"error":"validation"}'; end if;
    stamp := (a->>'now')::bigint;
    for person in select g.user_id as id from public.account_gate g where g.approval_status='approved'
        and coalesce(g.is_active,true) and g.deleted_at is null order by g.user_id loop
      begin
        continue when not public.connect_allowed(person.id) or public.access_is_agent(person.id);
        select count(*),count(*) filter (where m.noticed is null and i.at > stamp-86400000) into open_n,new_n
          from public.agent_next_items(person.id) i
          left join public.agent_next_marks m on m.user_id=person.id and m.key=i.key
          where i.kind in ('question','yes','stuck') and m.seen is null and coalesce(m.later,0) <= stamp;
        if open_n=0 then
          -- Answered before the notice could go out. Then it never goes.
          update public.coach_outreach set held=true,quiet_at=null,updated_at=stamp
            where user_id=person.id and once_key like 'agentnext:%' and state='waiting' and (not held or quiet_at is not null);
        elsif new_n>0 and not exists(select from public.outreach_settings s where s.user_id=person.id
            and (coalesce(s.paused_until,0) > stamp or public.reach_quiet(
              (to_timestamp(stamp/1000.0) at time zone coalesce(s.timezone,'UTC'))::time,s.quiet_from,s.quiet_to)))
            and not public.quiet_overlap(person.id,stamp,stamp+1,'Reminders') then
          -- In the quiet hours nothing is even queued. A notice that lies ready would still go after the switch is off.
          -- One notice is enough for all that wait.
          if not exists(select from public.coach_outreach where user_id=person.id and once_key like 'agentnext:%'
              and ((state='waiting' and (not held or quiet_at is not null)) or (state='sent' and sent_at > stamp-64800000))) then
            insert into public.coach_outreach(user_id,kind,due_at,body,target_id,once_key,created_at,updated_at)
              values(person.id,'job',stamp,'One of your agents needs a word from you.','a9e27000-0000-4000-8000-000000000001',
                'agentnext:'||stamp,stamp,stamp) on conflict do nothing;
          end if;
          insert into public.agent_next_marks(user_id,key,noticed)
            select person.id,i.key,stamp from public.agent_next_items(person.id) i where i.kind in ('question','yes','stuck')
            on conflict (user_id,key) do update set noticed=coalesce(agent_next_marks.noticed,excluded.noticed);
        end if;
      exception when others then failed := failed+1; -- One person's trouble never silences the others.
      end;
    end loop;
    return jsonb_build_object('failed',failed);
  end if;

  if not public.connect_allowed(u) or public.access_is_agent(u) then return '{"error":"forbidden"}'; end if;
  cut := public.agent_next_morning(u,stamp);
  -- Whoever starts with this gets no pile of old news.
  insert into public.agent_next_days(user_id,upto) values(u,cut) on conflict do nothing;
  if op='later' then
    if a->>'key' <> 'day' and not exists(select from public.agent_next_items(u) i where i.key=a->>'key') then return '{"error":"missing"}'; end if;
    back := cut+86400000;
    -- Pressed just before the morning: then the morning after.
    if back < stamp+14400000 then back := back+86400000; end if;
    insert into public.agent_next_marks(user_id,key,later) values(u,a->>'key',back)
      on conflict (user_id,key) do update set later=excluded.later;
  elsif op='seen' then
    -- A question or a yes is over when it is answered, not when it is looked at.
    if not exists(select from public.agent_next_items(u) i where i.key=a->>'key' and i.kind in ('stuck','result'))
      then return '{"error":"missing"}'; end if;
    insert into public.agent_next_marks(user_id,key,seen) values(u,a->>'key',stamp)
      on conflict (user_id,key) do update set seen=excluded.seen;
  elsif op='undo' then
    update public.agent_next_marks set later=null,seen=null where user_id=u and key=a->>'key';
  elsif op='day' then
    update public.agent_next_days set upto=greatest(upto,least((a->>'cut')::bigint,cut)) where user_id=u;
  elsif op is distinct from 'read' then return '{"error":"validation"}';
  end if;
  -- The card is on the screen now, so a notice about it has done its work.
  update public.coach_outreach set state='opened',updated_at=stamp
    where user_id=u and once_key like 'agentnext:%' and state='sent';
  select upto into since from public.agent_next_days where user_id=u;
  return jsonb_build_object('owner',u,'now',stamp,'cut',cut,
    'dayLater',coalesce((select later > stamp from public.agent_next_marks where user_id=u and key='day'),false),
    'quiet',coalesce((select public.reach_quiet((to_timestamp(stamp/1000.0) at time zone coalesce(s.timezone,'UTC'))::time,s.quiet_from,s.quiet_to)
      from public.outreach_settings s where s.user_id=u),false),
    'later',(select count(*) from public.agent_next_items(u) i join public.agent_next_marks m on m.user_id=u and m.key=i.key
      where m.seen is null and m.later > stamp),
    'items',(select coalesce(jsonb_agg(to_jsonb(x) order by x.at desc,x.key),'[]') from (
      select i.* from public.agent_next_items(u) i left join public.agent_next_marks m on m.user_id=u and m.key=i.key
      where m.seen is null and coalesce(m.later,0) <= stamp and (i.kind in ('question','yes','stuck') or i.at >= since)
      order by i.kind in ('result','news'),i.at desc,i.key limit 200) x));
exception when invalid_text_representation or numeric_value_out_of_range then return '{"error":"validation"}';
end $$;
revoke execute on function public.agent_next_refused(text), public.agent_next_flows(uuid), public.agent_next_items(uuid), public.agent_next_morning(uuid,bigint),
  public.agent_next(uuid,text,jsonb) from public, anon, authenticated;
