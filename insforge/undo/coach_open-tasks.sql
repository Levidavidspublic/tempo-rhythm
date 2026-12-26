-- Undo for 20261228120000_coach-open-tasks.sql: the function as 20261225170500_self-import.sql made it.
create or replace function public.flow_coach(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare reply jsonb := public.coach_ops(u,op,a);
begin
  if op = 'remember' and reply ? 'memory' then
    update public.self_items set mine=true where user_id=u and kind='memory' and ref=(reply#>>'{memory,id}')::uuid;
  end if;
  return reply;
end $$;
