-- A held task key is retried on every tick. Park unsent duplicates outside
-- that namespace, without making them count as deliveries. A snooze was sent.
-- Re-saving bumps updated_at without moving created_at. A tick can release
-- a held job even before it is due. A changed timestamp at or before the
-- last heartbeat can therefore be a release. Leave uncertain groups intact.
alter function public.flow_reach(uuid,text,jsonb) rename to reach_before_move;

with certain as (
  select user_id,target_id,max(updated_at) as latest
  from public.coach_outreach
  where kind='job' and once_key like 'task:%' and state in ('waiting','snoozed')
  group by user_id,target_id
  having count(*)>1 and count(distinct updated_at)=count(*) and count(distinct due_at)=count(*)
    and bool_and(state='waiting' and not held and due_at>public.reach_ms(statement_timestamp())
      and (created_at=updated_at or updated_at>coalesce((select last_tick from public.reach_heartbeat),0)))
)
update public.coach_outreach o set held=true,once_key='retired:'||o.id
from certain c where o.user_id=c.user_id and o.target_id=c.target_id and o.updated_at<c.latest
  and o.kind='job' and o.once_key like 'task:%' and o.state='waiting';

-- Use the same per-person lock as delivery and answers, then lock the task.
create function public.flow_reach(u uuid,op text,a jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare
  stamp bigint := public.reach_ms(clock_timestamp());
  task public.tasks;
  pending public.coach_outreach;
  device uuid;
  due bigint;
  k text;
  words text;
  times bigint[];
  reply jsonb;
begin
  if u is null then raise insufficient_privilege; end if;
  if op='remind' then
    if not exists(select from public.tasks where user_id=u and id=(a->>'taskId')::uuid)
      then return '{"error":"forbidden"}'; end if;
    insert into public.outreach_settings(user_id,created_at,updated_at) values(u,stamp,stamp) on conflict do nothing;
    perform from public.outreach_settings where user_id=u for update;
    select t.* into task from public.tasks t
      join public.account_gate g on g.user_id=t.user_id
      join auth.users x on x.id=g.user_id and x.email_verified
      join public.profiles p on p.user_id=g.user_id and p.onboarded_at is not null
      where t.id=(a->>'taskId')::uuid and t.user_id=u and t.deleted_at is null
        and t.status in ('todo','in_progress') and g.approval_status='approved'
        and coalesce(g.is_active,true) and g.deleted_at is null for update of t;
    if not found then return '{"error":"forbidden"}'; end if;
    if exists(select from public.user_preferences where user_id=u and deleted_at is null and not in_app_notifications)
      then return '{"coachOff":true}'; end if;
    stamp := public.reach_ms(clock_timestamp());
    due := (a->>'dueAt')::bigint;
    if due is null or due<=stamp or due>stamp+172800000 then return '{"error":"validation"}'; end if;
    select id into device from public.push_subscriptions where user_id=u
      and deleted_at is null and endpoint=a->>'previewEndpoint';
    select * into pending from public.coach_outreach where user_id=u and kind='job' and target_id=task.id
      and once_key like 'task:%' and state in ('waiting','snoozed')
      order by (state='waiting') desc,created_at desc,id desc limit 1 for update;
    update public.coach_outreach set held=true,once_key='retired:'||id,updated_at=stamp
      where user_id=u and kind='job' and target_id=task.id and once_key like 'task:%'
        and state='waiting' and id<>pending.id;
    update public.coach_outreach set state='opened',updated_at=stamp
      where user_id=u and kind='job' and target_id=task.id and once_key like 'task:%'
        and state='snoozed' and id<>pending.id;
    reply := jsonb_build_object('dueAt',due);
    words := left(concat_ws(E'\n',task.title,task.description),1000);
    if pending.body=words and pending.due_at=due and not pending.held and split_part(pending.once_key,':',4)=coalesce(device::text,'')
      then return reply; end if;
    k := concat('task:',task.id,':',due,':',device);
    if exists(select from public.coach_outreach where user_id=u and once_key=k and sent_at is not null)
      then k := k||':'||gen_random_uuid(); end if;
    if pending.state='waiting' then
      update public.coach_outreach set due_at=due,once_key=k,held=false,updated_at=stamp,
        body=words where id=pending.id;
    else
      if pending.state='snoozed' then
        update public.coach_outreach set state='opened',updated_at=stamp where id=pending.id;
      end if;
      insert into public.coach_outreach(user_id,kind,due_at,body,target_id,once_key,created_at,updated_at)
        values(u,'job',due,words,task.id,k,stamp,stamp);
    end if;
    return reply;
  end if;
  reply := public.reach_before_move(u,op,a);
  if op='settings' and a ? 'taskId' and not reply ? 'error' then
    select coalesce(array_agg(due_at order by due_at),'{}') into times from public.coach_outreach
      where user_id=u and kind='job' and target_id=(a->>'taskId')::uuid
        and once_key like 'task:%' and state in ('waiting','snoozed');
    return reply || jsonb_build_object('reminderAt',times[1],'reminderTimes',times);
  end if;
  return reply;
exception when invalid_text_representation or numeric_value_out_of_range then return '{"error":"validation"}';
end $$;
revoke execute on function public.flow_reach(uuid,text,jsonb) from public,anon,authenticated;
