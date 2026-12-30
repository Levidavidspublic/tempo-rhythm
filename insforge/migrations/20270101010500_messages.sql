-- CONNECT-06. Server RPC only. Undo after exporting thoughts: insforge/undo/messages.sql
create table public.message_links (
  user_id uuid references auth.users on delete cascade,
  channel text check(channel in ('mail','telegram')),
  destination text,
  challenge text unique,
  expires timestamptz,
  issued timestamptz not null default now(),
  morning boolean not null default false,
  reminders boolean not null default false,
  changed timestamptz not null default now(),
  primary key(user_id,channel),
  unique(channel,destination)
);
create table public.message_items (
  user_id uuid not null references auth.users on delete cascade,
  id uuid primary key default gen_random_uuid(),
  channel text not null check(channel in ('mail','telegram')),
  event text not null,
  body text check(length(body) between 1 and 20000),
  archived boolean not null default false,
  arrived timestamptz not null default now(),
  unique(channel,event)
);
create index message_recent on public.message_items(user_id,arrived desc);
alter table public.message_links enable row level security;
alter table public.message_items enable row level security;
revoke all on public.message_links,public.message_items from public,anon,authenticated;
-- No client policies. The admin RPC gets its owner from the approved server session.
create function public.flow_messages(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare
  ch text := a->>'channel';
  dest text := a->>'destination';
  l public.message_links;
  item record;
  result jsonb := '[]';
  stamp bigint := floor(extract(epoch from now())*1000);
begin
  if op in ('outbound','receive','redeem') and u is distinct from '00000000-0000-0000-0000-000000000000'::uuid then
    return '{"error":"forbidden"}';
  end if;
  if op='outbound' then
    -- Reach has already chosen the words, local day, pause and daily limit.
    -- Claim once, only while still timely and allowed. No replay on relink.
    for item in
      select b.user_id,b.channel,b.destination,c.body,c.id
      from public.message_links b join public.coach_outreach c using(user_id)
      join public.account_gate g using(user_id)
      join auth.users person on person.id=b.user_id and person.email_verified
      join public.outreach_settings s using(user_id)
      left join public.user_preferences p on p.user_id=b.user_id and p.deleted_at is null
      where g.approval_status='approved' and coalesce(g.is_active,true) and g.deleted_at is null
        and b.destination is not null and c.state='sent' and not c.held
        and ((c.kind='morning' and b.morning) or (c.kind in ('start','job') and b.reminders))
        and c.sent_at between greatest(stamp-600000,ceil(extract(epoch from b.changed)*1000)::bigint) and stamp
        and coalesce(s.paused_until,0)<=stamp and p.in_app_notifications is not false
        and coalesce(s.timezone,p.time_zone) is not null
        and not public.reach_quiet((now() at time zone coalesce(s.timezone,p.time_zone))::time,s.quiet_from,s.quiet_to)
        and not exists(select from public.message_items i where i.channel=b.channel and i.event='out:'||c.id)
      order by c.sent_at limit 20 for update of b skip locked
    loop
      insert into public.message_items(user_id,channel,event) values(item.user_id,item.channel,'out:'||item.id)
        on conflict do nothing;
      if found then result := result || jsonb_build_object('channel',item.channel,'destination',item.destination,
        'text',item.body,'id',item.id); end if;
    end loop;
    return jsonb_build_object('deliveries',result);
  end if;
  if op in ('receive','redeem') then
    select * into l from public.message_links b where b.channel=ch and
      case when op='redeem' then b.challenge=a->>'challenge' and b.expires>clock_timestamp() and b.destination is null
      else b.destination=dest end for update;
    if not found then return '{"error":"forbidden"}'; end if;
    u := l.user_id;
  end if;
  if not exists(select from public.account_gate g join auth.users person on person.id=g.user_id and person.email_verified where g.user_id=u and g.deleted_at is null
      and coalesce(g.is_active,true) and g.approval_status='approved') then return '{"error":"forbidden"}'; end if;
  if op='redeem' then
    update public.message_links set destination=dest,challenge=null,expires=null,changed=now()
      where user_id=u and channel=ch;
    return '{"linked":true}';
  elsif op='receive' then
    if exists(select from public.message_items where channel=ch and event='in:'||(a->>'event')) then
      return '{"duplicate":true}';
    end if;
    if (select count(*) from public.message_items where user_id=u and channel=ch and body is not null
        and arrived>now()-interval '1 hour')>=30 then return '{"error":"limit"}'; end if;
    insert into public.message_items(user_id,channel,event,body) values(u,ch,'in:'||(a->>'event'),a->>'text')
      on conflict do nothing;
    return '{"saved":true}';
  elsif op='issue' then
    insert into public.message_links(user_id,channel,challenge,expires) values(u,ch,a->>'challenge',now()+interval '10 minutes')
      on conflict(user_id,channel) do update set challenge=excluded.challenge,expires=excluded.expires,issued=now()
        where message_links.destination is null and message_links.issued<=now()-interval '30 seconds';
    if not found then return '{"error":"validation"}'; end if;
  elsif op='unlink' then
    update public.message_links set destination=null,challenge=null,expires=null,morning=false,reminders=false,
      issued='-infinity',changed=now() where user_id=u and channel=ch;
  elsif op='settings' then
    update public.message_links set morning=(a->>'morning')::boolean,reminders=(a->>'reminders')::boolean,changed=now()
      where user_id=u and channel=ch and destination=a->>'expected';
    if not found then return '{"error":"forbidden"}'; end if;
  elsif op in ('archive','restore') then
    update public.message_items set archived=(op='archive') where user_id=u and id=(a->>'id')::uuid and body is not null;
    if not found then return '{"error":"forbidden"}'; end if;
  elsif op<>'list' then return '{"error":"validation"}';
  end if;
  return jsonb_build_object(
    'links',coalesce((select jsonb_agg(jsonb_build_object('channel',channel,'destination',destination,
      'morning',morning,'reminders',reminders)) from public.message_links where user_id=u and destination is not null),'[]'),
    'items',coalesce((select jsonb_agg(t) from (select id,channel,body,archived from public.message_items
      where user_id=u and body is not null and archived=coalesce((a->>'history')::boolean,false)
      order by arrived desc,id limit 10 offset coalesce((a->>'offset')::integer,0)) t),'[]'));
exception when unique_violation then return '{"error":"forbidden"}';
end $$;
revoke all on function public.flow_messages(uuid,text,jsonb) from public,anon,authenticated;
