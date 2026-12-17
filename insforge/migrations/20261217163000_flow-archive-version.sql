create function public.flow_archive(p_resource text,p_id uuid,p_restore boolean,p_archived_at bigint) returns bigint
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  owner_id uuid := auth.uid();
  stamp bigint;
  tombstone bigint;
  changed bigint;
begin
  if not public.flow_ready() then raise insufficient_privilege; end if;
  if p_resource is null or p_resource not in ('tasks','notes','templates','habits','habit_check_ins',
    'goals','calendar_events','memories','nags','flow_items') or p_restore is null or p_id is null
    then raise invalid_parameter_value; end if;
  execute format('select deleted_at from public.%I where id = $1 and user_id = $2 for update',p_resource)
    into tombstone using p_id,owner_id;
  get diagnostics changed = row_count;
  if changed <> 1 or p_restore <> (tombstone is not null) then raise no_data_found; end if;
  stamp := floor(extract(epoch from clock_timestamp())*1000);
  if p_restore and (tombstone is distinct from p_archived_at or stamp < tombstone) then
    raise serialization_failure;
  end if;
  if p_restore and stamp - tombstone >= 300000 then
    raise exception 'expired' using errcode = 'PT410';
  end if;
  -- Keep the lock through this clock tick if an immediate restore could
  -- otherwise reuse the same millisecond on re-archive. updated_at may
  -- come from a client clock, so it cannot determine the expiry time.
  if p_restore and stamp = tombstone then perform pg_sleep(0.001); end if;
  if p_restore and p_resource = 'tasks' then
    perform public.flow_check_task_links(t) from public.tasks t where user_id=owner_id and id=p_id;
  elsif p_restore and p_resource = 'habit_check_ins' then
    perform from public.habits h join public.habit_check_ins c on c.habit_id=h.id and c.user_id=h.user_id
      where c.user_id=owner_id and c.id=p_id and h.deleted_at is null for share of h;
    if not found then raise no_data_found; end if;
  end if;
  execute format('update public.%I set deleted_at = $1, updated_at = greatest(updated_at+1,$2) %s
    where id = $3 and user_id = $4',p_resource,
    case when p_resource = 'nags' then ',enabled=false' else '' end)
    using case when p_restore then null::bigint else stamp end,stamp,p_id,owner_id;
  get diagnostics changed = row_count;
  if changed <> 1 then raise no_data_found; end if;
  return stamp;
end $$;

revoke execute on function public.flow_archive(text,uuid,boolean,bigint) from public,anon;
grant execute on function public.flow_archive(text,uuid,boolean,bigint) to authenticated;

-- Existing archive calls still work. A legacy unversioned restore fails closed.
create or replace function public.flow_archive(p_resource text,p_id uuid,p_restore boolean) returns bigint
language sql security invoker set search_path = pg_catalog, pg_temp as $$
  select public.flow_archive(p_resource,p_id,p_restore,null::bigint)
$$;
