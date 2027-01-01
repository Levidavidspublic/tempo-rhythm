-- Undo with insforge/undo/jobs_limits.sql. A limitation is not an executable step.
alter table public.harness_runs add column if not exists limitation text;

create or replace function public.jobs_json(r public.harness_runs) returns jsonb
language sql stable set search_path=pg_catalog,pg_temp as $$
 select jsonb_build_object('id',r.id,'goal',r.goal,'doneWhen',r.done_when,'plan',r.plan,
   'status',r.status,'completed',r.completed,'version',r.version,'createdAt',r.created_at,'updatedAt',r.updated_at,
   'pauseReason',r.pause_reason,'deferred',r.deferred,'limitation',r.limitation)
$$;

-- Keep the existing owner checks, state transitions and leases in one place.
alter function public.flow_jobs(uuid,text,jsonb) rename to jobs_checkpoint;
create function public.flow_jobs(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare
 reply jsonb := public.jobs_checkpoint(u,op,a);
 saved public.harness_runs;
begin
 if reply ? 'error' then return reply; end if;
 if op='start' and a->>'limitation' is not null then
   update public.harness_runs set limitation=a->>'limitation'
     where user_id=u and id=(reply#>>'{run,id}')::uuid returning * into strict saved;
   return jsonb_build_object('run',public.jobs_json(saved));
 elsif op='_claim' then
   select jsonb_build_object('work',coalesce(jsonb_agg(
     item || jsonb_build_object('limitation',r.limitation) order by n),'[]')) into reply
   from jsonb_array_elements(reply->'work') with ordinality as work(item,n)
   join public.harness_runs r on r.id=(item->>'id')::uuid and r.user_id=(item->>'owner')::uuid;
 end if;
 return reply;
end $$;
revoke execute on function public.flow_jobs(uuid,text,jsonb) from public, anon, authenticated;
