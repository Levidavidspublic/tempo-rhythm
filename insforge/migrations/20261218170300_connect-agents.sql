create table public.connect_jobs(
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null,
 task_id uuid not null,
 connection_id uuid not null,
 path text not null,
 input jsonb not null,
 state text not null check(state in ('waiting','running','needs you','done','declined','unknown')),
 result text,
 request_id text,
 version integer not null default 1,
 created_at timestamptz not null default clock_timestamp(),
 updated_at timestamptz not null default clock_timestamp(),
 foreign key(user_id,task_id) references public.tasks(user_id,id) on delete cascade,
 foreign key(user_id,connection_id) references public.connections(user_id,id) on delete cascade
);
create index connect_jobs_by_task on public.connect_jobs(user_id,task_id,created_at desc);
alter table public.connect_jobs enable row level security;
revoke all on public.connect_jobs from public,anon,authenticated;

create function public.connect_job(u uuid,op text,a jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare j public.connect_jobs; task uuid:=(a->>'task')::uuid; title text;
begin
 if not public.connect_allowed(u) then raise insufficient_privilege; end if;
 select t.title into strict title from public.tasks t where t.id=task and t.user_id=u and t.deleted_at is null;
 if op='queue' then
   insert into public.connect_jobs(user_id,task_id,connection_id,path,input,state)
     values(u,task,(a->>'connection')::uuid,a->>'path',jsonb_build_object(a->>'field',title),
       case when (a->>'read')::boolean then 'waiting' else 'needs you' end) returning * into j;
 elsif op='claim' then
   update public.connect_jobs set state='running',version=version+1,updated_at=clock_timestamp()
     where user_id=u and task_id=task and id=(a->>'id')::uuid and version=(a->>'version')::int
       and connection_id=(a->>'connection')::uuid
       and (state='waiting' or (state='needs you' and a->>'decision'='yes'))
     returning * into strict j;
   return jsonb_build_object('path',j.path,'input',j.input,'request',j.request_id,'version',j.version);
 elsif op='decline' then
   update public.connect_jobs set state='declined',version=version+1,updated_at=clock_timestamp()
     where user_id=u and task_id=task and id=(a->>'id')::uuid and version=(a->>'version')::int
       and state in ('waiting','needs you') returning * into strict j;
 elsif op='finish' then
   update public.connect_jobs set state=a->>'state',result=a->>'result',request_id=a->>'request',
     version=version+1,updated_at=clock_timestamp()
     where user_id=u and task_id=task and id=(a->>'id')::uuid and version=(a->>'version')::int
       and state='running' returning * into strict j;
 elsif op='list' then
   update public.connect_jobs set state='unknown',result='Check Executor before trying again.'
     where user_id=u and task_id=task and state='running' and updated_at<clock_timestamp()-interval '10 minutes';
 else raise invalid_parameter_value;
 end if;
 return jsonb_build_object('jobs',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'path',x.path,
   'state',x.state,'input',x.input,'result',x.result,'version',x.version) order by x.created_at desc)
   from (select * from public.connect_jobs where user_id=u and task_id=task order by created_at desc limit 30)x),'[]'));
end $$;
revoke execute on function public.connect_job(uuid,text,jsonb) from public,anon,authenticated;
