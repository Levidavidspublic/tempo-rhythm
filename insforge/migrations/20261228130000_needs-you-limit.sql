create or replace function public.connect_needs_you(u uuid, a jsonb default '{}'::jsonb) returns jsonb
language plpgsql stable set search_path=pg_catalog,pg_temp as $$
begin
 if u is null or not public.connect_allowed(u) then raise insufficient_privilege; end if;
 return jsonb_build_object('jobs',coalesce((select jsonb_agg(jsonb_build_object(
     'id',j.id,'task',j.task_id,'task_title',j.title,'path',j.path,'result',j.result,
     'version',j.version,'created_at',j.created_at) order by j.created_at,j.id)
   from (select job.*,t.title from public.connect_jobs job
     join public.tasks t on t.user_id=job.user_id and t.id=job.task_id and t.deleted_at is null
     where job.user_id=u and job.state='needs you'
     order by job.created_at,job.id limit 100) j),'[]'::jsonb));
end $$;
revoke execute on function public.connect_needs_you(uuid,jsonb) from public,anon,authenticated;
