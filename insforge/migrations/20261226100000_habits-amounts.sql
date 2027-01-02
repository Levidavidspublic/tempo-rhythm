-- Undo: insforge/undo/habits_amounts.sql. A live check still means a completed day.
alter table public.habits
  add column amount integer check (amount between 1 and 9999),
  add column unit text check (length(btrim(unit)) between 1 and 32),
  add column day_part text check (day_part in ('morning','afternoon','evening','any')),
  add column days_a_week smallint check (days_a_week between 1 and 7),
  add column after_label text check (length(btrim(after_label)) between 1 and 240);

-- An immutable receipt per gesture. Distinct additions commute. Undo and changing
-- the day's choice both require the last receipt seen on screen.
-- On a write this links to the preceding live write. On Undo it is the new stack top.
create table public.habit_entries (
  user_id uuid not null,
  request_id uuid not null,
  habit_id uuid not null,
  local_date date not null,
  action text not null check (action in ('add','undo','keep','show','history','noop')),
  total integer not null check (total >= 0),
  prior integer not null,
  prior_done boolean not null default false,
  
  previous_write uuid,
  sequence_id bigint generated always as identity,
  primary key(user_id,request_id),
  foreign key(user_id,habit_id) references public.habits(user_id,id) on delete cascade
);
create index habit_entries_day on public.habit_entries(user_id,local_date,habit_id,sequence_id desc);
alter table public.habit_entries enable row level security;
revoke all on public.habit_entries from public, anon, authenticated;

create function public.flow_habits(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  stamp bigint := floor(extract(epoch from clock_timestamp())*1000);
  zone text;
  d date;
  h public.habits%rowtype;
  prev public.habit_entries%rowtype;
  top_write uuid;
  choice public.habit_entries%rowtype;
  tick public.habit_check_ins%rowtype;
  rid uuid;
  key_id uuid;
  n integer;
  before_count integer;
  done_after boolean;
  target integer;
  result jsonb;
begin
  if u is null then raise insufficient_privilege; end if;
  if jsonb_typeof(a) is distinct from 'object' then raise invalid_parameter_value; end if;
  select coalesce((select time_zone from public.user_preferences where user_id=u and deleted_at is null),
    (select name from pg_timezone_names where name=a->>'browserZone'),'UTC') into zone;
  d := (statement_timestamp() at time zone zone)::date;

  if op in ('keep','show') then
    perform pg_advisory_xact_lock(hashtextextended('habits:'||u,0));
  end if;
  if op in ('list','keep','show') then
    select * into choice from public.habit_entries where user_id=u and local_date=d
      and action in ('keep','show') order by sequence_id desc limit 1;
  end if;
  if op='list' then
    with latest as (
      select distinct on (habit_id,local_date) habit_id,local_date,total,request_id
      from public.habit_entries where user_id=u and local_date between d-41 and d
        and action not in ('keep','show','noop') order by habit_id,local_date,sequence_id desc
    ), checks as (
      select habit_id,local_date,id from public.habit_check_ins where user_id=u
        and local_date between d-41 and d and deleted_at is null
    ), days as (
      select habit_id,jsonb_object_agg(local_date,jsonb_build_object(
        'count',coalesce(total,1),'done',id is not null,'seen',coalesce(request_id,id))) as history
      from latest full join checks using (habit_id,local_date) group by habit_id
    )
    select coalesce(jsonb_agg(jsonb_build_object(
      'id',x.id,'name',x.name,'version',x.updated_at,'cadence',x.cadence,'amount',x.amount,
      'unit',x.unit,'days',x.days_a_week,'part',x.day_part,'after',x.after_label,
      'history',coalesce(days.history,'{}')) order by x.created_at,x.id),'[]')
      into result from public.habits x left join days on x.id=days.habit_id
      where x.user_id=u and x.deleted_at is null;
    return jsonb_build_object('items',result,'removed',(
      select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'version',updated_at,
        'remaining',deleted_at+300000-stamp) order by deleted_at desc),'[]')
      from public.habits where user_id=u and deleted_at between stamp-300000 and stamp
    ),'day',d,'seen',choice.request_id,
      'keep',case when choice.action='keep' then choice.habit_id end);
  end if;

  key_id := (a->>'id')::uuid;
  if op<>'create' then
    select * into strict h from public.habits where user_id=u and id=key_id
      and (deleted_at is null or (op='restore' and deleted_at between stamp-300000 and stamp)) for update;
    if h.updated_at is distinct from (a->>'version')::bigint then return '{"error":"stale"}'; end if;
  end if;
  if op in ('remove','restore') then
    if (h.deleted_at is null) <> (op='remove') then return '{"error":"stale"}'; end if;
    update public.habits set deleted_at=case when op='remove' then stamp end,
      updated_at=greatest(stamp,h.updated_at+1) where user_id=u and id=key_id returning updated_at into stamp;
    return jsonb_build_object('id',key_id,'version',stamp);
  end if;
  if op in ('create','edit') then
    if jsonb_typeof(a->'name') is distinct from 'string' or length(btrim(a->>'name')) not between 1 and 120
      or (a->>'unit' is not null and jsonb_typeof(a->'unit')<>'string')
      or (a->>'after' is not null and jsonb_typeof(a->'after')<>'string')
      then raise invalid_parameter_value; end if;
    if op='create' then
      insert into public.habits(id,user_id,name,cadence,created_at,updated_at,amount,unit,day_part,days_a_week,after_label)
        values(key_id,u,btrim(a->>'name'),a->>'cadence',stamp,stamp,(a->>'amount')::integer,
          a->>'unit',a->>'part',(a->>'days')::smallint,a->>'after');
    else
      update public.habits set name=btrim(a->>'name'),cadence=a->>'cadence',amount=(a->>'amount')::integer,
        unit=a->>'unit',day_part=a->>'part',days_a_week=(a->>'days')::smallint,after_label=a->>'after',
        updated_at=greatest(stamp,h.updated_at+1) where user_id=u and id=key_id;
    end if;
    return jsonb_build_object('id',key_id);
  end if;

  rid := (a->>'request')::uuid;
  if rid is null or op not in ('keep','show','add','undo','history') then raise invalid_parameter_value; end if;
  if exists(select from public.habit_entries where user_id=u and request_id=rid) then
    return jsonb_build_object('replayed',true);
  end if;
  if op='history' or (op='undo' and a->'past'='true'::jsonb) then
    if public.flow_proposal_day(a,'date') not between d-41 and d-1 then raise invalid_parameter_value; end if;
    d := public.flow_proposal_day(a,'date');
  elsif d is distinct from public.flow_proposal_day(a,'date') then
    if op in ('add','undo') and a->'today'='true'::jsonb then return jsonb_build_object('newDay',d); end if;
    return '{"error":"stale"}';
  end if;
  if op in ('keep','show') then
    if choice.request_id is distinct from (a->>'seen')::uuid then return '{"error":"stale"}'; end if;
    insert into public.habit_entries(user_id,request_id,habit_id,local_date,action,total,prior)
      values(u,rid,key_id,d,op,0,0);
    return jsonb_build_object('keep',case when op='keep' then key_id end,'seen',rid);
  end if;

  select * into prev from public.habit_entries where user_id=u and habit_id=key_id and local_date=d
    and action not in ('keep','show','noop') order by sequence_id desc limit 1;
  select * into tick from public.habit_check_ins where user_id=u and habit_id=key_id
    and local_date=d and deleted_at is null for update;
  target := coalesce(h.amount,1);
  before_count := coalesce(prev.total,case when tick.id is null then 0 else target end);
  top_write := case when prev.action='undo' then prev.previous_write else prev.request_id end;
  if op<>'add' and coalesce(prev.request_id,tick.id) is distinct from (a->>'seen')::uuid then
    return '{"error":"stale"}';
  end if;
  -- Goal edits never write checks. A tap can confirm an existing amount without adding to it.
  if op='undo' then
    if top_write is null then
      n := 0;
      done_after := false;
    else
      select prior,prior_done,previous_write into strict n,done_after,top_write from public.habit_entries
        where user_id=u and request_id=top_write and habit_id=key_id and local_date=d;
    end if;
  elsif op='history' and a ? 'count' then
    n := (a->>'count')::integer;
    if n is null or n not between 0 and 9999 then raise invalid_parameter_value; end if;
  elsif tick.id is null and before_count>=target and not (op='add' and h.unit='minutes' and a ? 'minutes') then
    n := before_count;
  elsif op='history' then
    if before_count>0 and tick.id is null then raise invalid_parameter_value; end if;
    n := case when tick.id is null then target else 0 end;
  elsif tick.id is not null and ((target=1 and coalesce(h.unit,'times')='times') or a->'confirm'='true'::jsonb) then
    n := before_count;
    done_after := true;
  else
    n := case when h.unit='minutes' then (a->>'minutes')::integer else 1 end;
    if n is null or n not between 1 and 480 then raise invalid_parameter_value; end if;
    n := before_count+n;
  end if;
  done_after := coalesce(done_after,n>=target);
  -- Remember even an inert gesture so a late retry cannot resurrect an undone tick.
  if n=before_count and done_after=(tick.id is not null) then
    insert into public.habit_entries(user_id,request_id,habit_id,local_date,action,total,prior)
      values(u,rid,key_id,d,'noop',n,before_count);
    return jsonb_build_object('count',n,'seen',coalesce(prev.request_id,tick.id));
  end if;
  insert into public.habit_entries(user_id,request_id,habit_id,local_date,action,total,prior,prior_done,previous_write)
    values(u,rid,key_id,d,op,n,before_count,tick.id is not null,top_write);
  if done_after and tick.id is null then
    insert into public.habit_check_ins(user_id,habit_id,local_date,source,checked_at,created_at,updated_at)
      values(u,key_id,d,'habits',stamp,stamp,stamp);
  elsif not done_after and tick.id is not null then
    update public.habit_check_ins set deleted_at=stamp,updated_at=greatest(stamp,tick.updated_at+1)
      where user_id=u and id=tick.id;
  end if;
  return jsonb_build_object('count',n,'seen',rid);
exception
  when no_data_found or foreign_key_violation then return '{"error":"missing"}';
  when unique_violation then return '{"error":"conflict"}';
  when data_exception or check_violation or not_null_violation then return '{"error":"validation"}';
end $$;
revoke execute on function public.flow_habits(uuid,text,jsonb) from public, anon, authenticated;
