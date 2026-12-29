-- A journal page is ordered by immutable creation time, independent of review state.
create index crew_activity_by_task on public.crew_events(uid,task,seq);
create index crew_history_order on public.crew_tasks(uid,created,id);

create function public.crew_history(u uuid, before_id uuid, restrict_id uuid)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare
  board jsonb;
  boundary timestamptz;
  ids uuid[];
begin
  -- Same account gate, expiration sweep and per-owner lock as an offer.
  board := public.crew(u,null,'list','{}');
  if board ? 'status' then return board; end if;
  if restrict_id is not null then
    update public.crew_agents set delegate=false
      where uid=u and id=restrict_id and digest is not null and delegate;
    if not found then return '{"status":404}'; end if;
    insert into public.crew_events(uid,action,detail)
      values(u,'restrict',jsonb_build_object('agent',restrict_id));
    return '{"restricted":true}';
  end if;
  if before_id is not null then
    select created into boundary from public.crew_tasks where uid=u and id=before_id;
    if not found then return '{"status":404}'; end if;
  end if;
  ids := array(select id from public.crew_tasks where uid=u
    and (before_id is null or (created,id)<(boundary,before_id))
    order by created desc,id desc limit 26);
  return jsonb_build_object(
    'agents',board->'agents',
    'before',case when cardinality(ids)>25 then ids[25] end,
    'tasks',array(select jsonb_build_object(
        'id',t.id,'sender',t.sender,'worker',t.worker,'state',t.state,'answer',t.answer,
        'brief',t.brief-'messageId'-'contextId','created',t.created,'due',t.due,
        'parentTitle',p.brief->>'deliverable')
      from public.crew_tasks t left join public.crew_tasks p on p.uid=u and p.id=t.parent
      where t.uid=u and t.id=any(ids[1:25]) order by t.created desc,t.id desc),
    'events',array(select to_jsonb(e)-'uid'-'detail' from public.crew_events e
      where e.uid=u and e.task=any(ids[1:25]) order by e.seq desc));
end $$;
revoke all on function public.crew_history(uuid,uuid,uuid) from public,anon,authenticated;
