-- Undo with insforge/undo/stop_all-agents.sql.
-- Stop all also ends what a connected agent still has to do, and the answers that room agents are giving.
-- Both come in the same step as the person's own jobs. The answer names them only when there were any.
alter function public.flow_jobs(uuid,text,jsonb) rename to jobs_before_stop_agents;

create function public.flow_jobs(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare
  reply jsonb:=public.jobs_before_stop_agents(u,op,a);
  place uuid;
  n int;
  answers int:=0;
begin
  if op<>'stopAll' or reply ? 'error' then return reply; end if;
  -- The links are held as in every other step of a connected agent, so none can take or finish work in between.
  perform 1 from public.agent_links where user_id=u and not stopped and expires>clock_timestamp() order by id for update;
  -- "done" without words: the person ended it. The inbox and the wake-ups pass by such work, and a late result is refused.
  insert into public.agent_letters(link,kind,job)
    select link,'done',job from (
      select distinct on (e.link,e.job) e.link,e.job,e.kind from public.agent_letters e
        join public.agent_links l on l.id=e.link
        where l.user_id=u and not l.stopped and l.expires>clock_timestamp() and e.job is not null
        order by e.link,e.job,e.sent desc,e.id desc
    ) newest where kind<>'done';
  get diagnostics n = row_count;
  if n>0 then reply:=reply||jsonb_build_object('connected',n); end if;
  -- The room's own Stop. Without access no room agent works, and the room would refuse.
  if public.connect_allowed(u) then
    for place in select distinct room_id from public.room_agents
      where user_id=u and deleted_at is null and turns<>'{}' order by room_id
    loop
      answers:=answers+jsonb_array_length(public.room(u,'stop',jsonb_build_object('room',place))->'turns');
    end loop;
    if answers>0 then reply:=reply||jsonb_build_object('rooms',answers); end if;
  end if;
  return reply;
end $$;
revoke all on function public.flow_jobs(uuid,text,jsonb) from public,anon,authenticated;
