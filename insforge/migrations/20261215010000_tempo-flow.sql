-- Tempo Flow. Run after the existing InsForge migrations in a single transaction.
-- Only the provider's verified flag is authoritative. The gate's legacy copy can lag.
create or replace function public.account_is_active() returns boolean
language sql stable security definer set search_path = pg_catalog, pg_temp as $$
  select exists (
    select from public.account_gate g join auth.users u on u.id = g.user_id
    where g.user_id = auth.uid() and u.email_verified is true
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
  if auth.uid() is not null and new.user_id <> auth.uid() then raise insufficient_privilege; end if;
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
