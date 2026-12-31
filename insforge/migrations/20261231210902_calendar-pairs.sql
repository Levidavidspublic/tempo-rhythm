-- Both direct RLS writes and service functions reach these triggers. A decision
-- belongs to an unordered pair, never to the whole day or an account-wide flag.
create table public.calendar_pairs (
  user_id uuid references auth.users on delete cascade,
  first_key text, second_key text,
  primary key(user_id,first_key,second_key)
);
alter table public.calendar_pairs enable row level security;
revoke all on public.calendar_pairs from public,anon,authenticated;

create function public.calendar_check(u uuid, k text, s bigint, e bigint, keep jsonb default null, first_day date default null, last_day date default null)
returns jsonb language plpgsql set search_path=pg_catalog,pg_temp as $$
declare
  z text;
  hits jsonb;
  nearest bigint;
  margin constant bigint := 14*86400000;
begin
  select coalesce((select time_zone from public.user_preferences where user_id=u and deleted_at is null),
    (select timezone from public.outreach_settings where user_id=u),'UTC') into z;
  if first_day is not null then
    s := public.task_due_at(null,first_day,z);
    e := public.task_due_at(null,last_day,z);
  end if;
  if num_nulls(u,k,s,e)>0 or e<=s or k !~ '^(block|event):[0-9a-f-]{36}$'
    then raise invalid_parameter_value; end if;
  with busy as materialized (
    select 'block:'||b.id as key,b.title,b.starts_at_ms as lo,b.ends_at_ms as hi
      from public.time_blocks b where b.user_id=u and b.deleted_at is null and b.status='planned'
      and 'block:'||b.id<>k and b.starts_at_ms<e+margin and b.ends_at_ms>s-margin
      and not exists(select from public.tasks t where t.user_id=u and t.id=b.task_id and t.status='done')
    union all
    select 'event:'||id,title,starts_at_ms,coalesce(ends_at_ms,starts_at_ms+1800000)
      from public.calendar_events where user_id=u and deleted_at is null and 'event:'||id<>k
      and starts_at_ms<e+margin and coalesce(ends_at_ms,starts_at_ms+1800000)>s-margin
    union all
    select 'event:'||id,title,public.task_due_at(null,start_date,z),public.task_due_at(null,end_date,z)
      from public.calendar_events where user_id=u and deleted_at is null and 'event:'||id<>k
      and start_date<=(to_timestamp((e+margin)/1000.0) at time zone z)::date
      and end_date>(to_timestamp((s-margin)/1000.0) at time zone z)::date
    union all
    select 'quiet:'||d,'Quiet time',
      (extract(epoch from ((d+quiet_from) at time zone z))*1000)::bigint,
      (extract(epoch from ((d+(quiet_to<=quiet_from)::int+quiet_to) at time zone z))*1000)::bigint
      from public.outreach_settings cross join lateral (
        select (to_timestamp(s/1000.0) at time zone z)::date+i d
          from generate_series(-15,14+least(366,(e-s)/86400000)::int) i
      ) days where user_id=u
  ), collisions as (
    select key,title,greatest(lo,s) at_ms,ceil((least(hi,e)-greatest(lo,s))/60000.0) mins
    from busy where lo<e and hi>s and not exists (
      select from public.calendar_pairs where user_id=u and first_key=least(k,key) and second_key=greatest(k,key))
  ), candidates as (
    select ceil(hi/60000.0)::bigint*60000 at_ms from busy where first_day is null
    union select floor((lo-(e-s))/60000.0)::bigint*60000 from busy where first_day is null
    union select public.task_due_at(null,first_day+i,z) from generate_series(-14,14) i where first_day is not null
  )
  select (select jsonb_agg(jsonb_build_object('key',key,'title',title,'at',at_ms,'minutes',mins)
      order by at_ms,key) from collisions),
    (select at_ms from candidates where exists(select from collisions) and abs(at_ms-s)<=margin
      and not exists(select from busy where lo<case when first_day is null then at_ms+(e-s)
        else public.task_due_at(null,(to_timestamp(at_ms/1000.0) at time zone z)::date+(last_day-first_day),z)
        end and hi>at_ms)
      order by abs(at_ms-s),at_ms desc limit 1)
    into hits,nearest;
  if hits is null then return '{}'; end if;
  if hits=keep then
    insert into public.calendar_pairs select u,least(k,x->>'key'),greatest(k,x->>'key')
      from jsonb_array_elements(hits) x on conflict do nothing;
    return '{}';
  end if;
  return jsonb_build_object('overlap',jsonb_build_object('key',k,'start',s,'end',e,
    'zone',z,'hits',hits,'nearest',nearest));
end $$;

-- Serialize checks across the two tables, including writes from different devices.
create function public.calendar_guard() returns trigger language plpgsql security definer
set search_path=pg_catalog,pg_temp as $$
declare
  k text;
  result jsonb;
begin
  if new.deleted_at is not null then return new; end if;
  if tg_table_name='time_blocks' then
    if new.status<>'planned' then return new; end if;
    k := 'block:'||new.id;
  else k := 'event:'||new.id;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text,0));
  if new.starts_at_ms is null then
    result := public.calendar_check(new.user_id,k,null,null,null,new.start_date,new.end_date);
  else
    result := public.calendar_check(new.user_id,k,new.starts_at_ms,coalesce(new.ends_at_ms,new.starts_at_ms+1800000));
  end if;
  if result ? 'overlap' then raise exception using errcode='PT409', message=result::text; end if;
  return new;
end $$;
revoke execute on function public.calendar_guard(),public.calendar_check(uuid,text,bigint,bigint,jsonb,date,date)
  from public,anon,authenticated;
create trigger calendar_guard after insert or update of starts_at_ms,ends_at_ms,deleted_at,status
  on public.time_blocks for each row execute function public.calendar_guard();
create trigger calendar_guard after insert or update of starts_at_ms,ends_at_ms,start_date,end_date,deleted_at
  on public.calendar_events for each row execute function public.calendar_guard();
do $$
declare
  body text := pg_get_functiondef('public.flow_today(uuid,text,jsonb)'::regprocedure);
  edit record;
begin
  for edit in select * from (values
    ($old$  if op='move' then
    key_id$old$,
     $new$  if op='check_time' then
    return public.calendar_check(u,a->>'key',(a->>'start')::bigint,(a->>'end')::bigint,a->'keep',
      (a->>'firstDay')::date,(a->>'lastDay')::date);
  end if;
  if op='move' then
    key_id$new$),
    ($old$insert into public.time_blocks(user_id,day_plan_id$old$,
     $new$insert into public.time_blocks(id,user_id,day_plan_id$new$),
    ($old$values(u,plan.id,d,task.title$old$,
     $new$values(coalesce((a->>'blockId')::uuid,gen_random_uuid()),u,plan.id,d,task.title$new$),
    ($old$exception
  when no_data_found or foreign_key_violation$old$,
     $new$exception
  when sqlstate 'PT409' then return sqlerrm::jsonb||jsonb_build_object('clock',zone);
  when no_data_found or foreign_key_violation$new$)
  ) edits(original,replacement) loop
    if length(body)-length(replace(body,edit.original,'')) <> length(edit.original) then
      raise exception 'Unexpected definition of flow_today';
    end if;
    body := replace(body,edit.original,edit.replacement);
  end loop;
  execute body;
end $$;
do $$
declare
  body text := pg_get_functiondef('public.flow_proposal(uuid,text,jsonb)'::regprocedure);
  edit record;
begin
  for edit in select * from (values
    ($old$exception
  when no_data_found or foreign_key_violation$old$,
     $new$exception
  when sqlstate 'PT409' then return sqlerrm::jsonb||jsonb_build_object('payload',p.payload);
  when no_data_found or foreign_key_violation$new$)
  ) edits(original,replacement) loop
    if length(body)-length(replace(body,edit.original,'')) <> length(edit.original) then
      raise exception 'Unexpected definition of flow_proposal';
    end if;
    body := replace(body,edit.original,edit.replacement);
  end loop;
  execute body;
end $$;
