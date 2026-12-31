-- One overview of a person's agents. Undo with insforge/undo/part_agentroom.sql.
-- Read only, and only what no existing function can say: calls to outside tools across all tasks,
-- which room agents live outside Tempo, and whether the account that asks is itself an agent.
-- Never returns an address, a key, a request id or the reference of a connection.
create function public.part_agentroom(u uuid, op text, a jsonb) returns jsonb
language plpgsql stable security invoker set search_path=pg_catalog,pg_temp as $$
begin
 if u is null then raise insufficient_privilege; end if;
 if not public.connect_allowed(u) then return '{"error":"approval"}'; end if;
 if op is distinct from 'read' then return '{"error":"validation"}'; end if;
 -- An agent account sees itself and nothing else, not even what its own account holds.
 if exists(select from public.account_gate where user_id=u and legacy_convex_id like 'agent:%')
   or exists(select from public.agent_accounts where user_id=u) then
   return jsonb_build_object('self',jsonb_build_object('seen',(select seen_at from public.agent_accounts where user_id=u)));
 end if;
 return jsonb_build_object(
   'rooms',(select coalesce(jsonb_agg(jsonb_build_object('room',g.room_id,'handle',g.handle,'outside',g.kind<>'builtin',
       'seen',(select floor(extract(epoch from max(m.created_at))*1000)::bigint from public.room_messages m
         where m.user_id=u and m.room_id=g.room_id and m.sender_kind='agent' and m.sender_handle=g.handle
           and m.created_at>=g.created_at)) order by g.created_at,g.id),'[]')
     from public.room_agents g join public.rooms r on r.user_id=u and r.id=g.room_id and r.archived_at is null
     where g.user_id=u and g.deleted_at is null),
   'connection',(select jsonb_build_object('status',c.status,'since',c.connected_at) from public.connections c
     where c.user_id=u and c.provider='executor' and c.deleted_at is null order by c.updated_at desc,c.id limit 1),
   'calls',(select coalesce(jsonb_agg(to_jsonb(x) order by x.path,x.at desc),'[]') from (
     select j.path,j.task_id as task,t.title,
       -- The same ten minutes after which the task itself says that nothing was confirmed.
       case when j.state='running' and j.updated_at<clock_timestamp()-interval '10 minutes' then 'unknown' else j.state end as state,
       case when j.state in ('done','needs you') then left(j.result,8000) end as result,
       floor(extract(epoch from j.updated_at)*1000)::bigint as at,
       row_number() over (partition by j.path,j.state order by j.updated_at desc,j.id) as n,
       count(*) over (partition by j.path,j.state) as total
     from public.connect_jobs j join public.tasks t on t.user_id=u and t.id=j.task_id and t.deleted_at is null
     where j.user_id=u) x where x.n=1));
end $$;
revoke all on function public.part_agentroom(uuid,text,jsonb) from public,anon,authenticated;
