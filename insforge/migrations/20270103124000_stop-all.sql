-- Undo with insforge/undo/stop_all.sql.
-- Stop all: outside jobs, repeats and the morning wake end in one step, every open job of this person in the next.
-- The lock that Stop all and the minute's updates share is the person's row in update_settings. The updates take it
-- before they touch a job and pass by a person whose row is taken. Stop all waits for it. So neither can lose the other.
-- A daily job starts once in 24 hours. A correction inside that time changes the repeat that waits, and starts nothing.
alter function public.flow_jobs(uuid,text,jsonb) rename to jobs_before_stop_all;
alter function public.crew(uuid,text,text,jsonb) rename to crew_before_stop_all;
alter function public.flow_proposal(uuid,text,jsonb) rename to proposal_before_stop_all;

create function public.flow_jobs(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare
  p public.harness_runs;
  stamp bigint:=floor(extract(epoch from clock_timestamp())*1000);
  n int;
begin
  if op='stopAll' then
    if u is null then raise insufficient_privilege; end if;
    -- The settings first, then the jobs: the order of the updates. A new row has the same form as theirs.
    insert into public.update_settings(user_id,created_at,updated_at) values(u,stamp,stamp) on conflict do nothing;
    perform 1 from public.update_settings where user_id=u for update;
    -- The parent before its agents: the order of every other step of a team.
    perform 1 from public.harness_runs where user_id=u and parent is null order by id for update;
    perform 1 from public.harness_runs where user_id=u and parent is not null order by id for update;
    -- A yes from before the stop is over. A step that needs one asks again.
    update public.harness_steps set allowed_at=null where user_id=u and result is null and allowed_at is not null;
    update public.harness_runs set status='stopped',deferred=(status='waiting'),version=version+1,
        lease=null,lease_until=null,updated_at=stamp
      where user_id=u and parent is not null and status in ('waiting','running','paused');
    -- A team is one job. A single job that is paused does nothing by itself and keeps its reason.
    update public.harness_runs r set status='stopped',deferred=(status='waiting'),version=version+1,
        lease=null,lease_until=null,updated_at=stamp,
        pause_reason=case when team_key is null or status='waiting' then pause_reason
          when exists(select from public.harness_runs c where c.user_id=u and c.parent=r.id and c.status<>'done')
            then 'This team is stopped, and there is no draft yet. What they finished is saved.'
          else 'Both parts are finished and saved, but they are not one draft yet.' end
      where user_id=u and parent is null
        and (status in ('waiting','running') or (team_key is not null and status='paused'));
    get diagnostics n = row_count;
    return jsonb_build_object('stopped',true,'jobs',n);
  end if;
  if op='resume' and u is not null and not a ? 'step' then
    -- Both agents are finished, and only putting their parts together was stopped. Then the team itself goes on.
    begin
      select * into p from public.harness_runs where user_id=u and id=(a->>'id')::uuid
        and team_key is not null and status='stopped' and not deferred for update;
      if found and not exists(select from public.harness_runs where user_id=u and parent=p.id and status<>'done') then
        if public.flow_proposal_int(a,'version') is null then return '{"error":"validation"}'; end if;
        if (a->>'version')::bigint<>p.version then return '{"error":"stale"}'; end if;
        update public.harness_runs set status='running',version=version+1,updated_at=stamp,
            lease=null,lease_until=null,pause_reason=null
          where user_id=u and id=p.id returning * into p;
        return jsonb_build_object('run',public.jobs_json(p));
      end if;
    exception when data_exception then return '{"error":"validation"}'; end;
  end if;
  return public.jobs_before_stop_all(u,op,a);
end $$;

create function public.crew(u uuid,h text,op text,a jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare reply jsonb; saved public.crew_projects; name text; n int; repeats int; wake boolean;
begin
  if h is null and (op='stopAll' or (op='offer' and a ? 'project')) then
    -- Asks whether this person may, and holds the owner's lock until the end.
    reply:=public.crew_before_stop_all(u,null,'list','{}');
    if reply ? 'status' then return reply; end if;
  end if;
  if h is null and op='stopAll' then
    -- Readers belong to the morning catch-up. Together they are one job.
    select count(*) into n from public.crew_tasks where uid=u and reading_for is null
      and state in ('review','waiting','working','return');
    select count(*) into repeats from public.crew_projects where uid=u and next_run is not null;
    select next_morning is not null into wake from public.crew_people where uid=u;
    reply:=public.crew_before_stop_all(u,h,op,a);
    if reply ? 'status' then return reply; end if;
    return reply||jsonb_build_object('jobs',n,'repeats',repeats,'wake',wake);
  end if;
  if h is null and op='offer' and a ? 'project' then
    -- One project is one name, however it is spaced or written large.
    name:=btrim(regexp_replace(a->>'project','\s+',' ','g'));
    if coalesce(name,'')='' then return '{"status":400}'; end if;
    select * into saved from public.crew_projects where uid=u
      and lower(btrim(regexp_replace(brief->>'project','\s+',' ','g')))=lower(name)
      order by next_run desc nulls last,id limit 1;
    if found then name:=saved.brief->>'project'; end if;
    a:=jsonb_set(a,'{project}',to_jsonb(name));
    if (a->>'daily')::boolean and saved.next_run>clock_timestamp() then
      if saved.brief=a then return '{"status":409,"gap":true}'; end if;
      if not exists(select from public.crew_agents where uid=u and id=(a->>'to')::uuid and digest is not null)
        then return '{"status":404}'; end if;
      update public.crew_projects set worker=(a->>'to')::uuid,brief=a where id=saved.id;
      insert into public.crew_events(uid,action,detail) values(u,'correct',a);
      return jsonb_build_object('id',saved.id,'corrected',true);
    end if;
  end if;
  reply:=public.crew_before_stop_all(u,h,op,a);
  -- Only the last agent of a full chain hears of the limit. Every other refusal keeps its own answer.
  if h is not null and op='offer' and reply->>'status'='409' and exists(
    select from public.crew_tasks t join public.crew_agents g on g.uid=t.uid and g.id=t.worker
    where g.digest=h and t.id=(a->>'id')::uuid and t.state='working'
      and cardinality(t.path)>=5 and not (a->>'to')::uuid=any(t.path)
  ) then return reply||'{"depth":true}'; end if;
  return reply;
end $$;

create function public.flow_proposal(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare reply jsonb:=public.proposal_before_stop_all(u,op,a);
begin
  -- Looked up after the answer, so a "no" from another tab in the same moment is seen too.
  if op='accept' and reply->>'error'='stale' and exists(select from public.flow_proposals
    where user_id=u and id=(a->>'id')::uuid and status='rejected') then return '{"error":"rejected"}'; end if;
  return reply;
end $$;

revoke all on function public.flow_jobs(uuid,text,jsonb),public.crew(uuid,text,text,jsonb),
  public.flow_proposal(uuid,text,jsonb) from public,anon,authenticated;
