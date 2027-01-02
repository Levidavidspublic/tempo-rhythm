-- Tempo proposals: the one path for anything the AI wants to save (docs/contracts/tempo-wave.md section 5).
-- Additive only. Undo: insforge/undo/lead_proposals.sql
-- The title on the card is the title that is saved.
create table public.flow_proposals (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('task','event','block','page','memory')),
  title text not null check (length(title) between 1 and 500 and title ~ '[^[:space:]]'),
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  confidence double precision not null check (confidence between 0 and 1),
  why text check (length(why) <= 500),
  from_area text not null check (from_area in ('coach','capture','jobs','rooms')),
  from_id text check (length(from_id) between 1 and 200),
  status text not null default 'pending' check (status in ('pending','accepted','rejected','undone')),
  saved_id uuid,
  undo_until bigint,
  created_at bigint not null,
  updated_at bigint not null,
  check ((status in ('accepted','undone')) = (saved_id is not null and undo_until is not null)),
  
  check (payload->>'title' is null or title = btrim(payload->>'title'))
);
create index flow_proposals_owner on public.flow_proposals(user_id, status, created_at desc);
alter table public.flow_proposals enable row level security;
revoke all on public.flow_proposals from public, anon, authenticated;

create function public.flow_proposal_json(p public.flow_proposals) returns jsonb
language sql stable set search_path = pg_catalog, pg_temp as $$
  select jsonb_build_object('id',p.id,'kind',p.kind,'title',p.title,'payload',p.payload,
    'confidence',p.confidence,'why',p.why,'from',jsonb_build_object('area',p.from_area,'id',p.from_id),
    'status',p.status,'createdAt',p.created_at,'undoUntil',p.undo_until)
$$;

-- Typed reads from a payload. An absent key and a JSON null both mean "not given".
create function public.flow_proposal_text(p jsonb, k text, longest integer, needed boolean default false) returns text
language plpgsql immutable set search_path = pg_catalog, pg_temp as $$
begin
  if coalesce(jsonb_typeof(p->k),'null') = 'null' then
    if needed then raise invalid_parameter_value; end if;
    return null;
  end if;
  if jsonb_typeof(p->k) <> 'string' or length(p->>k) > longest or (needed and p->>k !~ '[^[:space:]]')
    then raise invalid_parameter_value; end if;
  return p->>k;
end $$;
create function public.flow_proposal_int(p jsonb, k text) returns bigint
language plpgsql immutable set search_path = pg_catalog, pg_temp as $$
begin
  if coalesce(jsonb_typeof(p->k),'null') = 'null' then return null; end if;
  if jsonb_typeof(p->k) <> 'number' or p->>k !~ '^-?[0-9]+$' or abs((p->>k)::numeric) > 9007199254740991
    then raise invalid_parameter_value; end if;
  return (p->>k)::bigint;
end $$;
create function public.flow_proposal_day(p jsonb, k text) returns date
language plpgsql immutable set search_path = pg_catalog, pg_temp as $$
begin
  if public.flow_proposal_text(p,k,10) !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise invalid_parameter_value; end if;
  return (p->>k)::date;
end $$;

-- One function per kind: flow_proposal_<kind>(u, op, k, p).
--   check: the payload has exactly the fields of this kind. Raises when it does not.
--   save:  writes the real row for u with id k and returns the id of the saved row.
--   undo:  hides the saved row k again, or puts a changed page back.
-- The branch that owns the table may replace its function (create or replace) when its table grows a column.
create function public.flow_proposal_task(u uuid, op text, k uuid, p jsonb) returns uuid
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  stamp bigint := floor(extract(epoch from clock_timestamp())*1000);
  parent uuid := public.flow_proposal_text(p,'parentTaskId',36)::uuid;
  project text := public.flow_proposal_text(p,'projectId',200);
begin
  if op = 'undo' then
    update public.tasks set deleted_at=stamp,updated_at=greatest(updated_at+1,stamp)
      where user_id=u and id=k and deleted_at is null;
    return k;
  end if;
  -- These three only need the right type. The calls raise when it is wrong.
  perform public.flow_proposal_text(p,'description',20000),public.flow_proposal_text(p,'projectName',500),
    public.flow_proposal_int(p,'dueAt');
  if p - array['title','description','priority','energy','timeEstimate','flexibility','dueAt',
      'projectId','projectName','parentTaskId','checklist'] <> '{}'
    or public.flow_proposal_text(p,'title',500,true) is null
    or coalesce(public.flow_proposal_text(p,'priority',6),'medium') not in ('low','medium','high')
    or coalesce(public.flow_proposal_text(p,'energy',6),'medium') not in ('low','medium','high')
    or coalesce(public.flow_proposal_text(p,'flexibility',7),'fixed') not in ('fixed','elastic')
    or coalesce(public.flow_proposal_int(p,'timeEstimate'),1) not between 1 and 1440
    or coalesce(jsonb_typeof(p->'checklist'),'null') not in ('null','array')
    then raise invalid_parameter_value; end if;
  if jsonb_typeof(p->'checklist') = 'array' and (jsonb_array_length(p->'checklist') > 100 or exists(
    select from jsonb_array_elements(p->'checklist') s where jsonb_typeof(s) <> 'object'
      or s - array['id','text','completed'] <> '{}' or jsonb_typeof(s->'id') is distinct from 'string'
      or jsonb_typeof(s->'text') is distinct from 'string' or jsonb_typeof(s->'completed') is distinct from 'boolean'
      or length(s->>'text') > 500))
    then raise invalid_parameter_value; end if;
  if op = 'check' then return k; end if;
  if parent is not null then
    perform from public.tasks where user_id=u and id=parent and deleted_at is null for share;
    if not found then raise no_data_found; end if;
  end if;
  if project ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    perform from public.notes where user_id=u and id=project::uuid and page_type='project' and deleted_at is null for share;
    if not found then raise no_data_found; end if;
  end if;
  insert into public.tasks(id,user_id,title,description,status,priority,energy,time_estimate,flexibility,
    due_at,project_id,project_name,parent_task_id,checklist,created_at,updated_at)
    values(k,u,btrim(p->>'title'),p->>'description','todo',coalesce(p->>'priority','medium'),p->>'energy',
      (p->>'timeEstimate')::bigint,p->>'flexibility',(p->>'dueAt')::bigint,project,p->>'projectName',parent,
      nullif(p->'checklist','null'),stamp,stamp);
  return k;
end $$;

create function public.flow_proposal_event(u uuid, op text, k uuid, p jsonb) returns uuid
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  stamp bigint := floor(extract(epoch from clock_timestamp())*1000);
  starts bigint := public.flow_proposal_int(p,'startsAtMs');
  ends bigint := public.flow_proposal_int(p,'endsAtMs');
  first date := public.flow_proposal_day(p,'startDate');
  last date := public.flow_proposal_day(p,'endDate');
begin
  if op = 'undo' then
    update public.calendar_events set deleted_at=stamp,updated_at=greatest(updated_at+1,stamp)
      where user_id=u and id=k and deleted_at is null;
    return k;
  end if;
  if p - array['title','startsAtMs','endsAtMs','startDate','endDate'] <> '{}'
    or public.flow_proposal_text(p,'title',500,true) is null
    or not coalesce(
      (starts is not null and first is null and last is null and (ends is null or ends > starts))
      or (starts is null and ends is null and first is not null and last is not null and last > first), false)
    then raise invalid_parameter_value; end if;
  if op = 'check' then return k; end if;
  insert into public.calendar_events(id,user_id,title,starts_at_ms,ends_at_ms,start_date,end_date,created_at,updated_at)
    values(k,u,btrim(p->>'title'),starts,ends,first,last,stamp,stamp);
  return k;
end $$;

create function public.flow_proposal_block(u uuid, op text, k uuid, p jsonb) returns uuid
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  stamp bigint := floor(extract(epoch from clock_timestamp())*1000);
  day date := public.flow_proposal_day(p,'localDate');
  minute bigint := public.flow_proposal_int(p,'startMinute');
  lasts bigint := public.flow_proposal_int(p,'durationMinutes');
  starts bigint := public.flow_proposal_int(p,'startsAtMs');
  ends bigint := public.flow_proposal_int(p,'endsAtMs');
  task uuid := public.flow_proposal_text(p,'taskId',36)::uuid;
  zone text;
  plan uuid;
begin
  if op = 'undo' then
    update public.time_blocks set deleted_at=stamp,updated_at=greatest(updated_at+1,stamp)
      where user_id=u and id=k and deleted_at is null;
    return k;
  end if;
  if p - array['title','localDate','startMinute','durationMinutes','startsAtMs','endsAtMs','kind','taskId'] <> '{}'
    or public.flow_proposal_text(p,'title',500,true) is null
    or num_nulls(day,minute,lasts,starts,ends) > 0
    or minute not between 0 and 1439 or lasts not between 5 and 720
    or starts % 60000 <> 0 or ends - starts <> lasts * 60000
    or coalesce(public.flow_proposal_text(p,'kind',5),'focus') not in ('focus','task','break','other')
    then raise invalid_parameter_value; end if;
  if op = 'check' then return k; end if;
  if task is not null then
    perform from public.tasks where user_id=u and id=task and deleted_at is null for share;
    if not found then raise no_data_found; end if;
  end if;
  -- The same wall-time rule as flow_write_time_block: the saved zone decides, when there is one.
  select coalesce(
    (select timezone from public.day_plans where user_id=u and local_date=day and deleted_at is null),
    (select time_zone from public.user_preferences where user_id=u and deleted_at is null)) into zone;
  if zone is not null and to_timestamp(starts/1000.0) at time zone zone <> day + make_interval(mins => minute::integer)
    then raise invalid_parameter_value; end if;
  select id into plan from public.day_plans where user_id=u and local_date=day and deleted_at is null for share;
  insert into public.time_blocks(id,user_id,day_plan_id,local_date,title,start_minute,duration_minutes,
    starts_at_ms,ends_at_ms,kind,task_id,status,source,created_at,updated_at)
    values(k,u,plan,day,btrim(p->>'title'),minute,lasts,starts,ends,
      coalesce(p->>'kind',case when task is null then 'focus' else 'task' end),task,'planned','coach',stamp,stamp);
  return k;
end $$;

-- A page payload is either a new page {title, body, pageType, date}
-- or a changed one {noteId, before, after}, saved only over the text the person was shown.
create function public.flow_proposal_page(u uuid, op text, k uuid, p jsonb) returns uuid
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  stamp bigint := floor(extract(epoch from clock_timestamp())*1000);
  note uuid := public.flow_proposal_text(p,'noteId',36)::uuid;
  day date := public.flow_proposal_day(p,'date');
  sort text := coalesce(public.flow_proposal_text(p,'pageType',10),'plain');
  n public.notes%rowtype;
begin
  if op <> 'undo' then
    if note is not null then
      if p - array['noteId','before','after'] <> '{}'
        or public.flow_proposal_text(p,'before',200000) is null
        or public.flow_proposal_text(p,'after',200000) is null
        then raise invalid_parameter_value; end if;
    elsif p - array['title','body','pageType','date'] <> '{}'
      or public.flow_proposal_text(p,'title',500,true) is null
      or public.flow_proposal_text(p,'body',200000) is null
      or sort not in ('plain','daily','weekly','project','template','journal','brain-dump')
      or (sort in ('daily','weekly') and day is null)
      or (sort = 'weekly' and extract(isodow from day) <> 1)
      then raise invalid_parameter_value; end if;
    if op = 'check' then return k; end if;
    if note is null then
      insert into public.notes(id,user_id,title,body,page_type,period_type,date,ai_generated,created_at,updated_at)
        values(k,u,btrim(p->>'title'),p->>'body',sort,case when sort in ('daily','weekly') then sort else 'none' end,
          day,true,stamp,stamp);
      return k;
    end if;
  end if;
  select * into n from public.notes where user_id=u and id=coalesce(note,k) and deleted_at is null for update;
  if not found then
    if op = 'undo' then return k; end if;
    raise no_data_found;
  end if;
  if note is null then
    -- Undo of a new page. Words typed since then are the person's, so they stay.
    if n.body is distinct from p->>'body' then raise serialization_failure; end if;
    update public.notes set deleted_at=stamp,updated_at=greatest(updated_at+1,stamp) where user_id=u and id=k;
    return k;
  end if;
  if n.body is distinct from (case op when 'undo' then p->>'after' else p->>'before' end)
    then raise serialization_failure; end if;
  update public.notes set body=case op when 'undo' then p->>'before' else p->>'after' end,
    revision=coalesce(revision,0)+1,updated_at=greatest(updated_at+1,stamp) where user_id=u and id=note;
  return note;
end $$;

create function public.flow_proposal_memory(u uuid, op text, k uuid, p jsonb) returns uuid
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare stamp bigint := floor(extract(epoch from clock_timestamp())*1000);
begin
  if op = 'undo' then
    update public.memories set deleted_at=stamp,updated_at=greatest(updated_at+1,stamp)
      where user_id=u and id=k and deleted_at is null;
    return k;
  end if;
  if p - array['content','sector'] <> '{}'
    or public.flow_proposal_text(p,'content',2000,true) is null
    or coalesce(public.flow_proposal_text(p,'sector',10),'general') not in ('general','semantic','episodic','procedural','emotional')
    then raise invalid_parameter_value; end if;
  if op = 'check' then return k; end if;
  insert into public.memories(id,user_id,content,sector,salience,decay_rate,last_accessed,access_count,created_at,updated_at)
    values(k,u,btrim(p->>'content'),coalesce(p->>'sector','general'),1,0,stamp,0,stamp,stamp);
  return k;
end $$;

create function public.flow_proposal_kind(kind text, u uuid, op text, k uuid, p jsonb) returns uuid
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  case kind
    when 'task' then return public.flow_proposal_task(u,op,k,p);
    when 'event' then return public.flow_proposal_event(u,op,k,p);
    when 'block' then return public.flow_proposal_block(u,op,k,p);
    when 'page' then return public.flow_proposal_page(u,op,k,p);
    when 'memory' then return public.flow_proposal_memory(u,op,k,p);
    else raise invalid_parameter_value;
  end case;
end $$;

-- Server only. Every operation is scoped to u, the owner the server read from the session.
-- A refusal is {error: FailureCode}. The exception block rolls back everything the call wrote.
create function public.flow_proposal(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  p public.flow_proposals%rowtype;
  item jsonb;
  made jsonb := '[]';
  given text;
  stamp bigint := floor(extract(epoch from clock_timestamp())*1000);
begin
  if u is null then raise insufficient_privilege; end if;
  if jsonb_typeof(a) is distinct from 'object' then raise invalid_parameter_value; end if;

  if op = 'propose' then
    if jsonb_typeof(a->'items') is distinct from 'array' or jsonb_array_length(a->'items') not between 1 and 20
      then raise invalid_parameter_value; end if;
    for item in select value from jsonb_array_elements(a->'items') loop
      if jsonb_typeof(item) <> 'object' or item - array['kind','title','payload','confidence','why'] <> '{}'
        or jsonb_typeof(item->'payload') is distinct from 'object'
        or jsonb_typeof(item->'confidence') is distinct from 'number'
        then raise invalid_parameter_value; end if;
      p := null;
      p.id := gen_random_uuid();
      given := public.flow_proposal_text(item,'title',500,true);
      perform public.flow_proposal_kind(item->>'kind',u,'check',p.id,item->'payload');
      -- The stored title is the one that will be saved, not the one the AI wrote beside it.
      -- A changed page has no title in its payload, so it is named after the page itself.
      p.title := coalesce(btrim(item #>> '{payload,title}'),nullif(btrim(left(item #>> '{payload,content}',200)),''),
        (select nullif(btrim(left(title,500)),'') from public.notes
          where user_id=u and id=(item #>> '{payload,noteId}')::uuid and deleted_at is null),
        given);
      insert into public.flow_proposals(id,user_id,kind,title,payload,confidence,why,from_area,from_id,created_at,updated_at)
        values(p.id,u,item->>'kind',p.title,item->'payload',
          (item->>'confidence')::double precision,public.flow_proposal_text(item,'why',500),
          a #>> '{from,area}',a #>> '{from,id}',stamp,stamp) returning * into p;
      made := made || jsonb_build_array(public.flow_proposal_json(p));
      stamp := stamp + 1; -- keeps the order of one batch
    end loop;
    return jsonb_build_object('proposals',made);
  end if;

  if op = 'list' then
    if a ? 'status' and a->>'status' is distinct from 'pending' then raise invalid_parameter_value; end if;
    select coalesce(jsonb_agg(public.flow_proposal_json(x) order by x.created_at,x.id),'[]') into made from (
      select * from public.flow_proposals f where f.user_id=u
        and (not a ? 'status' or f.status='pending')
        and (a #>> '{from,area}' is null or f.from_area=a #>> '{from,area}')
        -- An id left out means no filter. "id": null means only the proposals without an id.
        and (a #> '{from,id}' is null or f.from_id is not distinct from a #>> '{from,id}')
        order by f.created_at desc,f.id limit 200) x;
    return jsonb_build_object('proposals',made);
  end if;

  if op is null or op not in ('accept','reject','undo') then raise invalid_parameter_value; end if;
  -- The row lock makes a double tap wait, then see the finished decision.
  select * into p from public.flow_proposals where user_id=u and id=(a->>'id')::uuid for update;
  if not found then raise no_data_found; end if;

  if op = 'accept' then
    if p.status = 'accepted' then
      return jsonb_build_object('proposal',public.flow_proposal_json(p),'savedId',p.saved_id);
    end if;
    if p.status <> 'pending' then raise serialization_failure; end if;
    if coalesce(jsonb_typeof(a->'payload'),'null') <> 'null' then
      if jsonb_typeof(a->'payload') <> 'object'
        or a #> '{payload,noteId}' is distinct from p.payload->'noteId'
        or a #> '{payload,before}' is distinct from p.payload->'before'
        then raise invalid_parameter_value; end if;
      p.payload := a->'payload';
      p.title := coalesce(nullif(btrim(p.payload->>'title'),''),nullif(btrim(left(p.payload->>'content',200)),''),p.title);
    end if;
    perform public.flow_proposal_kind(p.kind,u,'check',p.id,p.payload);
    p.saved_id := public.flow_proposal_kind(p.kind,u,'save',p.id,p.payload);
    stamp := floor(extract(epoch from clock_timestamp())*1000);
    update public.flow_proposals set status='accepted',payload=p.payload,title=p.title,saved_id=p.saved_id,
      undo_until=stamp+300000,updated_at=greatest(updated_at+1,stamp) where id=p.id returning * into p;
    return jsonb_build_object('proposal',public.flow_proposal_json(p),'savedId',p.saved_id);
  end if;

  if op = 'reject' then
    if p.status = 'pending' then
      update public.flow_proposals set status='rejected',updated_at=greatest(updated_at+1,stamp)
        where id=p.id returning * into p;
    elsif p.status <> 'rejected' then raise serialization_failure;
    end if;
    return jsonb_build_object('proposal',public.flow_proposal_json(p));
  end if;

  if p.status = 'accepted' then
    if stamp >= p.undo_until then return jsonb_build_object('error','expired'); end if;
    perform public.flow_proposal_kind(p.kind,u,'undo',p.id,p.payload);
    update public.flow_proposals set status='undone',updated_at=greatest(updated_at+1,stamp)
      where id=p.id returning * into p;
  elsif p.status <> 'undone' then raise serialization_failure;
  end if;
  return jsonb_build_object('proposal',public.flow_proposal_json(p));
exception
  when no_data_found or foreign_key_violation then return jsonb_build_object('error','missing');
  when unique_violation then return jsonb_build_object('error','conflict');
  when serialization_failure then return jsonb_build_object('error','stale');
  when invalid_parameter_value or check_violation or not_null_violation or invalid_text_representation
    or invalid_datetime_format or datetime_field_overflow or numeric_value_out_of_range
    then return jsonb_build_object('error','validation');
end $$;

revoke execute on function
  public.flow_proposal_json(public.flow_proposals),
  public.flow_proposal_text(jsonb,text,integer,boolean),
  public.flow_proposal_int(jsonb,text),
  public.flow_proposal_day(jsonb,text),
  public.flow_proposal_task(uuid,text,uuid,jsonb),
  public.flow_proposal_event(uuid,text,uuid,jsonb),
  public.flow_proposal_block(uuid,text,uuid,jsonb),
  public.flow_proposal_page(uuid,text,uuid,jsonb),
  public.flow_proposal_memory(uuid,text,uuid,jsonb),
  public.flow_proposal_kind(text,uuid,text,uuid,jsonb),
  public.flow_proposal(uuid,text,jsonb)
  from public, anon, authenticated;
