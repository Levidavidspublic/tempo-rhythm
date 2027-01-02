-- Keep the app and scheduler stopped from undo through reapply so no writes intervene.
-- Undo: restore_days.sql. Recover only the last snapshot and only if
-- nobody replaced or cleared the deadline while older code was running.
do $$
begin
  if to_regclass('public.tasks_due_day_undone') is null then return; end if;
  lock table public.flow_proposals, public.tasks in access exclusive mode;
  alter table public.tasks_due_day_undone add column if not exists restore boolean not null default false;
  update public.tasks t set due_on=s.due_on from public.tasks_due_day_undone s
    where s.restore and t.id=s.task_id and t.user_id=s.user_id and t.due_on is null and t.due_at=s.due_at;
  update public.tasks_due_day_undone set restore=false where restore;
  if to_regclass('public.named_day_decisions') is null then return; end if;

  -- A decision accepted by the older validator already has a task.
  update public.tasks t set due_on=(p.due_payload_undo->>'dueOn')::date
    from public.named_day_decisions p
    where p.status='accepted' and t.id=p.saved_id and t.user_id=p.user_id
      and p.payload=p.due_payload_undo-'dueOn' and t.due_on is null and t.due_at=(p.payload->>'dueAt')::bigint;
  -- The proposal table may have been recreated, or only the day rolled back.
  insert into public.flow_proposals as live(id,user_id,kind,title,payload,confidence,why,from_area,from_id,
    status,saved_id,undo_until,created_at,updated_at)
    select id,user_id,kind,title,due_payload_undo,confidence,why,from_area,from_id,
      status,saved_id,undo_until,created_at,updated_at from public.named_day_decisions
    where status='pending' and payload=due_payload_undo-'dueOn'
    on conflict(id) do update set payload=excluded.payload
      where live.user_id=excluded.user_id and live.status='pending' and live.payload=excluded.payload-'dueOn';
  update public.named_day_decisions set due_payload_undo=null;
  drop view public.named_day_decisions;
end $$;
