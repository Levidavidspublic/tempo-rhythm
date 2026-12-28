-- Tempo prototype P15: the Needs-you list. One read-only function that lists Executor jobs
-- (PR #2331 connect_jobs) waiting for a yes, across all of a person's tasks, so they show in one
-- list with the room cards. Additive only: no table, column or existing function changes.
-- Service role only, like connect_job(): the server passes `u` from the session.
--   connect_needs_you(u, a) → {jobs:[{id, task, task_title, path, result, version, created_at}]}
--   oldest first, up to 100. Jobs of deleted tasks are left out. `a` is reserved for later filters.
create or replace function public.connect_needs_you(u uuid, a jsonb default '{}'::jsonb) returns jsonb
language plpgsql stable set search_path=pg_catalog,pg_temp as $$
begin
 if u is null or not public.connect_allowed(u) then raise insufficient_privilege; end if;
 return jsonb_build_object('jobs',coalesce((select jsonb_agg(jsonb_build_object(
     'id',j.id,'task',j.task_id,'task_title',t.title,'path',j.path,'result',j.result,
     'version',j.version,'created_at',j.created_at) order by j.created_at,j.id)
   from (select * from public.connect_jobs where user_id=u and state='needs you'
     order by created_at,id limit 100) j
   join public.tasks t on t.user_id=u and t.id=j.task_id and t.deleted_at is null),'[]'::jsonb));
end $$;
revoke execute on function public.connect_needs_you(uuid,jsonb) from public,anon,authenticated;
