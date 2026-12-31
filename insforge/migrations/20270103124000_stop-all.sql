-- Undo with insforge/undo/20270103124000_stop-all.sql.
-- Stop all ends outside jobs, repeats and the morning wake first, then every open job of this person in one step.
-- The 24 hour gap is checked here, under the owner lock, with the project name trimmed.
-- Accepting a card that another tab rejected returns rejected, and saves nothing.
alter function public.flow_jobs(uuid,text,jsonb) rename to jobs_before_stop_all;
alter function public.crew(uuid,text,text,jsonb) rename to crew_before_stop_all;
alter function public.flow_proposal(uuid,text,jsonb) rename to proposal_before_stop_all;

create function public.flow_jobs(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare stamp bigint:=floor(extract(epoch from clock_timestamp())*1000); n int:=0; part int;
begin
  if op is distinct from 'stopAll' then return public.jobs_before_stop_all(u,op,a); end if;
  if u is null then raise insufficient_privilege; end if;
  perform 1 from public.harness_runs where user_id=u and parent is null order by id for update;
  perform 1 from public.harness_runs where user_id=u and parent is not null order by id for update;
  update public.harness_runs set status='stopped', deferred=(status='waiting'), version=version+1,
    lease=null, lease_until=null, updated_at=stamp
    where user_id=u and parent is not null and status in ('waiting','running','paused');
  get diagnostics part = row_count;
  n:=n+part;
  update public.harness_runs set status='stopped', deferred=(status='waiting'), version=version+1,
    lease=null, lease_until=null, updated_at=stamp
    where user_id=u and parent is null and (
      status in ('waiting','running')
      or (team_key is not null and status='paused')
    );
  get diagnostics part = row_count;
  n:=n+part;
  return jsonb_build_object('stopped',true,'jobs',n);
end $$;

create function public.crew(u uuid,h text,op text,a jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare reply jsonb; project public.crew_projects; t public.crew_tasks; trimmed text; dest uuid; k uuid;
begin
  if a ? 'project' then
    trimmed:=btrim(a->>'project');
    a:=jsonb_set(a,'{project}',to_jsonb(trimmed));
  end if;
  if h is null and op='offer' and coalesce((a->>'daily')::boolean,false) and nullif(a->>'project','') is not null then
    if exists (
      select from public.account_gate g join auth.users person on person.id=g.user_id
      where g.user_id=u and g.approval_status='approved' and g.is_active is not false
      and g.deleted_at is null and person.email_verified and coalesce(g.legacy_convex_id,'') not like 'agent:%'
    ) then
      insert into public.crew_people(uid) values(u) on conflict do nothing;
      perform 1 from public.crew_people where uid=u for update;
      update public.crew_projects p set brief=jsonb_set(p.brief,'{project}',to_jsonb(a->>'project'))
        where p.uid=u and btrim(p.brief->>'project')=a->>'project' and p.brief->>'project' is distinct from a->>'project'
        and not exists (
          select from public.crew_projects other
          where other.uid=u and other.id<>p.id and other.brief->>'project'=a->>'project'
        );
      select * into project from public.crew_projects where uid=u and brief->>'project'=a->>'project';
      if found and project.next_run>clock_timestamp() and project.brief=a then
        return '{"status":409,"gap":true}';
      end if;
    end if;
  end if;
  reply:=public.crew_before_stop_all(u,h,op,a);
  if h is not null and op='offer' and reply->>'status'='409' and a->>'id' is not null then
    begin
      k:=(a->>'id')::uuid;
      dest:=(a->>'to')::uuid;
    exception when invalid_text_representation then
      return reply;
    end;
    select * into t from public.crew_tasks where id=k;
    if found and t.state='working' and (dest=any(t.path) or cardinality(t.path)>=5) then
      return reply||'{"depth":true}';
    end if;
  end if;
  return reply;
end $$;

create function public.flow_proposal(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare st text; k uuid;
begin
  if op='accept' then
    begin
      k:=(a->>'id')::uuid;
    exception when invalid_text_representation then
      return public.proposal_before_stop_all(u,op,a);
    end;
    select status into st from public.flow_proposals where user_id=u and id=k;
    if st='rejected' then return '{"error":"rejected"}'; end if;
  end if;
  return public.proposal_before_stop_all(u,op,a);
end $$;

revoke all on function public.flow_jobs(uuid,text,jsonb),public.crew(uuid,text,text,jsonb),
  public.flow_proposal(uuid,text,jsonb) from public,anon,authenticated;
