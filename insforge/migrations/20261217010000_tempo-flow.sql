-- Tempo Flow. Run after the existing InsForge migrations in a single transaction.
-- Only the provider's verified flag is authoritative. The gate's legacy copy can lag.
create function public.flow_admitted() returns boolean
language sql stable security definer set search_path = pg_catalog, pg_temp as $$
  select public.account_is_active() and exists(select from auth.users where id = auth.uid() and email_verified is true)
$$;
create function public.flow_ready() returns boolean
language sql stable security definer set search_path = pg_catalog, pg_temp as $$
  select public.flow_admitted() and exists (
    select from public.profiles where user_id = auth.uid() and onboarded_at is not null
  )
$$;
revoke execute on function public.flow_admitted(), public.flow_ready() from public, anon;
grant execute on function public.flow_admitted(), public.flow_ready() to authenticated;

-- Existing approved accounts can predate profile creation. Never overwrite
-- a concurrent onboarding write, and never accept an owner from the client.
create function public.flow_ensure_profile() returns uuid
language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
declare
  stamp bigint := floor(extract(epoch from clock_timestamp())*1000);
begin
  if not public.flow_admitted() then raise insufficient_privilege; end if;
  insert into public.profiles(user_id,created_at,updated_at)
    values(auth.uid(),stamp,stamp) on conflict (user_id) do nothing;
  return auth.uid();
end $$;
revoke execute on function public.flow_ensure_profile() from public,anon;
grant execute on function public.flow_ensure_profile() to authenticated;

create table public.flow_items (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('routine','module','card')),
  title text not null check (length(title) between 1 and 200 and title ~ '[^[:space:]]'),
  body text not null check (length(body) between 1 and 20000 and body ~ '[^[:space:]]'),
  enabled boolean not null,
  created_at bigint not null,
  updated_at bigint not null,
  deleted_at bigint
);
create index flow_items_owner_kind_live on public.flow_items(user_id,kind,id) where deleted_at is null;
alter table public.flow_items enable row level security;
create policy flow_items_owner on public.flow_items for all to authenticated
  using (user_id = (select auth.uid()) and deleted_at is null and (select public.flow_ready()))
  with check (user_id = (select auth.uid()) and deleted_at is null and (select public.flow_ready()));

-- An ordered batch digest detects changed partial retries without retaining a second
-- copy of the proposal or exposing provenance through table grants.
alter table public.tasks add column flow_plan_digest bytea default null;

-- Limit the default InsForge grants on the new table only.
revoke all on public.flow_items from public,anon,authenticated;
grant select, insert (id,user_id,kind,title,body,enabled,created_at,updated_at),
  update (title,body,enabled,updated_at) on public.flow_items to authenticated;

create function public.flow_stamp() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  stamp bigint := floor(extract(epoch from clock_timestamp())*1000);
begin
  if tg_op = 'INSERT' then new.created_at := stamp;
  else stamp := greatest(stamp,old.updated_at+1);
  end if;
  new.updated_at := stamp;
  return new;
end $$;
revoke execute on function public.flow_stamp() from public,anon,authenticated;
create trigger flow_stamp before insert or update on public.flow_items
  for each row execute function public.flow_stamp();

create function public.flow_add_plan(p_rows jsonb) returns uuid[]
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  owner_id uuid := auth.uid();
  ids uuid[] := '{}';
  item jsonb;
  key uuid;
  digest bytea;
  stamp bigint := floor(extract(epoch from clock_timestamp())*1000);
begin
  if not public.flow_ready() then raise insufficient_privilege; end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) not between 1 and 100
    then raise invalid_parameter_value; end if;
  digest := sha256(convert_to(p_rows::text,'UTF8'));
  for item in select value from jsonb_array_elements(p_rows) loop
    if jsonb_typeof(item) <> 'object' or not (item ?& array['id','title','due_at'])
      or item - array['id','title','due_at'] <> '{}'
      or jsonb_typeof(item->'id') <> 'string' or (item->>'id')::uuid::text <> item->>'id'
      or jsonb_typeof(item->'title') <> 'string' or length(item->>'title') not between 1 and 500
      or item->>'title' !~ '[^[:space:]]' or jsonb_typeof(item->'due_at') <> 'number'
      or item->>'due_at' !~ '^-?[0-9]+$' or abs((item->>'due_at')::numeric) > 9007199254740991
      then raise invalid_parameter_value; end if;
    key := (item->>'id')::uuid;
    if key = any(ids) then raise unique_violation; end if;
    ids := array_append(ids,key);
    insert into public.tasks(id,user_id,title,status,priority,due_at,created_at,updated_at,flow_plan_digest)
      values(key,owner_id,item->>'title','todo','medium',(item->>'due_at')::bigint,stamp,stamp,digest)
      on conflict (id) do nothing;
    if not found then
      perform from public.tasks where id = key and user_id = owner_id
        and deleted_at is null and flow_plan_digest = digest
        and title = item->>'title' and due_at = (item->>'due_at')::bigint for share;
      if not found then raise unique_violation; end if;
    end if;
    stamp := stamp + 1;
  end loop;
  return ids;
end $$;

-- Links must still be live when the write commits. Keep these locks local to
-- Flow transactions, including restores, without triggers on legacy tables.
create function public.flow_check_task_links(t public.tasks) returns void
language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
begin
  if not public.flow_ready() or t.user_id is distinct from auth.uid() then raise insufficient_privilege; end if;
  if t.parent_task_id is not null then
    perform from public.tasks where user_id = auth.uid() and id = t.parent_task_id
      and id <> t.id and deleted_at is null for share;
    if not found then raise no_data_found; end if;
  end if;
  if t.project_id ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    perform from public.notes where user_id = auth.uid() and id = t.project_id::uuid
      and page_type = 'project' and deleted_at is null for share;
    if not found then raise no_data_found; end if;
  end if;
end $$;

create function public.flow_save_linked(p_resource text,p_id uuid,p_patch boolean,p_fields jsonb)
returns uuid language plpgsql security invoker set search_path = pg_catalog, pg_temp as $$
declare
  t public.tasks%rowtype;
  d public.day_plans%rowtype;
  linked uuid;
  stamp bigint := floor(extract(epoch from clock_timestamp())*1000);
begin
  if not public.flow_ready() then raise insufficient_privilege; end if;
  if p_id is null or p_patch is null or jsonb_typeof(p_fields) is distinct from 'object'
    then raise invalid_parameter_value; end if;
  if p_resource = 'tasks' then
    if p_fields - array['title','description','status','priority','energy','time_estimate','flexibility',
      'due_at','completed_at','project_id','project_name','parent_task_id','checklist'] <> '{}'
      then raise invalid_parameter_value; end if;
    if p_patch then
      select * into strict t from public.tasks where user_id=auth.uid() and id=p_id and deleted_at is null for update;
    end if;
    t := jsonb_populate_record(t,p_fields);
    if t.status <> 'done' then t.completed_at := null;
    elsif t.completed_at is null then t.completed_at := stamp;
    end if;
    t.id := p_id;
    t.user_id := auth.uid();
    if t.title !~ '[^[:space:]]' then raise check_violation; end if;
    perform public.flow_check_task_links(t);
    if p_patch then
      update public.tasks set title=t.title,description=t.description,status=t.status,priority=t.priority,
        energy=t.energy,time_estimate=t.time_estimate,flexibility=t.flexibility,due_at=t.due_at,
        completed_at=t.completed_at,project_id=t.project_id,project_name=t.project_name,
        parent_task_id=t.parent_task_id,checklist=t.checklist,updated_at=greatest(updated_at+1,stamp)
        where user_id=auth.uid() and id=p_id;
    else
      insert into public.tasks(id,user_id,title,description,status,priority,energy,time_estimate,flexibility,
        due_at,completed_at,project_id,project_name,parent_task_id,checklist,created_at,updated_at)
        values(p_id,auth.uid(),t.title,t.description,t.status,t.priority,t.energy,t.time_estimate,t.flexibility,
          t.due_at,t.completed_at,t.project_id,t.project_name,t.parent_task_id,t.checklist,stamp,stamp);
    end if;
  elsif p_resource = 'day_plans' then
    if p_fields - array['local_date','timezone','intention','top_task_ids','energy','status','committed_at','reflection'] <> '{}'
      then raise invalid_parameter_value; end if;
    if p_patch then
      select * into strict d from public.day_plans where user_id=auth.uid() and id=p_id and deleted_at is null for update;
    end if;
    d := jsonb_populate_record(d,p_fields);
    if d.timezone is not null and not exists(select from pg_timezone_names where name=d.timezone)
      then raise check_violation; end if;
    if cardinality(d.top_task_ids) <> (select count(distinct x) from unnest(d.top_task_ids) x)
      then raise check_violation; end if;
    for linked in select unnest(d.top_task_ids) order by 1 loop
      perform from public.tasks where user_id=auth.uid() and id=linked and deleted_at is null for share;
      if not found then raise no_data_found; end if;
    end loop;
    if p_patch then
      update public.day_plans set local_date=d.local_date,timezone=d.timezone,intention=d.intention,
        top_task_ids=d.top_task_ids,energy=d.energy,status=d.status,committed_at=d.committed_at,
        reflection=d.reflection,updated_at=greatest(updated_at+1,stamp) where user_id=auth.uid() and id=p_id;
    else
      insert into public.day_plans(id,user_id,local_date,timezone,intention,top_task_ids,energy,status,
        committed_at,reflection,created_at,updated_at) values(p_id,auth.uid(),d.local_date,d.timezone,
        d.intention,d.top_task_ids,d.energy,d.status,d.committed_at,d.reflection,stamp,stamp);
    end if;
  else raise invalid_parameter_value;
  end if;
  return p_id;
end $$;
revoke execute on function public.flow_check_task_links(public.tasks), public.flow_save_linked(text,uuid,boolean,jsonb)
  from public,anon;
grant execute on function public.flow_check_task_links(public.tasks), public.flow_save_linked(text,uuid,boolean,jsonb)
  to authenticated;

create function public.flow_archive(p_resource text,p_id uuid,p_restore boolean) returns bigint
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
  if p_restore and stamp - tombstone >= 300000 then
    raise exception 'expired' using errcode = 'PT410';
  end if;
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

create function public.flow_connection_status() returns text
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
begin
  if not public.flow_ready() then raise insufficient_privilege; end if;
  return (select status from public.connections
    where user_id = auth.uid() and provider = 'executor' and deleted_at is null
    order by updated_at desc,id limit 1);
end $$;

create function public.flow_approvals() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, pg_temp as $$
begin
  if not public.flow_ready() or not exists (
    select from public.account_gate where user_id = auth.uid() and role = 'admin'
  ) then raise insufficient_privilege; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object(
    'id',user_id,'email',email,'status',approval_status) order by user_id),'[]'::jsonb)
    from public.account_gate where deleted_at is null and user_id <> auth.uid()
      and role is distinct from 'admin');
end $$;

create function public.flow_decide_approval(p_id uuid,p_status text) returns uuid
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  actor uuid := auth.uid();
  target public.account_gate%rowtype;
  stamp bigint;
begin
  if p_id is null or p_status is null or p_status not in ('approved','revoked') then
    raise invalid_parameter_value;
  end if;
  -- Hold the role row through the write. A concurrent demotion must win or wait.
  perform from public.account_gate where user_id = actor and role = 'admin'
    and approval_status = 'approved' and deleted_at is null and coalesce(is_active,true) for share;
  if not found or not public.flow_ready() or actor = p_id then raise insufficient_privilege; end if;
  select * into target from public.account_gate where user_id = p_id and deleted_at is null for update;
  if not found then raise no_data_found; end if;
  if target.role = 'admin' then raise insufficient_privilege; end if;
  if target.approval_status = p_status then raise unique_violation; end if;
  stamp := greatest(target.updated_at+1,floor(extract(epoch from clock_timestamp())*1000)::bigint);
  update public.account_gate set approval_status = p_status,approval_updated_by = actor::text,
    approval_updated_at = stamp,updated_at = stamp where user_id = p_id;
  return p_id;
end $$;

-- Keep the original planner RPC intact for legacy callers.
create function public.flow_write_time_block(
  p_action text, p_id uuid, p_expected_updated_at bigint default null, p_local_date date default null,
  p_title text default null, p_start_minute integer default null, p_duration_minutes integer default null,
  p_starts_at_ms bigint default null, p_ends_at_ms bigint default null, p_kind text default null,
  p_status text default null, p_task_id uuid default null, p_habit_id uuid default null
) returns uuid language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  owner_id uuid := auth.uid();
  prior public.time_blocks%rowtype;
  schedule_day date := p_local_date;
  zone text;
  local_start timestamp;
begin
  if not public.flow_ready() then raise insufficient_privilege; end if;
  if p_id is null or p_action is null or p_action not in ('create','edit','status','remove')
    or (p_action = 'create' and p_expected_updated_at is not null)
    or (p_action <> 'create' and (p_expected_updated_at is null or p_local_date is not null
      or p_task_id is not null or p_habit_id is not null))
    or (p_action <> 'status' and p_status is not null)
    or (p_action in ('remove','status') and num_nonnulls(p_title,p_start_minute,p_duration_minutes,
      p_starts_at_ms,p_ends_at_ms,p_kind) <> 0) then raise invalid_parameter_value; end if;
  if p_action <> 'create' then
    select * into prior from public.time_blocks where id = p_id and user_id = owner_id
      and deleted_at is null for update;
    if not found then raise no_data_found; end if;
    if prior.updated_at is distinct from p_expected_updated_at then raise serialization_failure; end if;
    schedule_day := prior.local_date;
    if p_action <> 'remove' then
      if prior.task_id is not null then
        perform from public.tasks where user_id = owner_id and id = prior.task_id and deleted_at is null for share;
        if not found then raise no_data_found; end if;
      end if;
      if prior.habit_id is not null then
        perform from public.habits where user_id = owner_id and id = prior.habit_id and deleted_at is null for share;
        if not found then raise no_data_found; end if;
      end if;
    end if;
  end if;
  if p_action in ('create','edit') then
    if abs(p_starts_at_ms::numeric) > 9007199254740991 or abs(p_ends_at_ms::numeric) > 9007199254740991
       or p_ends_at_ms::numeric - p_starts_at_ms <> p_duration_minutes::bigint * 60000
       or p_starts_at_ms % 60000 <> 0 then raise invalid_parameter_value; end if;
    select coalesce(
      (select timezone from public.day_plans where user_id = owner_id and local_date = schedule_day and deleted_at is null),
      (select time_zone from public.user_preferences where user_id = owner_id and deleted_at is null)
    ) into zone;
    -- If neither is saved only the shell knows the device zone.
    if zone is not null then
      local_start := to_timestamp(p_starts_at_ms / 1000.0) at time zone zone;
      if local_start <> schedule_day + make_interval(mins => p_start_minute) then raise invalid_parameter_value; end if;
    end if;
  end if;
  return public.write_time_block(p_action,p_id,p_expected_updated_at,p_local_date,p_title,
    p_start_minute,p_duration_minutes,p_starts_at_ms,p_ends_at_ms,p_kind,p_status,p_task_id,p_habit_id);
exception when serialization_failure then
  if p_action = 'create' then raise unique_violation; end if;
  raise;
end $$;

revoke execute on function public.flow_add_plan(jsonb),public.flow_archive(text,uuid,boolean),
  public.flow_connection_status(),public.flow_approvals(),public.flow_decide_approval(uuid,text),
  public.flow_write_time_block(text,uuid,bigint,date,text,integer,integer,bigint,bigint,text,text,uuid,uuid)
  from public,anon;
grant execute on function public.flow_add_plan(jsonb),public.flow_archive(text,uuid,boolean),
  public.flow_connection_status(),public.flow_approvals(),public.flow_decide_approval(uuid,text),
  public.flow_write_time_block(text,uuid,bigint,date,text,integer,integer,bigint,bigint,text,text,uuid,uuid)
  to authenticated;
