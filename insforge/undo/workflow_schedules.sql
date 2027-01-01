-- Keep the choices and every saved step. A later upgrade must not re-arm them.
drop function public.workflow_clock(uuid,text,jsonb);
drop function public.workflow_next(jsonb,timestamptz);
drop trigger if exists workflow_unschedule on public.workflows;
drop function public.workflow_unschedule();
drop index if exists public.workflow_due;
do $$
begin
  if exists(select from information_schema.columns where table_schema='public' and table_name='workflows' and column_name='schedule_due') then
    update public.workflows set schedule_due=null,schedule_revision=schedule_revision+1;
  end if;
end $$;
create or replace function public.crew(u uuid, h text, op text, a jsonb) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare reply jsonb:=public.crew_before_workflows(u,h,op,a);
begin
  if h is null and op='stopAll' and not reply ? 'status' then
    update public.workflow_steps s set state='done',answer=t.answer from public.crew_tasks t
      where s.user_id=u and s.state in ('working','yes') and t.uid=u and t.id=s.task and t.answer is not null;
    update public.workflow_steps s set state='stopped' from public.workflow_runs r
      where s.user_id=u and r.user_id=u and r.id=s.run and r.state='working' and s.state in ('waiting','working','yes');
    update public.workflow_runs r set hold=null,ended_at=clock_timestamp(),state=case when exists(
      select from public.workflow_steps s where s.user_id=u and s.run=r.id and s.state<>'done') then 'stopped' else 'done' end
      where r.user_id=u and r.state='working';
  end if;
  return reply;
end $$;
revoke all on function public.crew(uuid,text,text,jsonb) from public,anon,authenticated;
