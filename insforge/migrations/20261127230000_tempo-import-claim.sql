create schema tempo_import;

revoke all on schema tempo_import from public, anon, authenticated;
grant usage on schema tempo_import to project_admin;

create table tempo_import.loads (
  id uuid primary key,
  status text not null check (status in ('open', 'finalized', 'released')),
  created_at bigint not null,
  finalized_at bigint,
  released_at bigint,
  check (
    (status = 'open' and finalized_at is null and released_at is null)
    or (status = 'finalized' and finalized_at is not null and released_at is null)
    or (status = 'released' and released_at is not null and finalized_at is null)
  )
);

create table tempo_import.staged_users (
  load_id uuid not null references tempo_import.loads (id),
  email_lower text not null check (email_lower = pg_catalog.lower(email_lower)),
  legacy_convex_id text not null,
  gate jsonb not null,
  profile jsonb,
  subscription jsonb,
  staged_at bigint not null,
  claimed_user_id uuid,
  claimed_at bigint,
  primary key (load_id, email_lower),
  unique (load_id, legacy_convex_id)
);

create table tempo_import.staged_rows (
  load_id uuid not null,
  target_table text not null check (target_table in ('task_repeat_cfgs', 'tasks')),
  id uuid not null,
  legacy_convex_id text not null,
  owner_email_lower text not null,
  load_order int not null,
  payload jsonb not null,
  staged_at bigint not null,
  claimed_at bigint,
  primary key (load_id, target_table, id),
  unique (load_id, target_table, legacy_convex_id),
  foreign key (load_id, owner_email_lower)
    references tempo_import.staged_users (load_id, email_lower)
);

create index staged_rows_owner_load_idx
  on tempo_import.staged_rows (load_id, owner_email_lower, load_order, target_table, id)
  where claimed_at is null;

create table tempo_import.pending_verifications (
  load_id uuid not null references tempo_import.loads (id),
  user_id uuid not null,
  email_lower text not null,
  primary key (load_id, user_id)
);

alter table tempo_import.loads enable row level security;
alter table tempo_import.staged_users enable row level security;
alter table tempo_import.staged_rows enable row level security;
alter table tempo_import.pending_verifications enable row level security;
revoke all on all tables in schema tempo_import from public, anon, authenticated;
create table tempo_import.claim_conflicts (
  load_id uuid not null references tempo_import.loads (id),
  email_lower text not null,
  sqlstate text not null,
  recorded_at bigint not null,
  primary key (load_id, email_lower)
);

alter table tempo_import.claim_conflicts enable row level security;
revoke all on tempo_import.claim_conflicts from public, anon, authenticated;
grant select on tempo_import.claim_conflicts to project_admin;

create function tempo_import.reject_closed_load_write()
returns trigger
language plpgsql
set search_path = tempo_import, pg_temp
as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(2026112701);
  if not exists (
    select from tempo_import.loads
    where id = new.load_id and status = 'open'
    for update
  ) then
    raise exception 'Staged writes require an open load';
  end if;
  return new;
end;
$$;

revoke execute on function tempo_import.reject_closed_load_write() from public, anon, authenticated;

create trigger staged_users_require_open_load
  before insert or update of legacy_convex_id, gate, profile, subscription, staged_at
  on tempo_import.staged_users
  for each row execute function tempo_import.reject_closed_load_write();

create trigger staged_rows_require_open_load
  before insert or update of legacy_convex_id, owner_email_lower, load_order, payload, staged_at
  on tempo_import.staged_rows
  for each row execute function tempo_import.reject_closed_load_write();

grant select, insert, update on tempo_import.loads, tempo_import.staged_users,
  tempo_import.staged_rows, tempo_import.pending_verifications to project_admin;

create function tempo_import.claim_staged(p_user_id uuid, p_email text)
returns void
language plpgsql
security definer
set search_path = public, tempo_import, pg_temp
as $$
declare
  staged tempo_import.staged_users;
  staged_row tempo_import.staged_rows;
  gate public.account_gate;
  gate_row public.account_gate;
  gate_bootstrap boolean;
  profile public.profiles;
  subscription public.subscription_states;
  subscription_id uuid;
  subscription_count bigint;
  existing_legacy text;
  existing_user uuid;
  existing_updated bigint;
  task_row public.tasks;
  repeat_row public.task_repeat_cfgs;
  claim_ms bigint := (extract(epoch from pg_catalog.now()) * 1000)::bigint;
  changed bigint;
  conflict_state text;
  incoming jsonb;
begin
  if not exists (
    select from auth.users
    where id = p_user_id and email_verified and pg_catalog.lower(email) = pg_catalog.lower(p_email)
  ) then
    return;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(2026112701);

  insert into tempo_import.pending_verifications (load_id, user_id, email_lower)
  select loads.id, p_user_id, pg_catalog.lower(p_email)
  from tempo_import.loads as loads
  join tempo_import.staged_users as waiting
    on waiting.load_id = loads.id and waiting.email_lower = pg_catalog.lower(p_email)
  where loads.status = 'open'
  on conflict (load_id, user_id) do update set email_lower = excluded.email_lower;

  for staged in
    select waiting.*
    from tempo_import.staged_users as waiting
    join tempo_import.loads as loads on loads.id = waiting.load_id
    where waiting.email_lower = pg_catalog.lower(p_email)
      and waiting.claimed_at is null
      and loads.status = 'finalized'
    order by loads.finalized_at, waiting.load_id
    for update of waiting
  loop
    begin
    gate := pg_catalog.jsonb_populate_record(null::public.account_gate, staged.gate);
    select * into gate_row from public.account_gate where user_id = p_user_id for update;
    if not found then
      raise exception 'Import claim requires an unbound Tempo account';
    end if;
    if gate_row.legacy_convex_id is not null
      and gate_row.legacy_convex_id is distinct from staged.legacy_convex_id then
      raise exception 'Import claim conflicts with a bound legacy ID';
    end if;
    gate_bootstrap := gate_row.updated_at = gate_row.created_at
      and gate_row.approval_status = 'pending'
      and gate_row.approval_updated_at = gate_row.created_at
      and gate_row.approval_updated_by is null;
    update public.account_gate set legacy_convex_id = staged.legacy_convex_id
    where user_id = p_user_id and legacy_convex_id is null;
    update public.account_gate set
      email = staged.email_lower,
      email_verified = gate.email_verified,
      email_verification_time = gate.email_verification_time,
      role = gate.role,
      user_type = gate.user_type,
      beta_access = gate.beta_access,
      entitlement_tier = gate.entitlement_tier,
      is_god_tier = gate.is_god_tier,
      beta_approved_at = gate.beta_approved_at,
      is_active = gate.is_active,
      approval_status = gate.approval_status,
      approval_updated_at = gate.approval_updated_at,
      approval_updated_by = gate.approval_updated_by,
      created_at = gate.created_at,
      updated_at = gate.updated_at,
      deleted_at = gate.deleted_at
    where user_id = p_user_id
      and (gate_bootstrap or gate.updated_at >= updated_at);

    if staged.profile is not null then
      profile := pg_catalog.jsonb_populate_record(null::public.profiles, staged.profile);
      update public.profiles set
        name = profile.name,
        full_name = profile.full_name,
        onboarded_at = profile.onboarded_at,
        created_at = profile.created_at,
        updated_at = profile.updated_at
      where user_id = p_user_id
        and (
          profile.updated_at >= updated_at
          or (
            gate_bootstrap
            and updated_at = created_at
            and name is null
            and full_name is null
            and onboarded_at is null
          )
        );
    end if;

    if staged.subscription is not null then
      subscription := pg_catalog.jsonb_populate_record(null::public.subscription_states, staged.subscription);
      select count(*) into subscription_count
      from public.subscription_states where user_id = p_user_id;
      if subscription_count > 1 then
        raise exception 'Import claim conflicts with multiple subscriptions';
      elsif subscription_count = 0 then
        insert into public.subscription_states (
          user_id, plan, billing_cycle, status, trial_used, source, legacy_convex_id,
          created_at, updated_at
        ) values (
          p_user_id, subscription.plan, subscription.billing_cycle, subscription.status,
          subscription.trial_used, subscription.source, subscription.legacy_convex_id,
          subscription.created_at, subscription.updated_at
        );
      else
        select id, legacy_convex_id into subscription_id, existing_legacy
        from public.subscription_states where user_id = p_user_id for update;
        if existing_legacy is not null
          and existing_legacy is distinct from subscription.legacy_convex_id then
          raise exception 'Import claim conflicts with a bound subscription';
        end if;
        update public.subscription_states set legacy_convex_id = subscription.legacy_convex_id
        where id = subscription_id and legacy_convex_id is null;
        update public.subscription_states set
          plan = subscription.plan,
          billing_cycle = subscription.billing_cycle,
          status = subscription.status,
          trial_used = subscription.trial_used,
          source = subscription.source,
          created_at = subscription.created_at,
          updated_at = subscription.updated_at
        where id = subscription_id
          and (
            (source = 'open_signup_grant' and updated_at = created_at)
            or subscription.updated_at >= updated_at
          );
      end if;
    end if;

    for staged_row in
      select * from tempo_import.staged_rows
      where load_id = staged.load_id
        and owner_email_lower = staged.email_lower
        and claimed_at is null
      order by load_order, target_table, id
      for update
    loop
      incoming := staged_row.payload || pg_catalog.jsonb_build_object(
        'id', staged_row.id, 'legacy_convex_id', staged_row.legacy_convex_id, 'user_id', p_user_id
      );
      execute pg_catalog.format(
        'insert into public.%1$I
          select * from pg_catalog.jsonb_populate_record(null::public.%1$I, $1)
          on conflict (id) do nothing',
        staged_row.target_table
      ) using incoming;
      get diagnostics changed = row_count;
      if changed = 0 then
        execute pg_catalog.format(
          'select user_id, legacy_convex_id, updated_at from public.%I where id = $1 for update',
          staged_row.target_table
        ) into existing_user, existing_legacy, existing_updated using staged_row.id;
        if existing_user is distinct from p_user_id
          or existing_legacy is distinct from staged_row.legacy_convex_id then
          raise exception 'Import claim conflicts with an existing row';
        elsif (incoming->>'updated_at')::bigint >= existing_updated then
          if staged_row.target_table = 'tasks' then
            task_row := pg_catalog.jsonb_populate_record(null::public.tasks, incoming);
            update public.tasks set
              title = task_row.title,
              description = task_row.description,
              status = task_row.status,
              priority = task_row.priority,
              energy = task_row.energy,
              time_estimate = task_row.time_estimate,
              flexibility = task_row.flexibility,
              time_spent_on_day = task_row.time_spent_on_day,
              repeat_cfg_id = task_row.repeat_cfg_id,
              parent_task_id = task_row.parent_task_id,
              project_id = task_row.project_id,
              project_name = task_row.project_name,
              due_at = task_row.due_at,
              completed_at = task_row.completed_at,
              checklist = task_row.checklist,
              created_at = task_row.created_at,
              updated_at = task_row.updated_at,
              deleted_at = task_row.deleted_at
            where id = task_row.id and user_id = p_user_id;
          elsif staged_row.target_table = 'task_repeat_cfgs' then
            repeat_row := pg_catalog.jsonb_populate_record(null::public.task_repeat_cfgs, incoming);
            update public.task_repeat_cfgs set
              repeat_cycle = repeat_row.repeat_cycle,
              repeat_every = repeat_row.repeat_every,
              weekdays = repeat_row.weekdays,
              monthly_week_of_month = repeat_row.monthly_week_of_month,
              monthly_weekday = repeat_row.monthly_weekday,
              monthly_last_day = repeat_row.monthly_last_day,
              deleted_instance_dates = repeat_row.deleted_instance_dates,
              skip_overdue = repeat_row.skip_overdue,
              wait_for_completion = repeat_row.wait_for_completion,
              repeat_from_completion_date = repeat_row.repeat_from_completion_date,
              is_paused = repeat_row.is_paused,
              default_estimate = repeat_row.default_estimate,
              last_task_creation_day = repeat_row.last_task_creation_day,
              created_at = repeat_row.created_at,
              updated_at = repeat_row.updated_at,
              deleted_at = repeat_row.deleted_at
            where id = repeat_row.id and user_id = p_user_id;
          else
            raise exception 'Import claim rejected an unknown staged table';
          end if;
        end if;
      end if;
    end loop;

    update tempo_import.staged_rows set claimed_at = claim_ms
    where load_id = staged.load_id and owner_email_lower = staged.email_lower and claimed_at is null;
    update tempo_import.staged_users set claimed_user_id = p_user_id, claimed_at = claim_ms
    where load_id = staged.load_id and email_lower = staged.email_lower;
    delete from tempo_import.pending_verifications
    where load_id = staged.load_id and user_id = p_user_id;
    exception
      when others then
        get stacked diagnostics conflict_state = returned_sqlstate;
        insert into tempo_import.claim_conflicts (load_id, email_lower, sqlstate, recorded_at)
        values (staged.load_id, staged.email_lower, conflict_state, claim_ms)
        on conflict (load_id, email_lower) do update
          set sqlstate = excluded.sqlstate, recorded_at = excluded.recorded_at;
    end;
  end loop;
end;
$$;

revoke execute on function tempo_import.claim_staged(uuid, text) from public, anon, authenticated;

create function tempo_import.claim_verified_user()
returns trigger
language plpgsql
security definer
set search_path = public, tempo_import, pg_temp
as $$
begin
  perform tempo_import.claim_staged(new.id, new.email);
  return new;
end;
$$;

revoke execute on function tempo_import.claim_verified_user() from public, anon, authenticated;

create trigger on_auth_user_verified_tempo_import
  after insert or update of email_verified on auth.users
  for each row when (new.email_verified)
  execute function tempo_import.claim_verified_user();

create function tempo_import.begin_staged_load(p_load_id uuid)
returns uuid
language plpgsql
security definer
set search_path = tempo_import, pg_temp
as $$
declare
  now_ms bigint := (extract(epoch from pg_catalog.now()) * 1000)::bigint;
begin
  insert into tempo_import.loads (id, status, created_at)
  values (p_load_id, 'open', now_ms);
  return p_load_id;
end;
$$;

create function tempo_import.finalize_staged_load(
  p_load_id uuid,
  p_users bigint,
  p_subscriptions bigint,
  p_repeats bigint,
  p_tasks bigint
)
returns void
language plpgsql
security definer
set search_path = public, tempo_import, pg_temp
as $$
declare
  verified auth.users;
  now_ms bigint := (extract(epoch from pg_catalog.now()) * 1000)::bigint;
begin
  perform pg_catalog.pg_advisory_xact_lock(2026112701);
  if not exists (
    select from tempo_import.loads where id = p_load_id and status = 'open' for update
  ) then
    raise exception 'Only an open load can be finalized';
  end if;
  if (select count(*) from tempo_import.staged_users where load_id = p_load_id) is distinct from p_users
    or (select count(*) from tempo_import.staged_users
        where load_id = p_load_id and subscription is not null) is distinct from p_subscriptions
    or (select count(*) from tempo_import.staged_rows
        where load_id = p_load_id and target_table = 'task_repeat_cfgs') is distinct from p_repeats
    or (select count(*) from tempo_import.staged_rows
        where load_id = p_load_id and target_table = 'tasks') is distinct from p_tasks
  then
    raise exception 'Staged totals do not match the load';
  end if;
  update tempo_import.loads set status = 'finalized', finalized_at = now_ms
  where id = p_load_id and status = 'open';
  if not found then
    raise exception 'Only an open load can be finalized';
  end if;
  for verified in
    select users.*
    from auth.users as users
    join tempo_import.staged_users as staged
      on staged.load_id = p_load_id and staged.email_lower = pg_catalog.lower(users.email)
    where users.email_verified and staged.claimed_at is null
  loop
    perform tempo_import.claim_staged(verified.id, verified.email);
  end loop;
  for verified in
    select users.*
    from auth.users as users
    join tempo_import.pending_verifications as pending
      on pending.load_id = p_load_id and pending.user_id = users.id
    where users.email_verified and pg_catalog.lower(users.email) = pending.email_lower
  loop
    perform tempo_import.claim_staged(verified.id, verified.email);
  end loop;
end;
$$;

create function tempo_import.release_staged_load(p_load_id uuid)
returns void
language plpgsql
security definer
set search_path = tempo_import, pg_temp
as $$
declare
  now_ms bigint := (extract(epoch from pg_catalog.now()) * 1000)::bigint;
begin
  perform pg_catalog.pg_advisory_xact_lock(2026112701);
  if not exists (
    select from tempo_import.loads where id = p_load_id and status = 'open' for update
  ) then
    raise exception 'Only an open load can be released';
  end if;
  delete from tempo_import.staged_rows where load_id = p_load_id;
  delete from tempo_import.pending_verifications where load_id = p_load_id;
  delete from tempo_import.staged_users where load_id = p_load_id;
  update tempo_import.loads set status = 'released', released_at = now_ms
  where id = p_load_id and status = 'open';
end;
$$;

revoke execute on function tempo_import.begin_staged_load(uuid),
  tempo_import.finalize_staged_load(uuid, bigint, bigint, bigint, bigint),
  tempo_import.release_staged_load(uuid)
  from public, anon, authenticated;
grant execute on function tempo_import.begin_staged_load(uuid),
  tempo_import.finalize_staged_load(uuid, bigint, bigint, bigint, bigint),
  tempo_import.release_staged_load(uuid)
  to project_admin;
