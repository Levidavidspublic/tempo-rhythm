-- Undo with insforge/undo/agent_yes.sql. Only the server reads this projection.
-- Keep the original request, including the version and the people involved, in
-- the comparison. The browser only needs its fingerprint and the preview.
create function public.agent_yes_requests(person uuid, crew_on boolean, wanted uuid)
returns setof jsonb language sql stable security invoker set search_path=pg_catalog,pg_temp as $$
  with requests as (
    select c.id, c.created as since, c.due as deadline,
      jsonb_build_array(c.state,c.sender,c.worker,c.brief,c.answer,c.due,s.revision,w.revision) as original,
      jsonb_build_object('kind','crew','phase',c.state,
        'who',case c.state when 'return' then w.name else coalesce(s.name,'Your crew') end,
        'what',case c.state when 'return' then 'Share the result' else 'Send the brief' end,
        'target',case c.state when 'return' then coalesce(s.name,'You') else w.name end,
        'words',case c.state when 'return' then c.answer else c.brief->>'goal' end,
        'detail',case c.state when 'return' then c.brief->>'goal' else
          concat_ws(E'\n',c.brief->>'project',c.brief->>'deliverable',c.brief->>'format',
            nullif(c.brief->>'instructions',''),nullif(c.brief->>'file','')) end,
        'cents',case c.state when 'return' then 0 else (c.brief->>'cents')::int end,
        'limit',4000) as card
    from public.crew_tasks c join public.crew_agents w on w.uid=c.uid and w.id=c.worker
      left join public.crew_agents s on s.uid=c.uid and s.id=c.sender
    where crew_on and c.uid=person and (wanted is null or c.id=wanted)
      and c.state in ('review','return') and c.reading_for is null and w.digest is not null
      and (c.sender is null or s.digest is not null)
    union all
    select p.id,to_timestamp(p.created_at/1000.0),null,to_jsonb(p),
      jsonb_build_object('kind','proposal','who',coalesce(r.agent->>'name',r.goal,room.title,'Room agent'),
        'what',case when p.kind='task' then 'Save a task' when p.payload ? 'noteId' then 'Update a page' else 'Save a page' end,
        'target',p.title,'words',coalesce(p.payload->>'after',p.payload->>'body',p.payload->>'description',''),
        'detail',(p.payload-array['body','description','after','title','noteId'])::text,
        'cents',0,'limit',case p.kind when 'task' then 2000 else 200000 end)
    from public.flow_proposals p
      left join public.harness_runs r on r.user_id=p.user_id and p.from_area='jobs' and r.id::text=p.from_id
      left join public.rooms room on room.user_id=p.user_id and p.from_area='rooms' and room.id::text=p.from_id
    where p.user_id=person and p.status='pending' and p.from_area in ('rooms','jobs')
      and p.kind in ('task','page') and (wanted is null or p.id=wanted)
    union all
    select r.id,to_timestamp(r.updated_at/1000.0),null,jsonb_build_array(r.version,r.agent,r.plan,r.completed,r.goal),
      jsonb_build_object('kind','step','who',r.agent->>'name','what','Continue step '||(r.completed+1),
        'words',r.plan->r.completed->>'text','target',r.goal,'version',r.version,'step',r.completed+1)
    from public.harness_runs r where r.user_id=person and r.parent is not null and r.status='paused'
      and (wanted is null or r.id=wanted) and public.jobs_team_asks(r) is not null
    union all
    select p.id,p.created_at,null,jsonb_build_array(p.payload,p.reason,p.message_id,p.room_id,m.body,g.id,g.version,g.stops),
      jsonb_build_object('kind',case when p.payload ? 'change' then 'app' else 'room' end,
        'who',coalesce(p.payload->>'from','Room agent'),'reason',p.reason,
        'what',coalesce(p.payload#>>'{change,action}',case p.reason when 'delete' then 'Delete'
          when 'buy' then 'Pay' when 'post' then 'Publish' else 'Send' end),
        'target',coalesce(p.payload#>>'{change,app}',p.payload->>'to',p.payload->>'from',r.title),
        'detail',r.title,'digest',p.payload#>>'{change,digest}',
        'words',case when p.payload ? 'change' then p.payload#>>'{change,after}'
          when p.payload ? 'to' then coalesce(m.body,p.payload->>'text','')
          else coalesce(p.payload->>'message',p.payload->>'text','') end,
        'limit',case when p.payload ? 'change' then 4000 else 1900 end)
    from public.room_approvals p join public.rooms r on r.user_id=p.user_id and r.id=p.room_id
      left join public.room_messages m on m.user_id=p.user_id and m.id=p.message_id
      left join public.room_agents g on g.user_id=p.user_id and g.room_id=p.room_id and g.deleted_at is null
        and g.handle=coalesce(p.payload->>'to',p.payload->>'from')
    where p.user_id=person and (wanted is null or p.id=wanted) and r.archived_at is null
      and p.status='pending' and p.connect_job_id is null and p.reason<>'plan'
    union all
    -- A linked Executor request appears once, with its complete tool input.
    select j.id,j.updated_at,null,jsonb_build_array(j.version,j.path,j.input,j.connection_id,j.request_id,j.result,p.id),
      jsonb_build_object('kind','tool','who',coalesce(p.payload->>'from',j.path),'what',j.path,
        'target',t.title,'words',j.input::text,'detail',j.result,'task',j.task_id,'version',j.version,
        'limit',case when j.request_id is null then 500 end)
    from public.connect_jobs j join public.tasks t on t.user_id=j.user_id and t.id=j.task_id and t.deleted_at is null
      left join lateral (select * from public.room_approvals a where a.user_id=person and a.connect_job_id=j.id
        and a.status='pending' order by a.created_at limit 1) p on true
    where j.user_id=person and (wanted is null or j.id=wanted) and j.state='needs you'
  )
  select card||jsonb_build_object('id',id,'since',since,'until',least(deadline,since+interval '72 hours'),
    'stamp',encode(sha256(convert_to(jsonb_build_array(person,id,since,original,card)::text,'UTF8')),'hex'))
  from requests where since>statement_timestamp()-interval '72 hours'
    and (deadline is null or deadline>statement_timestamp()) order by since,id limit 100
$$;
revoke all on function public.agent_yes_requests(uuid,boolean,uuid) from public,anon,authenticated;

-- End waiting requests in their own stores. Called in the same transaction
-- as Stop, or for requests past their deadline when the person returns.
create function public.agent_yes_close(person uuid, before_at timestamptz, place uuid, agent text)
returns void language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
begin
  with ended as (
    update public.room_approvals set status='declined',decided_at=clock_timestamp(),
      payload=case when payload ? 'change' then
        jsonb_set(payload,'{change,status}','"declined"')||jsonb_build_object('answered',payload#>>'{change,digest}')
        else payload end
    where user_id=person and status='pending' and reason<>'plan' and created_at<=before_at
      and (place is null or room_id=place)
      and (agent is null or agent in (payload->>'from',payload->>'to'))
    returning connect_job_id
  )
  update public.connect_jobs set state='declined',version=version+1,updated_at=clock_timestamp()
    where user_id=person and state='needs you' and
      ((place is null and updated_at<=before_at) or id in (select connect_job_id from ended));
  if place is null then
    update public.flow_proposals set status='rejected',updated_at=floor(extract(epoch from clock_timestamp())*1000)
      where user_id=person and status='pending' and from_area in ('jobs','rooms') and kind in ('task','page')
        and to_timestamp(created_at/1000.0)<=before_at;
  end if;
end $$;
revoke all on function public.agent_yes_close(uuid,timestamptz,uuid,text) from public,anon,authenticated;

create function public.part_agent_yes(u uuid, op text, a jsonb) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare
  crew_on boolean:=a->'crew'='true';
  k uuid:=(a->>'id')::uuid;
  kind text:=a->>'kind';
  yes boolean:=op='yes';
  edit text:=a->>'edit';
  card jsonb;
  revised jsonb;
  path text;
  field text;
  signature text;
  result jsonb;
  action text;
  past timestamptz:=statement_timestamp()-interval '72 hours';
  old_step record;
  late uuid;
begin
  if u is null or not public.connect_allowed(u) or public.access_is_agent(u)
    or exists(select from public.account_gate where user_id=u and legacy_convex_id like 'agent:%')
    then return '{"error":"forbidden"}'; end if;
  -- Stop remains available after a downgrade.
  if op='stopAll' then
    result:=public.flow_jobs(u,'stopAll','{}');
    perform public.agent_yes_close(u,clock_timestamp(),null,null);
    if a->'rooms'='true' then
      update public.life_rooms l set revision=revision+1,body=jsonb_set(body,'{cards}',(
        select jsonb_agg(case when c->>'status'='Waiting for your yes' then c||'{"status":"Stopped"}' else c end order by n)
          from jsonb_array_elements(l.body->'cards') with ordinality as cards(c,n)
      )) where person=u and body->'cards' @> '[{"status":"Waiting for your yes"}]';
    end if;
    return result;
  elsif op='stop' then
    result:=public.room(u,'stop',a);
    perform public.agent_yes_close(u,clock_timestamp(),(a->>'room')::uuid,a->>'handle');
    return result;
  end if;
  if not public.ways_agent_access(u) then
    if op='list' then return '{"access":false}'; end if;
    return '{"error":"forbidden"}';
  end if;
  if op='inbox' then
    return public.life_rooms_state(u,(a->>'expected')::bigint,nullif(a->'next_body','null'::jsonb));
  end if;
  if op='list' then
    if crew_on then
      for late in select id from public.crew_tasks where uid=u and state in ('review','return')
          and reading_for is null and (created<=past or due<=clock_timestamp())
      loop
        perform public.crew(u,null,'cancel',jsonb_build_object('id',late,'op','cancel'));
      end loop;
    end if;
    perform public.agent_yes_close(u,past,null,null);
    for old_step in select r.id,r.version from public.harness_runs r
      where r.user_id=u and r.parent is not null and r.status='paused'
        and to_timestamp(r.updated_at/1000.0)<=past and public.jobs_team_asks(r) is not null
    loop
      perform public.flow_jobs(u,'stop',to_jsonb(old_step));
    end loop;
    return jsonb_build_object('access',true,'items',array(select public.agent_yes_requests(u,crew_on,null)));
  end if;
  if op not in ('yes','no') or k is null or a->>'stamp' is null then return '{"error":"validation"}'; end if;
  -- Take the same locks, in the same order, as the original decision.
  if kind='crew' and crew_on then
    perform 1 from public.crew_people where uid=u for update;
    perform 1 from public.crew_tasks where uid=u and id=k for update;
  elsif kind='step' then
    perform 1 from public.harness_runs where user_id=u and id in
      (select parent from public.harness_runs where user_id=u and id=k) for update;
    perform 1 from public.harness_runs where user_id=u and id=k for update;
  elsif kind='proposal' then
    perform 1 from public.flow_proposals where user_id=u and id=k for update;
  elsif kind in ('room','app') then
    perform 1 from public.room_agents where user_id=u and room_id in
      (select room_id from public.room_approvals where user_id=u and id=k) order by id for update;
    perform 1 from public.room_approvals where user_id=u and id=k for update;
  elsif kind='tool' then
    perform 1 from public.room_approvals where user_id=u and connect_job_id=k and status='pending' for update;
    perform 1 from public.connect_jobs where user_id=u and id=k for update;
  else return '{"error":"validation"}'; end if;
  select x into card from public.agent_yes_requests(u,crew_on,k) x where x->>'kind'=kind;
  if card is null or card->>'stamp' is distinct from a->>'stamp' or (card->>'until')::timestamptz<=clock_timestamp()
    then return '{"error":"stale"}'; end if;
  -- No open-ended payment can be approved from a text request.
  if yes and kind in ('app','room','tool') and (card->>'reason'='buy' or card->>'what' ~* '(^|[._ -])(pay|buy|purchase|charge|transfer|checkout|payment)([._ -]|$)')
    then return '{"error":"forbidden"}'; end if;
  if edit is not null and (not yes or card->>'limit' is null or length(btrim(edit))=0 or length(edit)>(card->>'limit')::int)
    then return '{"error":"validation"}'; end if;
  if kind='step' then
    return public.flow_jobs(u,case when yes then 'resume' else 'stop' end,
      jsonb_build_object('id',k,'version',card->'version')||case when yes then jsonb_build_object('step',card->'step') else '{}'::jsonb end);
  elsif kind='crew' then
    action:=case when not yes then 'cancel' when card->>'phase'='review' then 'approve' else 'release' end;
    if edit is not null then
      if action='approve' then
        update public.crew_tasks set brief=jsonb_set(brief,'{goal}',to_jsonb(edit)) where uid=u and id=k;
      else update public.crew_tasks set answer=edit where uid=u and id=k; end if;
    end if;
    result:=public.crew(u,null,action,jsonb_build_object('op',action,'id',k));
    -- Roll back an edit too if the daily cap or a deadline refused it.
    if result ? 'status' then raise exception 'request unavailable' using errcode='P0002'; end if;
    return '{"ok":true}';
  elsif kind='proposal' then
    revised:=jsonb_build_object('id',k);
    if edit is not null then
      select revised||jsonb_build_object('payload',p.payload||jsonb_build_object(
        case when p.kind='task' then 'description' when p.payload ? 'noteId' then 'after' else 'body' end,edit))
        into revised from public.flow_proposals p where user_id=u and id=k;
    end if;
    return public.flow_proposal(u,case when yes then 'accept' else 'reject' end,revised);
  elsif kind='room' then
    if edit is not null then
      update public.room_approvals set payload=payload||jsonb_build_object(
        case when payload ? 'to' then 'text' else 'message' end,edit) where user_id=u and id=k;
    end if;
    result:=public.room(u,'decide',jsonb_build_object('id',k,'decision',case when yes then 'approved' else 'declined' end));
    -- The engine uses the revised words in place of the old message. Keep the original in room history.
    if edit is not null then result:=jsonb_set(result,'{approval,message_id}','null'); end if;
    return result;
  end if;
  revised:=(card->>'words')::jsonb;
  if edit is not null then
    select key into strict field from jsonb_each_text(revised);
    revised:=jsonb_build_object(field,edit);
  end if;
  if kind='app' then
    signature:=card->>'digest';
    if edit is not null then
      path:='tools.'||(card->>'target')||'.'||(card->>'what');
      signature:=encode(sha256(convert_to(jsonb_build_array(path,revised)::text,'UTF8')),'hex');
      update public.room_approvals set payload=jsonb_set(jsonb_set(payload,'{change,after}',to_jsonb(revised::text)),
        '{change,digest}',to_jsonb(signature)) where user_id=u and id=k;
    end if;
    result:=public.flow_rooms(u,'answer_change',jsonb_build_object('id',k,'yes',yes,'digest',signature,'reviewed',a->'reviewed'));
    if result ? 'error' then raise no_data_found; end if;
    return result;
  end if;
  if edit is not null then update public.connect_jobs set input=revised where user_id=u and id=k; end if;
  result:=public.connect_job(u,case when yes then 'claim' else 'decline' end,
    jsonb_build_object('id',k,'task',card->'task','version',card->'version','connection',a->'connection','decision',op));
  update public.room_approvals set status=case when yes then 'approved' else 'declined' end,decided_at=clock_timestamp()
    where user_id=u and connect_job_id=k and status='pending';
  return result;
exception when no_data_found then return '{"error":"stale"}';
end $$;
revoke all on function public.part_agent_yes(uuid,text,jsonb) from public,anon,authenticated;
