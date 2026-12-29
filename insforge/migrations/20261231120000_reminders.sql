-- Service-only, like flow_reach. No client can supply the owner or claim a batch.
create table public.part_reminders (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users on delete cascade,
 step text not null check(length(btrim(step)) between 1 and 240),
 due bigint, channel text not null check(channel in ('app','push','mail')),
 follow text not null check(follow in ('once','small','tonight','stop')),
 repeated boolean not null default false,
 state text not null default 'waiting' check(state in ('waiting','sent','done','expired')),
 batch_id uuid, previous jsonb, changed bigint not null
);
create index part_due on public.part_reminders(due) where due is not null;
create index part_owner on public.part_reminders(user_id);
create table public.part_reminder_mail (
 user_id uuid primary key references auth.users on delete cascade,
 token uuid unique not null default gen_random_uuid()
);
create table public.part_reminder_log (
 id uuid primary key references public.coach_outreach on delete cascade,
 user_id uuid not null references auth.users on delete cascade,
 sent bigint not null, body text not null, phone text, mail text
);
create index part_history on public.part_reminder_log(user_id,sent desc);
alter table public.part_reminders enable row level security;
alter table public.part_reminder_mail enable row level security;
alter table public.part_reminder_log enable row level security;
revoke all on public.part_reminders,public.part_reminder_log,public.part_reminder_mail from public,anon,authenticated;

create function public.flow_reminders(u uuid, op text, a jsonb) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,public as $$
declare
 stamp bigint := public.reach_ms(clock_timestamp());
 s public.outreach_settings;
 r public.part_reminders;
 wall timestamp;
 evening bigint;
 batch uuid;
 ids uuid[];
 line text;
 phone boolean;
 email_on boolean;
 recipient text;
 token_id uuid;
 work jsonb := '[]';
begin
 if u='00000000-0000-0000-0000-000000000000' then
  if op='stop' then
   delete from public.part_reminder_mail where token=(a->>'token')::uuid returning user_id into u;
   update public.part_reminders set channel='app' where user_id=u and channel='mail';
   return '{}';
  elsif op='receipt' then
   update public.part_reminder_log set phone=a->>'phone',mail=a->>'mail' where id=(a->>'id')::uuid;
   return '{}';
  elsif op<>'tick' then return '{"error":"validation"}'; end if;
  stamp := (a->>'now')::bigint;
  -- Same per-person lock and daily ledger as reach_person. Claim before network I/O.
  for s in select o.* from public.outreach_settings o where o.timezone is not null
   and exists(select from public.account_gate g
    join auth.users x on x.id=g.user_id and x.email_verified
    join public.profiles p on p.user_id=g.user_id and p.onboarded_at is not null
    where g.user_id=o.user_id and g.approval_status='approved' and coalesce(g.is_active,true) and g.deleted_at is null)
   and exists(select from public.part_reminders p where p.user_id=o.user_id and due<=stamp)
   -- The concurrent coach tick can hold this row without handling any reminders.
   order by o.user_id for update loop
   u:=s.user_id;
   wall:=to_timestamp(stamp/1000.0) at time zone s.timezone;
   update public.part_reminders set due=null,state=case when state='waiting' then 'expired' else state end
    where user_id=u and due<stamp-900000;
   continue when coalesce(s.paused_until,0)>stamp or public.reach_quiet(wall::time,s.quiet_from,s.quiet_to)
    or exists(select from public.user_preferences where user_id=u and deleted_at is null and in_app_notifications=false);
   continue when (select count(*) from public.coach_outreach where user_id=u and
     sent_at>=public.reach_ms(wall::date::timestamp at time zone s.timezone)
     and sent_at<public.reach_ms((wall::date+1)::timestamp at time zone s.timezone))>=s.max_per_day;
   select array_agg(id order by due,id),bool_or(channel='push'),bool_or(channel='mail'),
     string_agg(case when repeated and follow='small' then 'Try just 1 minute. ' else '' end||step,E'\n' order by due,id)
    into ids,phone,email_on,line from public.part_reminders where user_id=u and due<=stamp;
   continue when ids is null;
   batch:=gen_random_uuid();
   evening:=public.reach_ms((wall::date+s.evening_at) at time zone s.timezone);
   insert into public.coach_outreach(id,user_id,kind,due_at,sent_at,body,target_id,state,once_key,created_at,updated_at)
    values(batch,u,'job',stamp,stamp,case when length(line)>1000 then 'Open Notifications for your first steps.' else line end,
     batch,'sent','reminder:'||batch,stamp,stamp);
   update public.coach_outreach set state='opened' where user_id=u
    and id in (select batch_id from public.part_reminders where user_id=u and id=any(ids))
    and not exists(select from public.part_reminders p where p.batch_id=coach_outreach.id
      and p.state='sent' and not (p.id=any(ids)));
   update public.part_reminders set state='sent',batch_id=batch,previous=null,changed=stamp,repeated=true,
    due=case when repeated or follow='stop' then null when follow='tonight' then
     case when evening>stamp then evening end else stamp+600000 end
    where user_id=u and id=any(ids);
   select m.token,b.email into token_id,recipient from public.part_reminder_mail m join auth.users b on b.id=m.user_id
    where m.user_id=u and email_on and b.email_verified;
   insert into public.part_reminder_log values(batch,u,stamp,line,case when phone then 'unknown' end,
    case when email_on then 'unknown' end);
   work:=work||jsonb_build_object('id',batch,'phone',phone,'mail',email_on,'to',recipient,'token',token_id,
    'targets',coalesce((select jsonb_agg(jsonb_build_object('id',id,'endpoint',endpoint,'keys',keys))
      from public.push_subscriptions where user_id=u and deleted_at is null and phone and s.browser_on),'[]'));
  end loop;
  return jsonb_build_object('work',work);
 end if;
 select * into s from public.outreach_settings where user_id=u for update;
 if not found or s.timezone is null then return '{"error":"missing"}'; end if;
 wall:=to_timestamp(stamp/1000.0) at time zone s.timezone;
 if op='add' then
  if (a->>'due')::bigint<=stamp or a->>'due' is null then return '{"error":"validation"}'; end if;
  -- The settings row above serializes retries from the same account.
  update public.part_reminders set channel=a->>'channel',follow=a->>'follow',changed=stamp
   where user_id=u and due=(a->>'due')::bigint and btrim(step)=btrim(a->>'step') and state='waiting';
  if not found then
   insert into public.part_reminders(user_id,step,due,channel,follow,changed)
    values(u,a->>'step',(a->>'due')::bigint,a->>'channel',a->>'follow',stamp);
  end if;
  if a->>'channel'='mail' then insert into public.part_reminder_mail(user_id) values(u) on conflict do nothing; end if;
 elsif op in ('done','later','undo') then
  select * into r from public.part_reminders where user_id=u and id=(a->>'id')::uuid for update;
  if not found then return '{"error":"missing"}'; end if;
  if op='undo' then
   if r.previous is null or r.changed<stamp-60000 then return '{"error":"expired"}'; end if;
   update public.part_reminders set state=previous->>'state',due=(previous->>'due')::bigint,previous=null,changed=stamp where id=r.id;
  else
   if r.state='done' then return '{"error":"stale"}'; end if;
   update public.part_reminders set previous=jsonb_build_object('state',state,'due',due),changed=stamp,
    state=case when op='done' then 'done' else 'waiting' end,
    due=case when op='done' then null when a->>'delay'='tomorrow' then
     public.reach_ms(((wall::date+1)+s.morning_at) at time zone s.timezone)
     when a->>'delay'='hour' then stamp+3600000 else stamp+600000 end where id=r.id;
  end if;
  -- Keep the shared Today card until the last step of this bundle is answered.
  update public.coach_outreach set state=case when exists(
    select from public.part_reminders where user_id=u and batch_id=r.batch_id and state='sent'
  ) then 'sent' else 'opened' end where user_id=u and id=r.batch_id;
 elsif op<>'list' then return '{"error":"validation"}'; end if;
 return jsonb_build_object('items',coalesce((select jsonb_agg(jsonb_build_object('id',id,'step',step,'due',due,
  'channel',channel,'follow',follow,'state',state) order by (state='sent') desc,due) from public.part_reminders
  where user_id=u and state<>'done'),'[]'),'history',coalesce((select jsonb_agg(h) from
  (select id,body,sent,l.phone,mail from public.part_reminder_log l where user_id=u order by sent desc limit 50) h),'[]'));
end $$;
revoke execute on function public.flow_reminders(uuid,text,jsonb) from public,anon,authenticated;
