-- Bring yourself in (docs/contracts/tempo-wave.md section 11b). Additive only. Undo: insforge/undo/self_1-import.sql
-- One import is one press, and one press takes it back. Memories and skills stay in the tables they have, saved
-- through the operations of those areas (flow_coach, connect_library). New here: the person's own words and rules, what
-- each import made, and what each day plan used. Nothing is ever hard-deleted.
create table public.self_imports (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at bigint not null,
  undone_at bigint,
  unique (user_id, id)
);
create index self_imports_owner on public.self_imports(user_id, created_at desc);

-- word is null for a rule about how to talk to the person. A changed meaning is a new row, and the old one names it.
create table public.self_words (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  word text check (length(word) between 1 and 60 and word ~ '[^[:space:]]'),
  meaning text not null check (length(meaning) between 1 and 1000 and meaning ~ '[^[:space:]]'),
  superseded_by uuid,
  created_at bigint not null,
  deleted_at bigint,
  unique (user_id, id),
  foreign key (user_id, superseded_by) references public.self_words(user_id, id)
);
create unique index self_words_live on public.self_words(user_id, lower(word)) where deleted_at is null and word is not null;

-- One memory, word or skill that an import brought. Two imports that bring the same one each have a row, so it belongs to
-- both. before: a skill as it was. after: the skill as saved.
-- mine: the person typed this fact again, or corrected another one into it. It is theirs now, and no undo takes it away.
-- hidden: an undo took the memory away. Then it is as if it was never there, not a forgotten fact.
create table public.self_items (
  import_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('memory','word','skill')),
  ref uuid not null,
  before jsonb,
  after jsonb,
  mine boolean not null default false,
  hidden boolean not null default false,
  primary key (import_id, kind, ref),
  foreign key (user_id, import_id) references public.self_imports(user_id, id) on delete cascade
);
create index self_items_ref on public.self_items(ref);

-- What the last plan of a day used, and its cards: the ids only, so a forgotten fact is not kept here.
create table public.self_plans (
  user_id uuid not null references auth.users(id) on delete cascade,
  local_date date not null,
  memories uuid[] not null,
  skills uuid[] not null,
  proposals uuid[] not null,
  created_at bigint not null,
  primary key (user_id, local_date)
);

alter table public.self_imports enable row level security;
alter table public.self_words enable row level security;
alter table public.self_items enable row level security;
alter table public.self_plans enable row level security;
revoke all on public.self_imports, public.self_words, public.self_items, public.self_plans from public, anon, authenticated;

-- "Do they have this fact already?" is asked once for each line of an import. Without this, 2,000 lines take minutes. The
-- expression is the one in coach_ops ('remember'). A hash, because a long fact does not fit in the usual kind of index.
create index self_memory_text on public.memories using hash (lower(regexp_replace(btrim(content),'\s+',' ','g')))
  where deleted_at is null and room_id is null;

-- What the words take of the 4,000 characters: as the coach gets them, "word = meaning".
create function public.self_words_size(u uuid) returns integer
language sql stable set search_path = pg_catalog, pg_temp as $$
  select coalesce(sum(coalesce(length(word)+3,0)+length(meaning)),0)::integer
    from public.self_words where user_id=u and deleted_at is null
$$;
-- Does an import that was not taken back have this one too?
create function public.self_stands(k text, r uuid) returns boolean
language sql stable set search_path = pg_catalog, pg_temp as $$
  select exists(select from public.self_items i join public.self_imports m on m.id=i.import_id
    where i.kind=k and i.ref=r and m.undone_at is null)
$$;
create function public.self_words_json(u uuid) returns jsonb
language sql stable set search_path = pg_catalog, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'word',word,'meaning',meaning) order by word is null,created_at,id),'[]')
    from public.self_words where user_id=u and deleted_at is null
$$;

-- What the person saves on the Memory screen passes here first: a fact that an import had brought becomes their own when they
-- type it or correct another one into it. The coach's function itself is the same, under another name.
alter function public.flow_coach(uuid,text,jsonb) rename to coach_ops;
create function public.flow_coach(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare reply jsonb := public.coach_ops(u,op,a);
begin
  if op = 'remember' and reply ? 'memory' then
    update public.self_items set mine=true where user_id=u and kind='memory' and ref=(reply#>>'{memory,id}')::uuid;
  end if;
  return reply;
end $$;

-- Undoing a card brings back the fact that the card had corrected. Not when that fact only came from imports that were
-- taken back since then: it stays gone.
create function public.self_stays_gone() returns trigger
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if public.self_stands('memory',new.id)
    or not exists(select from public.self_items i where i.kind='memory' and i.ref=new.id having count(*) > 0 and not bool_or(i.mine))
    then return new; end if;
  return null;
end $$;
create trigger self_stays_gone before update on public.memories for each row
  when (old.superseded_by is not null and old.deleted_at is not null and new.deleted_at is null)
  execute function public.self_stays_gone();

-- Server only. u is the owner the server read from the session. A refusal is {error: FailureCode}.
--   mine:        {}                                       {words, used, limit, imports}
--   words:       {}                                       {words}, for the coach's prompt
--   import:      {id, source, memories, words, skills}    {id, memories, words, skills} now in this import, or {full: true}
--                The same id again adds to the same import, so a big one can come in parts and a retry saves nothing twice
--   undo:        {id}                                     {id}. Takes back what only this import brought and nobody changed
--                since. Or {over: n}, and nothing changed: the words that come back are n characters too many
--   remove_word: {id}                                     {}
--   memories:    {}                                       {memories}: every live fact, for the Memory screen's notes
--   skill:       {id}                                     {name, body}: one skill that is on
--   save_plan:   {date, browserZone, items, memories, skills}  {proposals}, or {waiting: true} when cards still wait.
--                Makes cards only. Each one has to fit the free time of that day, checked here and not by the AI
--   plan:        {date}                                   {memories, skills}: what the last plan of that day used
create function public.flow_self(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  stamp bigint := floor(extract(epoch from clock_timestamp())*1000);
  size constant integer := 4000;
  k uuid;
  it public.self_imports%rowtype;
  w public.self_words%rowtype;
  prev public.self_words%rowtype;
  s public.connect_skills%rowtype;
  item jsonb;
  made jsonb;
  was jsonb;
  older jsonb;
  since bigint;
  undone bigint;
  used integer;
  skill_id uuid;
  known uuid[];
  d date;
  day jsonb;
  zone text;
  busy jsonb;
  source_ref jsonb;
  starts bigint;
  ends bigint;
  wall timestamp;
begin
  if u is null then raise insufficient_privilege; end if;
  if jsonb_typeof(a) is distinct from 'object' then raise invalid_parameter_value; end if;
  k := (a->>'id')::uuid;

  if op = 'words' then return jsonb_build_object('words',public.self_words_json(u)); end if;
  if op = 'mine' then
    return jsonb_build_object('words',public.self_words_json(u),'used',public.self_words_size(u),'limit',size,
      'imports',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'createdAt',x.created_at,
          'memories',(select count(*) from public.self_items i where i.import_id=x.id and i.kind='memory'),
          'skills',(select count(*) from public.self_items i where i.import_id=x.id and i.kind='skill'),
          'words',(select count(*) from public.self_items i where i.import_id=x.id and i.kind='word')) order by x.created_at desc,x.id)
        from (select * from public.self_imports where user_id=u and undone_at is null order by created_at desc,id limit 20) x),'[]'));
  end if;

  if op = 'import' then
    if k is null or a - array['id','source','memories','words','skills'] <> '{}'
      or coalesce(a->>'source','other') not in ('chatgpt','claude','grok','other')
      or exists(select from unnest(array['memories','words','skills']) f
        where coalesce(jsonb_typeof(a->f),'array') <> 'array' or jsonb_array_length(coalesce(a->f,'[]')) > 200)
      then raise invalid_parameter_value; end if;
    -- One import at a time for one person, so a double press makes one.
    perform pg_advisory_xact_lock(hashtextextended('self:'||u::text,0));
    insert into public.self_imports(id,user_id,created_at) values(k,u,stamp) on conflict(id) do nothing;
    select * into it from public.self_imports where id=k and user_id=u;
    if not found then raise no_data_found; end if;
    if it.undone_at is not null then raise serialization_failure; end if;

    known := array(select id from public.memories where user_id=u and deleted_at is null and room_id is null);
    for item in select value from jsonb_array_elements(coalesce(a->'memories','[]')) loop
      if item - array['content','validFrom'] <> '{}' then raise invalid_parameter_value; end if;
      made := public.coach_ops(u,'remember',jsonb_build_object('content',item->'content'));
      if made ? 'error' then raise invalid_parameter_value; end if;
      if (made#>>'{memory,id}')::uuid = any(known) then
        -- A fact that another import brought belongs to both. One that is the person's own stays theirs alone.
        insert into public.self_items(import_id,user_id,kind,ref)
          select k,u,'memory',i.ref from public.self_items i where i.kind='memory' and i.ref=(made#>>'{memory,id}')::uuid
            group by i.ref having not bool_or(i.mine)
          on conflict do nothing;
        continue;
      end if;
      known := known || (made#>>'{memory,id}')::uuid;
      update public.memories set source=coalesce(a->>'source','other'),imported_at=it.created_at,
        valid_from=coalesce(public.flow_proposal_int(item,'validFrom'),valid_from)
        where user_id=u and id=(made#>>'{memory,id}')::uuid;
      insert into public.self_items(import_id,user_id,kind,ref) values(k,u,'memory',(made#>>'{memory,id}')::uuid);
    end loop;

    for item in select value from jsonb_array_elements(coalesce(a->'words','[]')) loop
      if item - array['word','meaning'] <> '{}' then raise invalid_parameter_value; end if;
      w := null;
      w.id := gen_random_uuid();
      w.word := btrim(public.flow_proposal_text(item,'word',60));
      w.meaning := btrim(public.flow_proposal_text(item,'meaning',1000,true));
      prev := null;
      select * into prev from public.self_words where user_id=u and deleted_at is null
        and case when w.word is null then word is null and lower(meaning)=lower(w.meaning) else lower(word)=lower(w.word) end limit 1;
      if prev.id is not null and prev.meaning = w.meaning then
        insert into public.self_items(import_id,user_id,kind,ref) values(k,u,'word',prev.id) on conflict do nothing;
        continue;
      end if;
      update public.self_words set deleted_at=stamp where id=prev.id;
      insert into public.self_words(id,user_id,word,meaning,created_at) values(w.id,u,w.word,w.meaning,stamp);
      update public.self_words set superseded_by=w.id where id=prev.id;
      insert into public.self_items(import_id,user_id,kind,ref) values(k,u,'word',w.id);
      stamp := stamp+1; -- keeps the order of the list
    end loop;
    -- The exception takes back this whole call.
    if public.self_words_size(u) > size then raise exception using errcode = 'TF001'; end if;

    for item in select value from jsonb_array_elements(coalesce(a->'skills','[]')) loop
      if item - array['name','description','body'] <> '{}' then raise invalid_parameter_value; end if;
      s := null;
      select * into s from public.connect_skills where user_id=u and lower(name)=lower(item->>'name') and deleted_at is null for update;
      was := case when s.id is not null then jsonb_build_object('description',s.description,'body',s.body) end;
      if was is distinct from item-'name' then
        perform public.connect_library(u,'import',jsonb_build_object('items',jsonb_build_array(item)));
      end if;
      select * into strict s from public.connect_skills where user_id=u and lower(name)=lower(item->>'name') and deleted_at is null;
      insert into public.self_items(import_id,user_id,kind,ref,before,after)
        values(k,u,'skill',s.id,was,jsonb_build_object('description',s.description,'body',s.body))
        on conflict(import_id,kind,ref) do update set after=excluded.after;
    end loop;
    return jsonb_build_object('id',k,
      'memories',(select count(*) from public.self_items where import_id=k and kind='memory'),
      'skills',(select count(*) from public.self_items where import_id=k and kind='skill'),
      'words',(select count(*) from public.self_items where import_id=k and kind='word'));
  end if;

  if op = 'undo' then
    perform pg_advisory_xact_lock(hashtextextended('self:'||u::text,0));
    select * into it from public.self_imports where id=k and user_id=u for update;
    if not found then raise no_data_found; end if;
    if it.undone_at is not null then return jsonb_build_object('id',k); end if;
    -- "Remember" and "Save correction" wait, so a fact is not taken away while the person makes it theirs.
    perform pg_advisory_xact_lock(hashtextextended('coach-memory:'||u::text,0));
    used := public.self_words_size(u);
    update public.self_imports set undone_at=stamp where id=k;
    -- Only this hides the fact. It never touches an older wording that the fact replaced: that one stays gone.
    with gone as (
      update public.memories m set valid_to=stamp,deleted_at=stamp,updated_at=greatest(m.updated_at+1,stamp)
        from public.self_items i where i.import_id=k and i.kind='memory' and not i.mine
          and m.id=i.ref and m.user_id=u and m.deleted_at is null and not public.self_stands('memory',m.id)
        returning m.id
    ) update public.self_items i set hidden=true from gone where i.import_id=k and i.kind='memory' and i.ref=gone.id;

    for w in select x.* from public.self_words x join public.self_items i on i.kind='word' and i.ref=x.id
        where i.import_id=k and x.user_id=u and x.deleted_at is null and not public.self_stands('word',x.id) loop
      update public.self_words set deleted_at=stamp where id=w.id;
      -- Back to the meaning before it. A meaning that only came from imports that were taken back stays away too.
      loop
        select * into prev from public.self_words where user_id=u and superseded_by=w.id;
        exit when not found;
        if public.self_stands('word',prev.id) then
          update public.self_words set deleted_at=null,superseded_by=null where id=prev.id;
          exit;
        end if;
        w := prev;
      end loop;
    end loop;

    -- A skill goes back only when it still is what this import made of it, and no later import brought the same.
    for skill_id,was,made in select i.ref,i.before,i.after from public.self_items i where i.import_id=k and i.kind='skill' loop
      select * into s from public.connect_skills where user_id=u and id=skill_id and deleted_at is null for update;
      continue when not found or made <> jsonb_build_object('description',s.description,'body',s.body)
        or exists(select from public.self_items i join public.self_imports m on m.id=i.import_id
          where i.kind='skill' and i.ref=s.id and i.after=made and m.undone_at is null and m.created_at >= it.created_at);
      since := it.created_at;
      loop
        exit when was is null;
        -- The version before it can come from another import that was taken back. Then go on to the one before that.
        select i.before,m.created_at,m.undone_at into older,since,undone from public.self_items i join public.self_imports m on m.id=i.import_id
          where i.user_id=u and i.kind='skill' and i.ref=s.id and i.after=was and m.created_at < since
          order by m.created_at desc limit 1;
        exit when not found or undone is null;
        was := older;
      end loop;
      if was is null then
        perform public.connect_library(u,'remove',jsonb_build_object('id',s.id));
      else
        update public.connect_skills set description=was->>'description',body=was->>'body' where id=s.id;
      end if;
    end loop;
    -- Older meanings came back and there is no room for them. The exception takes back this whole call.
    if public.self_words_size(u) > greatest(size,used) then
      raise exception using errcode = 'TF002', message = (public.self_words_size(u)-size)::text;
    end if;
    return jsonb_build_object('id',k);
  end if;

  if op = 'remove_word' then
    update public.self_words set deleted_at=stamp where user_id=u and id=k and deleted_at is null;
    if not found then raise no_data_found; end if;
    return '{}';
  end if;

  if op = 'memories' then
    return jsonb_build_object('memories',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'content',m.content))
      from public.memories m where m.user_id=u and m.deleted_at is null and m.room_id is null),'[]'));
  end if;

  if op = 'skill' then
    select * into strict s from public.connect_skills where user_id=u and id=k and deleted_at is null;
    return jsonb_build_object('name',s.name,'body',s.body);
  end if;

  if op in ('save_plan','plan') then
    d := public.flow_proposal_day(a,'date');
    if d is null then raise invalid_parameter_value; end if;
  end if;

  if op = 'plan' then
    -- Read from the live rows each time, so a fact that was forgotten since then is not shown. Nothing when every card
    -- of the plan was refused or undone.
    return (select jsonb_build_object(
      'memories',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'text',m.content) order by array_position(p.memories,m.id))
        from public.memories m where m.user_id=u and m.id=any(p.memories) and m.deleted_at is null),'[]'),
      'skills',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'text',c.name) order by array_position(p.skills,c.id))
        from public.connect_skills c where c.user_id=u and c.id=any(p.skills) and c.deleted_at is null),'[]'))
      from (select 1) one left join public.self_plans p on p.user_id=u and p.local_date=d
        and exists(select from public.flow_proposals f where f.user_id=u and f.id=any(p.proposals) and f.status in ('pending','accepted')));
  end if;

  if op = 'save_plan' then
    if jsonb_typeof(a->'items') is distinct from 'array' or jsonb_array_length(a->'items') not between 1 and 3
      then raise invalid_parameter_value; end if;
    -- The same lock as "Suggest my day", so the two never fill one day together.
    perform pg_advisory_xact_lock(hashtextextended(u::text||d::text,2));
    source_ref := jsonb_build_object('area','coach','id','today:'||d::text);
    for item in select value from jsonb_array_elements(
        public.flow_proposal(u,'list',jsonb_build_object('status','pending','from',source_ref))->'proposals') loop
      if (item#>>'{payload,startsAtMs}')::bigint > stamp then return '{"waiting":true}'; end if;
      perform public.flow_proposal(u,'reject',jsonb_build_object('id',item->>'id'));
    end loop;
    day := public.flow_today(u,'open_day',jsonb_strip_nulls(jsonb_build_object('date',a->'date','browserZone',a->'browserZone')));
    if day ? 'error' then return day; end if;
    zone := day#>>'{plan,timezone}';
    if (to_timestamp(stamp/1000.0) at time zone zone)::date <> d then raise serialization_failure; end if;
    busy := (day->'events')||(day->'blocks');
    made := '[]';
    for item in select value from jsonb_array_elements(a->'items') loop
      if item - array['title','taskId','startsAtMs','minutes','why'] <> '{}' then raise invalid_parameter_value; end if;
      starts := public.flow_proposal_int(item,'startsAtMs');
      ends := starts+public.flow_proposal_int(item,'minutes')*60000;
      wall := to_timestamp(starts/1000.0) at time zone zone;
      if starts is null or ends is null or starts <= stamp or wall::date <> d
        or ends > extract(epoch from ((d+1)::timestamp at time zone zone))*1000
        or exists(select from jsonb_array_elements(busy) x where x->>'status' is distinct from 'skipped' and (
          x->>'taskId' = item->>'taskId'
          or ((x->>'startsAtMs')::bigint < ends and coalesce((x->>'endsAtMs')::bigint,(x->>'startsAtMs')::bigint+1800000)
            +coalesce((x->>'bufferMinutes')::integer,0)*60000 > starts)))
        then raise unique_violation; end if;
      if item->>'taskId' is not null then
        -- A linked card has the name of the person's own open task, whatever the AI called it.
        select item||jsonb_build_object('title',t->>'title') into strict item
          from jsonb_array_elements(day->'tasks') t where t->>'id'=item->>'taskId';
      end if;
      busy := busy||jsonb_build_object('startsAtMs',starts,'endsAtMs',ends,'taskId',item->'taskId');
      made := made||jsonb_build_object('kind','block','title',item->'title','confidence',0.75,'why',item->'why',
        'payload',jsonb_strip_nulls(jsonb_build_object('title',item->'title','localDate',d,
          'startMinute',extract(hour from wall)*60+extract(minute from wall),'durationMinutes',item->'minutes',
          'startsAtMs',starts,'endsAtMs',ends,'taskId',item->'taskId')));
    end loop;
    made := public.flow_proposal(u,'propose',jsonb_build_object('from',source_ref,'items',made));
    if made ? 'error' then return made; end if;
    insert into public.self_plans(user_id,local_date,memories,skills,proposals,created_at)
      values(u,d,array(select x::uuid from jsonb_array_elements_text(a->'memories') x),
        array(select x::uuid from jsonb_array_elements_text(a->'skills') x),
        array(select (x->>'id')::uuid from jsonb_array_elements(made->'proposals') x),stamp)
      on conflict(user_id,local_date) do update
        set memories=excluded.memories,skills=excluded.skills,proposals=excluded.proposals,created_at=stamp;
    return made;
  end if;
  raise invalid_parameter_value;
exception
  when sqlstate 'TF001' then return '{"full":true}';
  when sqlstate 'TF002' then return jsonb_build_object('over',sqlerrm::integer);
  when no_data_found then return '{"error":"missing"}';
  when serialization_failure then return '{"error":"stale"}';
  when unique_violation then return '{"error":"conflict"}';
  when data_exception or check_violation or not_null_violation then return '{"error":"validation"}';
end $$;

revoke execute on function
  public.self_words_size(uuid),
  public.self_words_json(uuid),
  public.self_stands(text,uuid),
  public.self_stays_gone(),
  public.flow_coach(uuid,text,jsonb),
  public.flow_self(uuid,text,jsonb)
  from public, anon, authenticated;
