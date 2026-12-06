-- One transaction per planner action. The signed-in caller remains subject to table RLS.
create function public.write_time_block(
  p_action text,
  p_id uuid,
  p_expected_updated_at bigint default null,
  p_local_date date default null,
  p_title text default null,
  p_start_minute integer default null,
  p_duration_minutes integer default null,
  p_starts_at_ms bigint default null,
  p_ends_at_ms bigint default null,
  p_kind text default null,
  p_status text default null,
  p_task_id uuid default null,
  p_habit_id uuid default null
) returns uuid
language plpgsql security invoker set search_path = pg_catalog
as $$
declare
  owner_id uuid := auth.uid();
  block public.time_blocks%rowtype;
  plan_id uuid;
  inserted_id uuid;
  now_ms bigint := floor(extract(epoch from clock_timestamp()) * 1000)::bigint;
begin
  if owner_id is null or not coalesce(public.account_is_active(), false) then
    raise exception 'An approved account is required' using errcode = '42501';
  end if;
  if p_id is null or p_action is null or p_action not in ('create', 'edit', 'status', 'remove') then
    raise exception 'Invalid planner action' using errcode = '22023';
  end if;
  if p_action in ('create', 'edit') then
    p_title := btrim(p_title);
    if p_title is null or p_title !~ '[^[:space:]]' or p_start_minute is null
      or p_start_minute not between 0 and 1439 or p_duration_minutes is null
      or p_duration_minutes not between 5 and 720 or p_starts_at_ms is null
      or p_ends_at_ms is null or p_ends_at_ms <= p_starts_at_ms or p_kind is null
      or p_kind not in ('focus', 'task', 'habit', 'break', 'other') then
      raise exception 'Invalid block details' using errcode = '22023';
    end if;
  end if;
  if p_action = 'status' and (p_status is null or p_status not in ('planned','done','skipped')) then
    raise exception 'Invalid block status' using errcode = '22023';
  end if;
  if p_action <> 'create' and p_expected_updated_at is null then
    raise exception 'The original block version is required' using errcode = '22023';
  end if;
  if p_action = 'create' then
    if p_local_date is null or not isfinite(p_local_date) then
      raise exception 'Invalid local date' using errcode = '22023';
    end if;
    if p_task_id is not null then
      perform 1 from public.tasks where id = p_task_id and user_id = owner_id and deleted_at is null for share;
      if not found then raise exception 'Task unavailable' using errcode = 'P0002'; end if;
    end if;
    if p_habit_id is not null then
      perform 1 from public.habits where id = p_habit_id and user_id = owner_id and deleted_at is null for share;
      if not found then raise exception 'Habit unavailable' using errcode = 'P0002'; end if;
    end if;
    select id into plan_id from public.day_plans
      where user_id = owner_id and local_date = p_local_date and deleted_at is null for share;
    insert into public.time_blocks (
      id, user_id, day_plan_id, local_date, title, start_minute, duration_minutes,
      starts_at_ms, ends_at_ms, kind, task_id, habit_id, status, source, created_at, updated_at
    ) values (
      p_id, owner_id, plan_id, p_local_date, p_title, p_start_minute, p_duration_minutes,
      p_starts_at_ms, p_ends_at_ms, p_kind, p_task_id, p_habit_id, 'planned', 'user', now_ms, now_ms
    ) on conflict (id) do nothing returning id into inserted_id;
    if inserted_id is not null then return inserted_id; end if;
  end if;

  select * into block from public.time_blocks where user_id = owner_id and id = p_id for update;
  if not found then raise exception 'Block unavailable' using errcode = 'P0002'; end if;
  if block.deleted_at is not null then
    if p_action = 'remove' then return p_id; end if;
    raise exception 'Block unavailable' using errcode = 'P0002';
  end if;
  if p_action in ('create','edit') and
    row(block.title, block.start_minute, block.duration_minutes, block.starts_at_ms, block.ends_at_ms, block.kind)
    is not distinct from row(p_title, p_start_minute, p_duration_minutes, p_starts_at_ms, p_ends_at_ms, p_kind)
    and (p_action = 'edit' or row(block.local_date, block.task_id, block.habit_id, block.source)
      is not distinct from row(p_local_date, p_task_id, p_habit_id, 'user'::text)) then
    return p_id;
  end if;
  if p_action = 'status' and block.status = p_status then return p_id; end if;
  if p_action = 'create' or block.updated_at <> p_expected_updated_at then
    raise exception 'Block changed; refresh and try again' using errcode = '40001';
  end if;
  now_ms := greatest(now_ms, block.updated_at + 1);
  if p_action = 'edit' then
    update public.time_blocks set title = p_title, start_minute = p_start_minute,
      duration_minutes = p_duration_minutes, starts_at_ms = p_starts_at_ms, ends_at_ms = p_ends_at_ms,
      kind = p_kind, updated_at = now_ms where id = p_id and user_id = owner_id;
  elsif p_action = 'status' then
    update public.time_blocks set status = p_status, updated_at = now_ms where id = p_id and user_id = owner_id;
  else
    update public.time_blocks set deleted_at = now_ms, updated_at = now_ms where id = p_id and user_id = owner_id;
  end if;
  if not found then
    raise exception 'Block unavailable' using errcode = 'P0002';
  end if;
  return p_id;
end;
$$;

revoke all on function public.write_time_block(text, uuid, bigint, date, text, integer, integer, bigint, bigint, text, text, uuid, uuid) from public, anon;
grant execute on function public.write_time_block(text, uuid, bigint, date, text, integer, integer, bigint, bigint, text, text, uuid, uuid) to authenticated;
