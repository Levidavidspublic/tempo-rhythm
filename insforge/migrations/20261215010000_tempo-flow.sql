-- Tempo Flow. Run after the existing InsForge migrations in a single transaction.
-- Only the provider's verified flag is authoritative. The gate's legacy copy can lag.
create function public.flow_verified() returns boolean
language sql stable security definer set search_path = pg_catalog, pg_temp as $$
  select exists(select from auth.users where id = auth.uid() and email_verified is true)
$$;
revoke execute on function public.flow_verified() from public,anon;
grant execute on function public.flow_verified() to authenticated;
alter policy account_gate_select_own on public.account_gate
  using (user_id = (select auth.uid()) and (select public.flow_verified()));

create or replace function public.account_is_active() returns boolean
language sql stable security definer set search_path = pg_catalog, pg_temp as $$
  select public.flow_verified() and exists (
    select from public.account_gate g where g.user_id = auth.uid()
      and g.deleted_at is null and coalesce(g.is_active,true) and g.approval_status = 'approved'
  )
$$;

create function public.flow_ready() returns boolean
language sql stable security definer set search_path = pg_catalog, pg_temp as $$
  select public.account_is_active() and exists (
    select from public.profiles where user_id = auth.uid() and onboarded_at is not null
  )
$$;
revoke execute on function public.account_is_active(), public.flow_ready() from public, anon;
grant execute on function public.account_is_active(), public.flow_ready() to authenticated;

-- Retain the single exact owner-channel policy. Pending or revoked identities
-- must not receive even a private row ID through the realtime subscription.
alter policy tempo_owner_subscribe on realtime.channels using (
  enabled and pattern ~ '^[a-z][a-z0-9_]*:%$'
  and (select realtime.channel_name()) = split_part(pattern,':',1) || ':' || (select auth.uid())::text
  and case when pattern in ('profiles:%','user_preferences:%') then (select public.account_is_active())
    else (select public.flow_ready()) end
);

revoke all on public.account_gate, public.profiles, public.subscription_states from public, anon, authenticated;
-- Include legacy_convex_id for the existing paired entry guard.
grant select (user_id,email,approval_status,role,user_type,is_active,deleted_at,legacy_convex_id)
  on public.account_gate to authenticated;
grant select (user_id,name,full_name,onboarded_at), update (name,full_name,onboarded_at,updated_at)
  on public.profiles to authenticated;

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
  using (user_id = (select auth.uid()) and (select public.account_is_active()))
  with check (user_id = (select auth.uid()) and (select public.account_is_active()));

-- An ordered batch digest detects changed partial retries without retaining a second
-- copy of the proposal or exposing provenance through table grants.
alter table public.tasks add column flow_plan_digest bytea;

-- Rebuild the prototype's column grants, including tables that previously had
-- InsForge's default broad privileges. No direct deletion or timestamp of deletion.
do $$
declare
  r record;
  common constant text := 'id,user_id,created_at,updated_at,deleted_at,';
  insert_columns text;
  update_columns text;
begin
  for r in select * from (values
    ('tasks','title,description,status,priority,energy,time_estimate,flexibility,due_at,completed_at,project_id,project_name,parent_task_id,checklist'),
    ('notes','title,body,pinned,period_type,date,page_type'),
    ('templates','name,description,period_type,body'),
    ('habits','name,cadence'),
    ('habit_check_ins','habit_id,local_date,checked_at,source,note'),
    ('goals','title,description,target_date,progress_percent,status'),
    ('calendar_events','title,starts_at_ms,ends_at_ms,start_date,end_date'),
    ('day_plans','local_date,timezone,intention,top_task_ids,energy,status,committed_at,reflection'),
    ('focus_blocks','started_at_ms,duration_ms,label,task_id'),
    ('user_preferences','theme,locale,week_starts_on,time_zone,email_reminders,in_app_notifications,coach_web_search'),
    ('coach_settings','dial,panic_until'),
    ('memories','content,sector,salience,decay_rate,last_accessed,access_count,source,imported_at'),
    ('nags','label,enabled,phrases'),
    ('flow_items','kind,title,body,enabled'),
    ('time_blocks','local_date,day_plan_id,title,start_minute,duration_minutes,starts_at_ms,ends_at_ms,kind,task_id,habit_id,status,source'),
    ('conversations','title,technique'),
    ('messages','conversation_id,role,content'),
    ('notifications','title,body,kind,read_at')
  ) as resources(name,cols) loop
    execute format('revoke all on public.%I from public, anon, authenticated', r.name);
    execute format('grant select (%s) on public.%I to authenticated',
      common || r.cols || case when r.name = 'tasks' then ',repeat_cfg_id' else '' end, r.name);
    -- Restrictive policies intersect with all pre-existing owner/reference policies.
    execute format('create policy flow_live on public.%I as restrictive for all to authenticated
      using (user_id = (select auth.uid()) and deleted_at is null and (select public.%I()))
      with check (user_id = (select auth.uid()) and deleted_at is null and (select public.%I()))',
      r.name,
      case when r.name = 'user_preferences' then 'account_is_active' else 'flow_ready' end,
      case when r.name = 'user_preferences' then 'account_is_active' else 'flow_ready' end);
    if r.name in ('time_blocks','conversations','messages','notifications') then continue; end if;
    insert_columns := 'user_id,' || r.cols;
    update_columns := case when r.name = 'flow_items' then 'title,body,enabled' else r.cols end;
    if r.name not in ('goals','user_preferences') then insert_columns := 'id,' || insert_columns; end if;
    if r.name <> 'user_preferences' then
      insert_columns := insert_columns || ',created_at,updated_at';
      update_columns := update_columns || ',updated_at';
    end if;
    execute format('grant insert (%s) on public.%I to authenticated', insert_columns,r.name);
    if r.name <> 'focus_blocks' then
      execute format('grant update (%s) on public.%I to authenticated', update_columns,r.name);
    end if;
  end loop;
end $$;
revoke execute on function public.apply_focus_block_lifecycle(uuid,boolean) from public,anon,authenticated;

-- Client-supplied stamps are required by legacy inserts. Derive authoritative
-- versions on the server. The plan RPC supplies its own ordered timestamps.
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
do $$
declare t text;
begin
  foreach t in array array['profiles','tasks','notes','templates','habits','habit_check_ins',
    'goals','calendar_events','day_plans','focus_blocks','coach_settings','memories','nags','flow_items']
  loop
    execute format('create trigger flow_stamp before insert or update on public.%I
      for each row when (current_user = ''authenticated'') execute function public.flow_stamp()',t);
  end loop;
end $$;

-- Validate the resulting row under the same transaction as the write, including
-- partial patches and restored rows. Lock live parents against concurrent removal.
create function public.flow_validate() returns trigger
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  linked uuid;
  entry jsonb;
  seen text[] := '{}';
begin
  if auth.uid() is not null and (new.user_id <> auth.uid() or not public.flow_ready()) then
    raise insufficient_privilege;
  end if;
  if new.deleted_at is not null then return new; end if;
  if tg_table_name = 'tasks' then
    if new.status <> 'done' then new.completed_at := null;
    elsif new.completed_at is null then new.completed_at := new.updated_at;
    end if;
    if new.parent_task_id is not null then
      perform from public.tasks where user_id = new.user_id and id = new.parent_task_id
        and id <> new.id and deleted_at is null for share;
      if not found then raise no_data_found; end if;
    end if;
    -- Legacy project slugs are plain text. New UUID links must resolve locally.
    if new.project_id ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
      perform from public.notes where user_id = new.user_id and id = new.project_id::uuid
        and page_type = 'project' and deleted_at is null for share;
      if not found then raise no_data_found; end if;
    end if;
    if new.checklist is not null then
      for entry in select value from jsonb_array_elements(new.checklist) loop
        if not (entry ?& array['id','text','completed']) or entry - array['id','text','completed'] <> '{}'
          or jsonb_typeof(entry->'id') <> 'string' or jsonb_typeof(entry->'text') <> 'string'
          or jsonb_typeof(entry->'completed') <> 'boolean' or entry->>'id' = any(seen)
          or entry->>'id' !~ '[^[:space:]]' or entry->>'text' !~ '[^[:space:]]' then
          raise check_violation;
        end if;
        seen := array_append(seen,entry->>'id');
      end loop;
    end if;
  elsif tg_table_name = 'day_plans' then
    if new.timezone is not null and not exists (select from pg_timezone_names where name = new.timezone)
      then raise check_violation; end if;
    if cardinality(new.top_task_ids) is distinct from (select count(distinct x) from unnest(new.top_task_ids) x)
      and new.top_task_ids is not null then raise check_violation; end if;
    for linked in select unnest(new.top_task_ids) order by 1 loop
      perform from public.tasks where user_id = new.user_id and id = linked and deleted_at is null for share;
      if not found then raise no_data_found; end if;
    end loop;
  elsif tg_table_name = 'habit_check_ins' then
    perform from public.habits where user_id = new.user_id and id = new.habit_id and deleted_at is null for share;
    if not found then raise no_data_found; end if;
  elsif tg_table_name = 'focus_blocks' then
    if new.task_id is not null then
      perform from public.tasks where user_id = new.user_id and id = new.task_id and deleted_at is null for share;
      if not found then raise no_data_found; end if;
    end if;
  elsif tg_table_name = 'nags' then
    for entry in select value from jsonb_array_elements(new.phrases) loop
      -- Legacy phrase IDs can be retained, but new IDs use the contract prefix and ULID.
      if entry->>'id' !~ '^phr_[0-7][0-9A-HJKMNP-TV-Z]{25}$' and
          (tg_op = 'INSERT' or not old.phrases @> jsonb_build_array(jsonb_build_object('id',entry->>'id')))
        then raise check_violation; end if;
      if entry - array['id','text','source','status'] <> '{}' or entry->>'id' = any(seen)
        or entry->>'id' !~ '[^[:space:]]' or entry->>'text' !~ '[^[:space:]]'
        or (entry->>'status' = 'accepted' and entry->>'text' ~ '[☀-➿🀀-🫿©®™⃣]') then
        raise check_violation;
      end if;
      seen := array_append(seen,entry->>'id');
    end loop;
  end if;
  return new;
end $$;
revoke execute on function public.flow_validate() from public,anon,authenticated;
do $$
declare t text;
begin
  foreach t in array array['tasks','day_plans','habit_check_ins','focus_blocks','nags'] loop
    execute format('create trigger flow_validate before insert or update on public.%I
      for each row execute function public.flow_validate()',t);
  end loop;
end $$;

-- Existing data stays in place. Apply the additional constraints to new writes.
alter table public.tasks add constraint flow_task_title check (title ~ '[^[:space:]]') not valid;
alter table public.habits add constraint flow_habit_name check (name ~ '[^[:space:]]') not valid;
alter table public.goals add constraint flow_goal_title check (title ~ '[^[:space:]]') not valid;
alter table public.notes add constraint flow_note_fields check (
  title ~ '[^[:space:]]' and body ~ '[^[:space:]]'
  and (page_type not in ('daily','weekly') or date is not null)
  and (page_type <> 'weekly' or extract(isodow from date) = 1)
  and (date is null or date between date '0001-01-01' and date '9999-12-31')
) not valid;
alter table public.templates add constraint flow_template_body check (body ~ '[^[:space:]]') not valid;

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

-- Retain the existing planner transaction and notification implementations.
-- Only these wrappers are callable. They recheck onboarding even on a no-op.
alter function public.write_time_block(text,uuid,bigint,date,text,integer,integer,bigint,bigint,text,text,uuid,uuid)
  rename to flow_write_block_impl;
alter function public.mark_notification_read(uuid) rename to flow_read_one_impl;
alter function public.mark_all_notifications_read() rename to flow_read_all_impl;
revoke execute on function
  public.flow_write_block_impl(text,uuid,bigint,date,text,integer,integer,bigint,bigint,text,text,uuid,uuid),
  public.flow_read_one_impl(uuid),public.flow_read_all_impl() from public,anon,authenticated;

create function public.mark_notification_read(notification_id uuid) returns integer
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  if not public.flow_ready() then raise insufficient_privilege; end if;
  return public.flow_read_one_impl(notification_id);
end $$;

create function public.mark_all_notifications_read() returns integer
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  if not public.flow_ready() then raise insufficient_privilege; end if;
  return public.flow_read_all_impl();
end $$;

create function public.write_time_block(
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
  return public.flow_write_block_impl(p_action,p_id,p_expected_updated_at,p_local_date,p_title,
    p_start_minute,p_duration_minutes,p_starts_at_ms,p_ends_at_ms,p_kind,p_status,p_task_id,p_habit_id);
exception when serialization_failure then
  if p_action = 'create' then raise unique_violation; end if;
  raise;
end $$;

revoke execute on function public.flow_add_plan(jsonb),public.flow_archive(text,uuid,boolean),
  public.flow_connection_status(),public.flow_approvals(),public.flow_decide_approval(uuid,text),
  public.mark_notification_read(uuid),public.mark_all_notifications_read(),
  public.write_time_block(text,uuid,bigint,date,text,integer,integer,bigint,bigint,text,text,uuid,uuid)
  from public,anon;
grant execute on function public.flow_add_plan(jsonb),public.flow_archive(text,uuid,boolean),
  public.flow_connection_status(),public.flow_approvals(),public.flow_decide_approval(uuid,text),
  public.mark_notification_read(uuid),public.mark_all_notifications_read(),
  public.write_time_block(text,uuid,bigint,date,text,integer,integer,bigint,bigint,text,text,uuid,uuid)
  to authenticated;
