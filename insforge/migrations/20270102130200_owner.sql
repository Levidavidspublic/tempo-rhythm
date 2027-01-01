-- No new store of personal data. Only the server can call this function.
-- Lock in the same order as flow_access. A changed decision invalidates Undo.
-- Optional feedback contract. Only fixed categories and counts cross the boundary.
create function public.part_owner(u uuid, op text, a jsonb) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare
  stamp bigint := public.access_ms();
  today bigint := floor(extract(epoch from date_trunc('day',now(),'UTC'))*1000);
  monday bigint := floor(extract(epoch from date_trunc('week',now(),'UTC'))*1000);
  mail text := a->>'email';
  result jsonb;
  feedback jsonb;
  decision bigint;
  target uuid;
begin
  if (public.flow_access(u,'me','{}')->>'admin') is distinct from 'true'
      or public.access_is_agent(u) then return '{"error":"forbidden"}'; end if;

  if op in ('approve','undo') then
    perform pg_advisory_xact_lock(hashtextextended('access.email:'||mail,0));
    select g.user_id into target from public.account_gate g join auth.users x on x.id=g.user_id
      where lower(x.email)=mail and g.deleted_at is null for update of g;
    begin
      select updated_at into decision from public.access_emails where email=mail for update nowait;
    exception when lock_not_available then
      return '{"error":"conflict"}';
    end;
    if op='approve' then
      if decision is not null or not exists(select from public.access_people() p
          where p.email=mail and p.state='waiting' and p.id is not distinct from target)
        then return '{"error":"conflict"}'; end if;
      result := public.flow_access(u,'approve',jsonb_build_object('email',mail));
      if result ? 'error' then return result; end if;
      select updated_at into decision from public.access_emails where email=mail;
    else
      if decision is null or decision::text is distinct from a->>'stamp'
        or not exists(select from public.access_emails where email=mail and state='approved' and decided_by=u)
        or not exists(select from public.access_people() p where p.email=mail and p.state='approved')
        then return '{"error":"conflict"}'; end if;
      if target is not null then
        update public.account_gate set approval_status='pending',approval_updated_by=u::text,
          approval_updated_at=stamp,updated_at=greatest(updated_at+1,stamp)
          where user_id=target and approval_updated_by=u::text and approval_updated_at=decision
            and role is distinct from 'admin' and not public.access_is_agent(target);
        if not found then return '{"error":"conflict"}'; end if;
      end if;
      delete from public.access_emails where email=mail;
      decision := null;
    end if;
  elsif op is distinct from 'read' then return '{"error":"validation"}'; end if;

  if to_regclass('public.part_feedback') is not null and a->>'feedback'='true' then
    execute $q$
      select coalesce(jsonb_agg(t order by t.state,t.kind,t.page),'[]') from (
        select case report->>'kind' when 'like' then 'Praise' else 'Problem' end kind,
          case when report->>'page' in ('today','plan','tasks','chat','coach','settings','study','jobs','calendar','tracking','guide')
            then report->>'page' else 'Other' end page,
          state,count(*) total from public.part_feedback
          where state in ('new','looking','repaired') group by 1,2,3
      ) t
    $q$ into feedback;
  end if;
  with events as (
    select user_id,updated_at at_ms from public.tasks where deleted_at is null and updated_at>=monday
    union all select user_id,updated_at from public.flow_items where deleted_at is null and updated_at>=monday
    union all select user_id,created_at from public.messages where role='user' and deleted_at is null and created_at>=monday
    union all select user_id,created_at from public.focus_blocks where deleted_at is null and created_at>=monday
    union all select user_id,created_at from public.harness_runs where created_at>=monday
  ), active as (
    select e.user_id,max(at_ms) last_at from events e join public.account_gate g using(user_id)
      where at_ms<=stamp and g.deleted_at is null and g.is_active is not false and g.approval_status='approved'
        and not public.access_is_agent(e.user_id) group by e.user_id
  )
  select jsonb_build_object(
    'at',stamp,'stamp',decision,'feedback',feedback,
    'people',(select coalesce(jsonb_agg(jsonb_build_object('email',p.email,'at',p.at) order by p.at,p.email),'[]')
      from public.access_people() p where p.state='waiting'),
    'today',count(*) filter(where last_at>=today),'week',count(*),
    'linkFailures',(select count(*) from public.source_links where status='failed' and archived_at is null and created_at between today and stamp),
    'ai',(select floor(extract(epoch from max(created_at))*1000) from public.ai_usage where app='tempo'),
    'timer',(select max(created_at) from public.focus_blocks where deleted_at is null and created_at<=stamp),
    'reminders',(select max(sent_at) from public.coach_outreach where sent_at<=stamp),
    'mail',(select max(email_verification_time) from public.account_gate g join auth.users x on x.id=g.user_id
      where x.email_verified and g.deleted_at is null and g.email_verification_time<=stamp)
  ) into result from active;
  return result;
end $$;
revoke execute on function public.part_owner(uuid,text,jsonb) from public,anon,authenticated;

-- Only a completed code check supplies a time. Profile updates are unrelated.
create function public.part_owner_verified() returns trigger
language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
begin
  update public.account_gate set email_verification_time=public.access_ms()
    where user_id=new.id and deleted_at is null and not public.access_is_agent(new.id);
  return new;
end $$;
revoke execute on function public.part_owner_verified() from public,anon,authenticated;
create trigger part_owner_verified after update of email_verified on auth.users
  for each row when (old.email_verified is false and new.email_verified is true)
  execute function public.part_owner_verified();
