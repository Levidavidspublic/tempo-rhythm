-- Undo with insforge/undo/room_handover.sql.
-- Stop wins over a hand-over from one room agent to the next. Between the answer that names the next agent and the start
-- of that agent nobody works, so a Stop in that moment found nothing to end and the next one started after it.
-- Every agent counts its stops. An answer brings the counts of its moment along, and the next agent starts only while its
-- own is still the same. All three hold the locks of Stop, so it makes no difference which of them comes first.
-- handed: the open turns that another agent started.
alter table public.room_agents add column stops bigint not null default 0,
  add column handed text[] not null default '{}';
alter function public.room(uuid,text,jsonb) rename to room_before_handover;
alter function public.flow_jobs(uuid,text,jsonb) rename to jobs_before_handover;

create function public.room(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare
  rid uuid;
  t record;
  reply jsonb;
  more jsonb;
  counts jsonb;
begin
  if op='stop' and a->>'turn_id' is null then
    reply:=public.room_before_handover(u,op,a);
    rid:=coalesce(a->>'room',a->>'id')::uuid;
    -- A new question that came while Stop waited goes on. A hand-over that started then belongs to what was stopped.
    for t in select g.handle,k.turn from public.room_agents g, jsonb_object_keys(g.turns) k(turn)
      where g.user_id=u and g.room_id=rid and g.deleted_at is null and k.turn=any(g.handed)
        and (a->>'handle' is null or g.handle=a->>'handle')
    loop
      more:=public.room_before_handover(u,'stop',jsonb_build_object('room',rid,'handle',t.handle,'turn_id',t.turn))->'turns';
      reply:=jsonb_set(reply,'{turns}',(reply->'turns')||more);
    end loop;
    update public.room_agents set stops=stops+1
      where user_id=u and room_id=rid and deleted_at is null and (a->>'handle' is null or handle=a->>'handle');
    return reply;
  end if;
  if op='set_status' and a->>'status'='working' and a ? 'stops' then
    rid:=coalesce(a->>'room',a->>'id')::uuid;
    -- The same order as everywhere: all agents of the room, by id.
    perform 1 from public.room_agents where user_id=u and room_id=rid and deleted_at is null order by id for update;
    if exists(select from public.room_agents where user_id=u and room_id=rid and deleted_at is null
      and id=(a->>'agent_id')::uuid and stops<>(a->>'stops')::bigint) then return '{"ok":false,"error":"stopped"}'; end if;
    reply:=public.room_before_handover(u,op,a-'stops');
    if (reply->>'ok')::boolean then
      update public.room_agents set handed=array(select h from unnest(handed) h where turns ? h)||(a->>'turn_id')
        where user_id=u and room_id=rid and deleted_at is null and id=(a->>'agent_id')::uuid;
    end if;
    return reply;
  end if;
  reply:=public.room_before_handover(u,op,a);
  if op='post' and a->>'sender_kind'='agent' and jsonb_typeof(reply->'message')='object' then
    -- Read after the answer is saved, while its locks are still held.
    select jsonb_object_agg(id,stops) into counts from public.room_agents
      where user_id=u and room_id=coalesce(a->>'room',a->>'id')::uuid and deleted_at is null;
    return reply||jsonb_build_object('stops',counts);
  end if;
  return reply;
end $$;

create function public.flow_jobs(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,pg_temp as $$
begin
  if op='stopAll' then
    -- First, and in every room: where nobody works a hand-over can be on its way. What started before is ended below.
    perform 1 from public.room_agents where user_id=u and deleted_at is null order by room_id,id for update;
    update public.room_agents set stops=stops+1 where user_id=u and deleted_at is null;
  end if;
  return public.jobs_before_handover(u,op,a);
end $$;
revoke all on function public.room(uuid,text,jsonb),public.flow_jobs(uuid,text,jsonb) from public,anon,authenticated;
