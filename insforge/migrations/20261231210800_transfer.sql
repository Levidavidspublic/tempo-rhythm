-- Additive. Undo with DROP FUNCTION public.my_things(uuid,text,text,jsonb);
-- To roll back, retain imported history by renaming the table:
-- ALTER TABLE public.imported_history RENAME TO imported_history_undo;
-- This is a readable record only. It never gives an imported edit permission to undo a change here.
alter table if exists public.imported_history_undo rename to imported_history;
create table if not exists public.imported_history (
  user_id uuid not null,
  note_id uuid not null,
  edits jsonb not null check (jsonb_typeof(edits)='array'),
  primary key(user_id,note_id),
  foreign key(user_id,note_id) references public.notes(user_id,id) on delete cascade
);
alter table public.imported_history enable row level security;
revoke all on public.imported_history from public,anon,authenticated;

-- The expected account pins long transfers to the session that started them.
create function public.my_things(expected uuid, action text, kind text, options jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare
  u uuid := auth.uid();
  tab text;
  names text;
  cols text;
  extra text := '';
  live text := 't.deleted_at is null';
  ordering text := 't.created_at,t.id';
  query text;
  data jsonb;
  item jsonb := options->'item';
  child jsonb;
  ignored text[] := array['created_at','updated_at','history'];
  -- Same relative routes as portable() in Transfer.tsx, including links inside nested text.
  route constant text := $re$(["\s(<]|\\[nrt])/(notes|tasks|rooms|conversations|habits|goals)/[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}\M$re$;
  fresh uuid := gen_random_uuid();
  singleton boolean := false;
  n integer;
  stamp bigint := (extract(epoch from clock_timestamp())*1000)::bigint;
begin
  if u is null or u is distinct from expected or not public.flow_ready() or public.access_is_agent(u)
    then raise insufficient_privilege; end if;
  if action='counts' then
    data:='{}';
    for child in select * from jsonb_array_elements(options->'kinds') loop
      data:=data||jsonb_build_object(child#>>'{}',public.my_things(u,'count',child#>>'{}',options)->'count');
    end loop;
    if options->'personal' is distinct from 'true'::jsonb then
      return jsonb_build_object('counts',data,
        'journals',(select count(*) from public.notes where user_id=u and deleted_at is null and page_type='journal'),
        'memories',public.my_things(u,'count','Memories','{"personal":true}')->'count');
    end if;
    return jsonb_build_object('counts',data);
  end if;
  if action='check' then return jsonb_build_object('now',stamp); end if;
  -- Only these literal columns may cross in either direction. No whole-row serialization.
  case kind
    when 'Pages' then
      tab:='notes'; names:='title,body,pinned,period_type,page_type,date,resting_at';
      -- Live undo fragments are short-lived. Never include a fragment after its window.
      -- Old text, including removed text, is part of the private choice.
      if options->'personal'='true'::jsonb then
        extra:=$q$,coalesce((select edits from public.imported_history h where h.user_id=$1 and h.note_id=t.id),'[]') || coalesce((
          select jsonb_agg(jsonb_build_object('at',o.applied_at_ms,'change',o.kind,
            'before',s->>'removedText','after',s->>'insertedText') order by o.applied_at_ms,seq)
          from public.page_operations o
          left join public.page_operation_payloads p on p.user_id=$1 and p.note_id=t.id and p.operation_id=o.id
            and p.deleted_at is null and p.undo_until_ms > $2 and p.payload->>'state'='available'
          left join lateral jsonb_array_elements(p.payload->'splices') with ordinality as edits(s,seq) on true
          where o.user_id=$1 and o.note_id=t.id and o.deleted_at is null and o.metadata_expires_at_ms > $2
        ),'[]') as history$q$;
        extra:=replace(extra,'$2',stamp::text);
      else
        live:=live||' and t.page_type is distinct from ''journal''';
      end if;
    when 'Tasks' then
      tab:='tasks'; names:='title,description,status,priority,energy,time_estimate,flexibility,do_on,due_at,due_on,completed_at,waiting_for,project_name';
      extra:=$q$,(select coalesce(jsonb_agg(jsonb_build_object('text',s->>'text','completed',s->'completed')),'[]')
        from jsonb_array_elements(t.checklist) s) as steps$q$;
    when 'Events' then tab:='calendar_events'; names:='title,starts_at_ms,ends_at_ms,start_date,end_date';
    when 'Goals' then tab:='goals'; names:='title,description,target_date,progress_percent,status';
    when 'Habits' then
      tab:='habits'; names:='name,cadence,amount,unit,day_part,days_a_week,after_label,current_streak,longest_streak,last_completed_at';
      extra:=$q$,(select coalesce(jsonb_agg(to_jsonb(d) order by d.day),'[]') from (
        select local_date as day,coalesce(total,1) as amount,c.checked_at,c.note from
        (select distinct on (local_date) local_date,total from public.habit_entries
          where user_id=$1 and habit_id=t.id and action in ('history','add','undo') order by local_date,sequence_id desc) h
        full join (select local_date,checked_at,note from public.habit_check_ins
          where user_id=$1 and habit_id=t.id and deleted_at is null) c using(local_date)
      ) d) as days$q$;
    when 'Coach talks' then
      tab:='conversations'; names:='title,technique,archived_at';
      extra:=$q$,(select coalesce(jsonb_agg(jsonb_build_object('role',m.role,'content',m.content,'at',m.created_at)
        order by m.created_at,m.id),'[]') from public.messages m where m.user_id=$1 and m.conversation_id=t.id
        and m.deleted_at is null and m.role in ('user','assistant')) as messages$q$;
    when 'Memories' then
      tab:='memories'; names:='content,sector,salience,decay_rate,last_accessed,access_count,source,imported_at';
      live:=live||' and t.room_id is null and t.superseded_by is null and t.valid_to is null';
      if options->'personal' is distinct from 'true'::jsonb then live:='false'; end if;
    when 'Reminders' then
      tab:='nags'; names:='label,enabled';
      extra:=$q$,(select coalesce(jsonb_agg(jsonb_build_object('text',s->>'text','source',s->>'source','status',s->>'status')),'[]')
        from jsonb_array_elements(t.phrases) s) as phrases$q$;
    when 'Quiet hours' then
      tab:='outreach_settings'; names:='timezone,morning_at,evening_at,quiet_from,quiet_to,max_per_day,paused_until';
      singleton:=true; live:='true'; ordering:='t.created_at';
    when 'Settings' then
      tab:='user_preferences'; names:='theme,locale,week_starts_on,time_zone,email_reminders,in_app_notifications,coach_web_search,zone_chosen';
      singleton:=true;
    when 'Coach settings' then tab:='coach_settings'; names:='dial,task_load'; singleton:=true;
    when 'Rooms' then
      tab:='rooms'; names:='title,purpose,archived_at'; live:='true';
      extra:=$q$,(select coalesce(jsonb_agg(jsonb_build_object('body',m.body,'at',m.created_at)
        order by m.created_at,m.id),'[]') from public.room_messages m where m.user_id=$1 and m.room_id=t.id
        and m.sender_kind='human') as messages$q$;
    when 'Study' then tab:='flow_items'; names:='title,body,enabled,kind'; live:=live||' and t.kind=''card''';
    when 'Templates' then tab:='templates'; names:='name,description,period_type,body';
    when 'Day history' then tab:='day_plans'; names:='local_date,timezone,intention,energy,status,committed_at,reflection,mood,mode';
    else raise invalid_parameter_value;
  end case;
  names:=names||',created_at,updated_at';
  query:=format(' from public.%I t where t.user_id=$1 and %s',tab,live);
  if action='count' then
    execute 'select count(*)'||query into n using u;
    return jsonb_build_object('count',n);
  end if;
  query:='select '||names||extra||query;
  if action='read' then
    execute 'select coalesce(jsonb_agg(to_jsonb(r)),''[]'') from ('||query||' order by '||ordering||' limit 40 offset $2) r'
      into data using u,(options->>'offset')::integer;
    return jsonb_build_object('rows',data);
  end if;
  if action is distinct from 'add' or jsonb_typeof(item) is distinct from 'object'
    or (kind='Study' and item->>'kind' is distinct from 'card')
    or (options->'personal' is distinct from 'true'::jsonb and
      (kind='Memories' or (kind='Pages' and item->>'page_type'='journal'))) then raise invalid_parameter_value; end if;
  perform pg_advisory_xact_lock(hashtextextended('transfer:'||u,0));
  -- Compare portable fields, never destination IDs. Existing preferences always win.
  -- A due day has a zone-dependent timestamp. A timed task still needs its exact instant.
  if kind='Tasks' and item->>'due_on' is not null then
    ignored:=array_append(ignored,'due_at');
  end if;
  -- Skip the exact prefilter if the first field itself may have lost a link address.
  if not singleton and position('/' in coalesce(item->>split_part(names,',',1),''))=0 then
    query:=query||format(' and t.%I::text is not distinct from ($3->>%L)',
      split_part(names,',',1),split_part(names,',',1));
  end if;
  execute 'select 1 from ('||query||') r where $2 or
    (to_jsonb(r)-$4)=($3-$4) or
    regexp_replace((to_jsonb(r)-$4)::text,$5,$6,''gi'')::jsonb=($3-$4) limit 1'
    into n using u,singleton,item,ignored,route,$sub$\1/\2$sub$;
  if n=1 then return '{"added":false}'; end if;
  if kind='Tasks' then
    names:=names||',checklist';
    item:=item||jsonb_build_object('checklist',(select jsonb_agg(jsonb_build_object(
      'id',gen_random_uuid(),'text',s->>'text','completed',(s->>'completed')::boolean))
      from jsonb_array_elements(item->'steps') s));
  elsif kind='Reminders' then
    names:=names||',phrases';
    item:=item||jsonb_build_object('phrases',(select coalesce(jsonb_agg(jsonb_build_object(
      'id','phr_0'||upper(left(replace(gen_random_uuid()::text,'-',''),25)),
      'text',s->>'text','source',s->>'source','status',s->>'status')),'[]')
      from jsonb_array_elements(item->'phrases') s));
  end if;
  if not singleton then names:=names||',id'; end if;
  cols:=names||',user_id';
  execute format('insert into public.%I (%s) select %s from jsonb_populate_record(null::public.%I,$1) on conflict do nothing',tab,cols,cols,tab)
    using item||jsonb_build_object('id',fresh,'user_id',u);
  get diagnostics n = row_count;
  if n=0 then return '{"added":false,"conflict":true}'; end if;
  if kind='Pages' and options->'personal'='true'::jsonb and jsonb_array_length(item->'history')>0 then
    insert into public.imported_history(user_id,note_id,edits)
      select u,fresh,jsonb_agg(jsonb_build_object('at',(s->>'at')::bigint,'change',s->>'change',
        'before',s->>'before','after',s->>'after')) from jsonb_array_elements(item->'history') s;
  elsif kind='Habits' then
    for child in select * from jsonb_array_elements(item->'days') loop
      insert into public.habit_entries(user_id,request_id,habit_id,local_date,action,total,prior)
        values(u,gen_random_uuid(),fresh,(child->>'day')::date,'history',(child->>'amount')::int,0);
      if child->>'checked_at' is not null then
        insert into public.habit_check_ins(user_id,habit_id,local_date,checked_at,source,note,created_at,updated_at)
          values(u,fresh,(child->>'day')::date,(child->>'checked_at')::bigint,'legacy',child->>'note',stamp,stamp);
      end if;
    end loop;
  elsif kind='Coach talks' then
    for child in select * from jsonb_array_elements(item->'messages') loop
      if child->>'role' not in ('user','assistant') then raise invalid_parameter_value; end if;
      insert into public.messages(user_id,conversation_id,role,content,created_at,updated_at)
        values(u,fresh,child->>'role',child->>'content',(child->>'at')::bigint,(child->>'at')::bigint);
    end loop;
  elsif kind='Rooms' then
    for child in select * from jsonb_array_elements(item->'messages') loop
      insert into public.room_messages(user_id,room_id,sender_kind,body,created_at)
        values(u,fresh,'human',child->>'body',(child->>'at')::timestamptz);
    end loop;
  end if;
  return '{"added":true}';
end $$;
revoke all on function public.my_things(uuid,text,text,jsonb) from public,anon;
grant execute on function public.my_things(uuid,text,text,jsonb) to authenticated;
