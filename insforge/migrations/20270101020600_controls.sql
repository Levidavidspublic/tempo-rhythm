-- Service only. The session gate supplies u. No words, prompts or credentials.
create table public.part_controls (
  user_id uuid primary key references auth.users(id) on delete cascade,
  version int not null default 0,
  prefs jsonb not null default '{}' check(jsonb_typeof(prefs)='object' and octet_length(prefs::text)<=32768),
  usage jsonb not null default '{}'
);
alter table public.part_controls enable row level security;
revoke all on public.part_controls from public,anon,authenticated;

create function public.part_controls_op(u uuid, op text, a jsonb) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $$
declare
  item public.part_controls;
  f text:=a->>'feature';
  stamp text:=to_char(statement_timestamp() at time zone 'UTC','YYYY-MM-DD');
  daily int;
  monthly int;
  total_day bigint;
  total_month bigint;
  cost int;
  used jsonb;
begin
  perform 1 from public.account_gate g join auth.users person on person.id=g.user_id
    where g.user_id=u and g.approval_status='approved' and g.is_active is not false
      and g.deleted_at is null and person.email_verified for share of g;
  if not found then return '{"error":"approval"}'; end if;
  if op='read' then
    select * into item from public.part_controls where user_id=u;
    return jsonb_build_object('version',coalesce(item.version,0),'values',coalesce(item.prefs,'{}'));
  end if;
  if op not in ('save','reserve') then return '{"error":"validation"}'; end if;
  insert into public.part_controls(user_id) values(u) on conflict do nothing;
  select * into strict item from public.part_controls where user_id=u for update;
  if item.version is distinct from (a->>'version')::int then return '{"error":"stale"}'; end if;
  if op='save' then
    update public.part_controls set prefs=a->'values',version=version+1 where user_id=u returning * into item;
    return jsonb_build_object('version',item.version,'values',item.prefs);
  end if;
  -- Internal only. Reserve the full upper bound atomically in cents, never reset it with preferences.
  cost:=(a->>'cents')::int;
  if cost is null or cost<=0 or cost>99999999 or f is null or f !~ '^[A-Z]{1,30}$' then return '{"error":"validation"}'; end if;
  if item.prefs->>'AI-ALL-ON' is distinct from 'on' or item.prefs->>('AI-'||f||'-ON')='off' then return '{"error":"forbidden"}'; end if;
  used:=item.usage->f;
  daily:=case when used->>'date'=stamp then (used->>'day')::int else 0 end;
  monthly:=case when left(used->>'date',7)=left(stamp,7) then (used->>'month')::int else 0 end;
  -- The person row is locked above. Count all features (including the All AI
  -- example itself) without maintaining a second, possibly divergent balance.
  select coalesce(sum((v->>'day')::int) filter (where v->>'date'=stamp),0),
         coalesce(sum((v->>'month')::int) filter (where left(v->>'date',7)=left(stamp,7)),0)
    into total_day,total_month from jsonb_each(item.usage) as entries(k,v);
  -- An absent proposal adds no cap. A saved zero is a hard stop.
  if daily+cost>100*(item.prefs->>('AI-'||f||'-DAY'))::numeric
     or monthly+cost>100*(item.prefs->>('AI-'||f||'-MONTH'))::numeric
     or total_day+cost>100*(item.prefs->>'AI-ALL-DAY')::numeric
     or total_month+cost>100*(item.prefs->>'AI-ALL-MONTH')::numeric
  then return '{"error":"rate-limit"}'; end if;
  used:=jsonb_build_object('date',stamp,'day',daily+cost,'month',monthly+cost);
  update public.part_controls set usage=jsonb_set(usage,array[f],used) where user_id=u;
  return used || jsonb_build_object('totalDay',total_day+cost,'totalMonth',total_month+cost);
end $$;
revoke all on function public.part_controls_op(uuid,text,jsonb) from public,anon,authenticated;
