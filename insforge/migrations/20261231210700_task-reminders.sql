-- A task reminder is a Reach job. Only the subscribing browser chosen when saving
-- may preview its text. Other devices receive the ordinary private notification.
create table public.reach_heartbeat (
  singleton boolean primary key check (singleton),
  last_tick bigint not null
);
alter table public.reach_heartbeat enable row level security;
revoke all on public.reach_heartbeat from public, anon, authenticated;

-- Keep the job queue and its delivery rules. Give inbox, answer and tick
-- the specific kind of target without exposing the private once_key.
alter function public.reach_item_json(public.coach_outreach) rename to reach_item_before_reminders;
create function public.reach_item_json(c public.coach_outreach) returns jsonb
language sql stable set search_path = pg_catalog, pg_temp as $$
  select public.reach_item_before_reminders(c) ||
    case when c.kind='job' and c.once_key like 'task:%' then '{"kind":"task"}'::jsonb else '{}'::jsonb end
$$;
revoke execute on function public.reach_item_json(public.coach_outreach) from public, anon, authenticated;

alter function public.flow_reach(uuid,text,jsonb) rename to reach_before_reminders;
create function public.flow_reach(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  stamp bigint := public.reach_ms(clock_timestamp());
  server constant uuid := '00000000-0000-0000-0000-000000000000';
  due bigint;
  task public.tasks;
  device uuid;
  reply jsonb;
  coach_off boolean;
begin
  if u is null then raise insufficient_privilege; end if;
  if op in ('settings','remind') then
    coach_off := exists(select from public.user_preferences where user_id=u
      and deleted_at is null and not in_app_notifications);
  end if;
  if op = 'remind' then
    select t.* into task from public.tasks t
      join public.account_gate g on g.user_id=t.user_id
      join auth.users x on x.id=g.user_id and x.email_verified
      join public.profiles p on p.user_id=g.user_id and p.onboarded_at is not null
      where t.id=(a->>'taskId')::uuid and t.user_id=u and t.deleted_at is null
        and t.status in ('todo','in_progress') and g.approval_status='approved'
        and coalesce(g.is_active,true) and g.deleted_at is null for update of t;
    if not found then return '{"error":"forbidden"}'; end if;
    if coach_off then return '{"coachOff":true}'; end if;
    due := (a->>'dueAt')::bigint;
    if due is null or due<=stamp or due>stamp+172800000 then return '{"error":"validation"}'; end if;
    select id into device from public.push_subscriptions where user_id=u
      and deleted_at is null and endpoint=a->>'previewEndpoint';
    insert into public.coach_outreach(user_id,kind,due_at,body,target_id,once_key,created_at,updated_at)
      values(u,'job',due,left(concat_ws(E'\n',task.title,task.description),1000),task.id,
        concat('task:',task.id,':',due,':',device),stamp,stamp)
      on conflict (user_id,once_key) do update set held=false,body=excluded.body,updated_at=stamp
        where coach_outreach.state='waiting';
    if not found then return '{"error":"validation"}'; end if;
    return jsonb_build_object('dueAt',due);
  end if;
  if op='tick' and u=server then
    insert into public.reach_heartbeat values(true,stamp)
      on conflict(singleton) do update set last_tick=excluded.last_tick;
    -- Retry explicit reminders after a slowdown or undo. Reach still checks
    -- consent, quiet hours, pauses and the daily budget on every attempt.
    update public.coach_outreach o set held=false,updated_at=stamp
      where o.once_key like 'task:%' and o.held
        and exists(select from public.tasks t where t.user_id=o.user_id and t.id=o.target_id
          and t.deleted_at is null and t.status in ('todo','in_progress'));
    -- A snooze has already been sent. Retire it like a cancelled block.
    update public.coach_outreach o set held=o.state='waiting',
        state=case when o.state='snoozed' then 'opened' else o.state end,updated_at=stamp
      where o.once_key like 'task:%' and o.state in ('waiting','snoozed') and not o.held
        and not exists(select from public.tasks t where t.user_id=o.user_id and t.id=o.target_id
          and t.deleted_at is null and t.status in ('todo','in_progress'));
  end if;
  reply := public.reach_before_reminders(u,op,a);
  if reply ? 'error' then return reply; end if;
  if op='tick' and u=server then
    return jsonb_set(reply,'{sent}',coalesce((select jsonb_agg(case when o.once_key like 'task:%'
        then item || jsonb_build_object('previewDevice',split_part(o.once_key,':',4)) else item end order by n)
      from jsonb_array_elements(reply->'sent') with ordinality as x(item,n)
      left join public.coach_outreach o on o.id=(item->>'id')::uuid),'[]'));
  elsif op='settings' then
    return reply || jsonb_build_object('coachOff',coach_off,'timer',exists(select from public.reach_heartbeat where last_tick>stamp-180000),
      'missed',(select o.body from public.coach_outreach o join public.tasks t on t.user_id=u and t.id=o.target_id
        where o.user_id=u and o.once_key like 'task:%' and o.state in ('waiting','sent')
          and o.due_at<stamp-60000 and t.deleted_at is null and t.status in ('todo','in_progress')
        order by o.due_at desc limit 1));
  end if;
  return reply;
exception when invalid_text_representation or numeric_value_out_of_range then return '{"error":"validation"}';
end $$;
revoke execute on function public.flow_reach(uuid,text,jsonb) from public, anon, authenticated;
