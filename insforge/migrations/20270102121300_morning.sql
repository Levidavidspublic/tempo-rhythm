-- Undo with insforge/undo/morning.sql. Jobs owns leases, steps and review proposals.
alter table public.crew_tasks add column run_id uuid unique,
  add column messages int not null default 0,
  add column reading_for uuid references public.crew_tasks(id) on delete cascade;
alter table public.crew_people add column morning time, add column zone text,
  add column next_morning timestamptz, add column readers uuid[];
alter function public.crew(uuid,text,text,jsonb) rename to crew_before_morning;
alter function public.flow_jobs(uuid,text,jsonb) rename to jobs_before_crew;
alter function public.crew_tick() rename to crew_tick_base;

create function public.queue(t public.crew_tasks, morning boolean) returns uuid
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare reply jsonb; job uuid;
begin
  reply:=public.jobs_before_crew(t.uid,'start',jsonb_build_object(
    'goal',left(t.brief->>'goal',200),'doneWhen',t.brief->>'deliverable',
    'plan',case when morning then
      '[{"action":"summarize","text":"Summarize the details you shared"},
        {"action":"order","text":"Put the steps in order"},
        {"action":"message","text":"Write a draft message for you to review"}]'::jsonb
      else '[{"action":"outline","text":"Outline a page for you to review"}]'::jsonb end));
  job:=(reply#>>'{run,id}')::uuid;
  if job is null or public.jobs_before_crew(t.uid,'approve',jsonb_build_object('id',job,'version',1)) ? 'error'
    then raise exception 'cannot queue draft'; end if;
  update public.crew_tasks set run_id=job,state='working',answer=null where uid=t.uid and id=t.id;
  insert into public.crew_events(uid,task,action) values(t.uid,t.id,'queued');
  return job;
end $$;

create function public.stop_run() returns trigger
language plpgsql set search_path=pg_catalog,pg_temp as $$
begin
  update public.harness_runs set status='stopped',lease=null,lease_until=null,version=version+1
    where user_id=new.uid and id=new.run_id and status in ('running','paused','waiting');
  update public.crew_tasks set state='canceled' where uid=new.uid and reading_for=new.id and state in ('working','return');
  return new;
end $$;
create trigger stop_run after update of state on public.crew_tasks for each row
  when (new.run_id is not null and new.state in ('failed','canceled') and old.state<>new.state)
  execute function public.stop_run();

create function public.crew(u uuid,h text,op text,a jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare reply jsonb; t public.crew_tasks; p public.crew_people; helper uuid;
  k uuid:=(a->>'id')::uuid; chosen uuid[]; local_day date; wake timestamptz;
begin
  if h is not null then
    -- A reader gets a standalone request. It cannot forward the request or join its siblings.
    if op in ('offer','finish') and exists(select from public.crew_tasks x join public.crew_agents g
      on g.uid=x.uid and g.id=x.worker where g.digest=h and x.id=k and
      (x.run_id is not null or (op='offer' and x.reading_for is not null))) then return '{"status":403}'; end if;
    if op='offer' and k is not null then
      reply:=public.crew_before_morning(null,h,'get',a);
      if reply ? 'status' then return reply; end if;
      update public.crew_tasks x set state='waiting' from public.crew_agents g
        where g.digest=h and g.delegate and g.uid=x.uid and g.id=x.worker and x.id=k and x.state='working'
          and (a->>'to')::uuid=any(x.path);
      if found then
        insert into public.crew_events(uid,task,action) select uid,k,'paused' from public.crew_tasks where id=k;
        return '{"status":409}';
      end if;
    end if;
    if k is not null and op in ('get','finish') then
      reply:=public.crew_before_morning(null,h,'get',a);
      if reply ? 'status' then return reply; end if;
      select x.* into t from public.crew_tasks x join public.crew_agents g on g.id=x.worker and g.uid=x.uid
        where x.id=k and x.reading_for is not null and g.digest=h and x.state='working';
      if found then
        update public.crew_tasks set messages=messages+1 where id=t.reading_for and state='working'
          and messages<32 and due>clock_timestamp();
        if not found then return '{"status":429}'; end if;
      end if;
    end if;
    reply:=public.crew_before_morning(u,h,op,a);
    if op='finish' and reply->>'state'='return' then
      update public.crew_tasks set due='infinity' where id=k and reading_for is not null and state='return';
    end if;
    if op in ('finish','cancel') and not reply ? 'status' then
      update public.harness_runs r set lease_until=null from public.crew_tasks root
        where root.run_id=r.id and r.completed=1 and r.lease is null
          and root.id=(select reading_for from public.crew_tasks where id=k)
          and not exists(select from public.crew_tasks where reading_for=root.id and state='working');
    end if;
    return reply;
  end if;
  if op in ('morning','schedule','wake','unschedule') then
    reply:=public.crew_before_morning(u,null,'list','{}');
    if reply ? 'status' then return reply; end if;
    select * into strict p from public.crew_people where uid=u;
    if op='unschedule' then
      update public.crew_people set next_morning=null,readers=null where uid=u;
      return '{}';
    end if;
    if op='wake' then
      if p.next_morning is null or p.next_morning>now() then return '{}'; end if;
      chosen:=p.readers;
    else
      select array_agg(id order by id) into chosen from public.crew_agents
        where uid=u and kind='outside' and digest is not null;
      if cardinality(chosen)>8 then return '{"status":429}'; end if;
      p.zone:=a->>'zone';
      if not exists(select from pg_timezone_names where name=p.zone) then return '{"status":400}'; end if;
    end if;
    if op in ('schedule','wake') then
      if op='schedule' then p.morning:=(a->>'time')::time; end if;
      local_day:=(now() at time zone p.zone)::date;
      wake:=(local_day+p.morning) at time zone p.zone;
      if wake<=now() then wake:=(local_day+1+p.morning) at time zone p.zone; end if;
      update public.crew_people set next_morning=wake,zone=p.zone,morning=p.morning,readers=chosen where uid=u;
      if op='schedule' then return '{}'; end if;
    end if;
    if exists(select from public.crew_tasks where uid=u and brief ? 'morning' and state='working')
      or (select count(*) from public.crew_tasks where uid=u and state in ('review','working','waiting','return'))
        +coalesce(cardinality(chosen),0)>=100 then return '{"status":409}'; end if;
    helper:=gen_random_uuid();
    insert into public.crew_tasks(uid,worker,path,brief,state,due)
      values(u,helper,array[helper],jsonb_build_object('morning',true,'zone',p.zone,'journal',coalesce((a->>'journal')::boolean,true),'goal','Morning catch-up',
        'deliverable','Priorities and replies','format','document','cents',0,'minutes',30),'working',now()+interval '30 minutes')
      returning * into t;
    perform public.queue(t,true);
    insert into public.crew_tasks(uid,worker,path,brief,state,shared,due,reading_for)
      select u,id,array[id],jsonb_build_object('to',id)||'{"goal":"Report one recent change or question from your own records.","deliverable":"One short line","minutes":3,"format":"document","cents":0}'::jsonb,
        'working',true,now()+interval '3 minutes',t.id from public.crew_agents
        where uid=u and id=any(chosen) and kind='outside' and digest is not null;
    return jsonb_build_object('id',t.id);
  end if;
  reply:=public.crew_before_morning(u,null,op,a);
  if reply ? 'status' then return reply; end if;
  if op='approve' and reply->>'state'='return' then
    select * into strict t from public.crew_tasks where uid=u and id=k;
    perform public.queue(t,false);
    return reply||'{"state":"working"}'::jsonb;
  elsif op='stopAll' then
    update public.crew_people set next_morning=null,readers=null where uid=u;
  elsif op='list' then
    return reply||jsonb_build_object('nextMorning',(select next_morning from public.crew_people where uid=u),
      'steps',array(select jsonb_build_object('id',s.id,'task',x.id,'title',case when x.brief ? 'morning' then
          case s.position when 1 then 'Readers · Tasks, Calendar' ||
            case when (x.brief->>'journal')::boolean then ', Jobs' else '' end
          when 2 then 'Orderer · Select four priorities at most' else 'Writer · Draft replies' end
          else s.instruction end,'status',
        case when s.finished_at is not null then 'saved' when r.status<>'running' then r.status
          when s.position=r.completed+1 then 'working' else 'waiting' end,
        'since',coalesce(s.finished_at,r.updated_at))
        from public.crew_tasks x join public.harness_runs r on r.id=x.run_id and r.user_id=u
        join public.harness_steps s on s.run_id=r.id and s.user_id=u
        where x.uid=u and x.state in ('working','return') order by s.position));
  end if;
  return reply;
end $$;

create function public.crew_tick() returns jsonb language plpgsql set search_path=pg_catalog,pg_temp as $$
declare person uuid;
begin
  perform public.crew_tick_base();
  for person in select uid from public.crew_people where next_morning<=now() and public.connect_allowed(uid)
    order by next_morning limit 50 loop
    perform public.crew(person,null,'wake','{}');
  end loop;
  return '{}';
end $$;

create function public.flow_jobs(u uuid,op text,a jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare reply jsonb; t public.crew_tasks; stamp bigint:=floor(extract(epoch from now())*1000);
  today date; items jsonb; source text:=a->>'source';
begin
  if op='_claim' then
    update public.crew_tasks set state='failed' where run_id is not null and state='working' and due<=clock_timestamp();
    reply:=public.jobs_before_crew(u,op,a);
    if reply ? 'error' then return reply; end if;
    return jsonb_build_object('work',array(select item||case when x.id is null then '{}'::jsonb
      else jsonb_build_object('crewBrief',x.brief,'outside',array(
        select jsonb_build_object('source',g.name,'text',case when y.state in ('return','completed') then y.answer end)
        from public.crew_tasks y join public.crew_agents g on g.uid=y.uid and g.id=y.worker
        where y.uid=x.uid and y.reading_for=x.id order by g.name)) end
      from jsonb_array_elements(reply->'work') item left join public.crew_tasks x
        on x.run_id=(item->>'id')::uuid and x.uid=(item->>'owner')::uuid));
  end if;
  if op='_read' then
    select * into t from public.crew_tasks where uid=u and run_id=(a->>'id')::uuid for share;
  elsif op in ('_save','_finish','_pause','stop','resume') then
    select * into t from public.crew_tasks where uid=u and run_id=(a->>'id')::uuid for update;
  end if;
  if t.id is null then
    if op='_read' then return '{"error":"missing"}'; end if;
    return public.jobs_before_crew(u,op,a);
  end if;
  if t.state<>'working' or t.due<=clock_timestamp() or not public.connect_allowed(u)
    then return '{"error":"stale"}'; end if;
  if op='_read' then
    if not (t.brief ? 'morning') or not exists(select from public.harness_runs
      where user_id=u and id=t.run_id and lease::text=a->>'lease' and status='running' and completed=0)
      then return '{"error":"stale"}'; end if;
    today:=(now() at time zone (t.brief->>'zone'))::date;
    if source='Tasks' then
      items:=to_jsonb(array(select title from public.tasks where user_id=u and deleted_at is null
        and status in ('todo','in_progress') order by (priority='high') desc,due_at,id limit 4));
    elsif source='Calendar' then
      items:=to_jsonb(array(select title from public.calendar_events where user_id=u and deleted_at is null
        and (today>=start_date and today<end_date or
          (to_timestamp(starts_at_ms/1000.0) at time zone (t.brief->>'zone'))::date=today)
        order by starts_at_ms,id limit 4));
    elsif source='Jobs' and (t.brief->>'journal')::boolean then
      items:=to_jsonb(array(select body from public.agent_updates where user_id=u and deleted_at is null
        and who_kind='job' and who_id<>t.run_id
        and not exists(select from public.crew_tasks prior where prior.uid=u and prior.run_id=agent_updates.who_id and prior.brief ? 'morning')
        and at>=stamp-86400000 and kind in ('done','needs_yes')
        order by seq desc limit 4));
    else return '{"error":"validation"}'; end if;
    return jsonb_build_object('items',items);
  end if;
  reply:=public.jobs_before_crew(u,op,a);
  if reply ? 'error' then return reply; end if;
  if op='stop' then
    update public.crew_tasks set state='canceled' where id=t.id;
  elsif op='_save' then
    insert into public.crew_events(uid,task,action,detail) values(u,t.id,'checkpoint',reply#>'{run,completed}');
    if t.brief ? 'morning' and reply#>>'{run,completed}'='1' then
      insert into public.crew_events(uid,task,action,detail)
        select u,t.id,case when r ? 'items' then 'read' else 'missing' end,r->'source'
          from jsonb_array_elements((a->>'result')::jsonb) r;
      update public.harness_runs set lease_until=(select max(due) from public.crew_tasks
        where reading_for=t.id and state='working') where id=t.run_id;
    end if;
  elsif op='_finish' then
    update public.crew_tasks set state='return',due='infinity',answer=a->>'body' where id=t.id;
    insert into public.crew_events(uid,task,action) values(u,t.id,'finish');
  end if;
  return reply;
end $$;
revoke all on function public.crew(uuid,text,text,jsonb),public.flow_jobs(uuid,text,jsonb),
  public.crew_tick(),public.queue(public.crew_tasks,boolean),public.stop_run() from public,anon,authenticated;
