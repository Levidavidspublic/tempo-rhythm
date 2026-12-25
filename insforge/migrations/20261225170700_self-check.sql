-- The list says what saving will do (goal 16, fix round 2 of fix/tempo-self-live). Undo: insforge/undo/self_3-check.sql
-- Which two texts are "the same" depends on the locale of the database, so no browser can know it. The three functions below
-- are the only place that says it. The save uses them (coach_ops 'remember', flow_self 'import'), and so does the new
-- operation 'check', which the list asks before the person sees it.
-- A list is a picture of one moment. Each line gets a mark, "seen", and the save sends it back. Inside the save the same
-- function makes the marks again, and a line whose mark is another one now is not saved.

-- Two memories, two names, and two words or rules are the same when these give the same text. They have no "set search_path",
-- so Postgres puts them into the query as they are and still uses the indexes self_memory_text and connect_skills_names.
create function public.self_fact(t text) returns text
language sql immutable parallel safe as $$ select lower(regexp_replace(btrim(t),'\s+',' ','g')) $$;
create function public.self_name(t text) returns text
language sql immutable parallel safe as $$ select lower(t) $$;
-- A rule has no word, and its text is its name.
create function public.self_word_key(word text, meaning text) returns text
language sql immutable parallel safe as $$ select case when word is null then 'rule '||lower(meaning) else 'word '||lower(word) end $$;

-- The import ids that came with a question. One list never needs more than 100 presses of Save.
create function public.self_ids(a jsonb) returns uuid[]
language plpgsql immutable set search_path = pg_catalog, pg_temp as $$
begin
  if coalesce(jsonb_typeof(a->'ids'),'array') <> 'array' or jsonb_array_length(coalesce(a->'ids','[]')) > 100 then raise invalid_parameter_value; end if;
  return array(select x::uuid from jsonb_array_elements_text(coalesce(a->'ids','[]')) x);
end $$;
-- Is this row in one of these imports, and was that import not taken back?
create function public.self_has(u uuid, k uuid[], what text, r uuid) returns boolean
language sql stable set search_path = pg_catalog, pg_temp as $$
  select exists(select from public.self_items i join public.self_imports m on m.id=i.import_id
    where i.import_id=any(k) and i.user_id=u and i.kind=what and i.ref=r and m.undone_at is null)
$$;
-- Each line of a save with the mark it came with and what 'check' says now, in the order of the list.
create function public.self_marked(a jsonb, now_is jsonb, f text) returns table(item jsonb, mark text, said jsonb)
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select i,m,s from rows from(jsonb_array_elements(coalesce(a->f,'[]')),jsonb_array_elements_text(coalesce(a->'seen'->f,'[]')),
    jsonb_array_elements(now_is->f)) with ordinality x(i,m,s,n) order by n
$$;
-- When an import was closed: with its last call, or because the page asked what arrived ('settle'). A later call saves nothing.
alter table public.self_imports add column settled_at bigint;
-- The ones that are there already are closed: also when this migration runs again after its undo, which forgets the times.
update public.self_imports set settled_at=floor(extract(epoch from clock_timestamp())*1000);

-- flow_self 'check': {ids, memories, words, skills}, the same lists and the same limits as one call of 'import'. It only reads.
-- For each one, in the same order:
--   key    two with the same key are the same for the save
--   seen   what is there now: the row, in this version, or 'new' or 'gone'
--   saved  one of the imports with these ids has it, and it still says this
--   was    one of them had it, and it is not there any more: 'replaced' (changed or removed since) or 'undone'
-- and memories: is         'live' when the person has it now, 'gone' when they corrected or forgot it, or 'new'
--     words:    old        the word or rule that this one takes the place of
--               same       that one means exactly this already
--               line       two with the same one are the same word with exactly the same meaning
--     skills:   old, same  the name of the saved skill that this one takes the place of, and if it says exactly this
create function public.self_check(u uuid, a jsonb) returns jsonb
language plpgsql stable set search_path = pg_catalog, pg_temp as $$
declare
  gone text[];
  k uuid[] := public.self_ids(a);
  had text[];
  back text[];
begin
  if a - array['ids','memories','words','skills'] <> '{}'
    or exists(select from unnest(array['memories','words','skills']) f
      where coalesce(jsonb_typeof(a->f),'array') <> 'array' or jsonb_array_length(coalesce(a->f,'[]')) > 200)
    or exists(select from jsonb_array_elements(coalesce(a->'memories','[]')) x where x - array['content','validFrom'] <> '{}')
    or exists(select from jsonb_array_elements(coalesce(a->'words','[]')) x where x - array['word','meaning'] <> '{}')
    or exists(select from jsonb_array_elements(coalesce(a->'skills','[]')) x where x - array['name','description','body'] <> '{}')
    then raise invalid_parameter_value; end if;
  -- This raises when it is no number.
  perform public.flow_proposal_int(x,'validFrom') from jsonb_array_elements(coalesce(a->'memories','[]')) x;

  -- What is out, by the coach's own list: each fact that was corrected or forgotten, and the chat message it came from.
  -- A fact that is live again in the same words is not out.
  if jsonb_array_length(coalesce(a->'memories','[]')) > 0 then
    gone := array(select distinct public.self_fact(t) from jsonb_array_elements(public.coach_gone(u)->'gone') g
      cross join lateral (values (g->>'said'),(g->>'source')) v(t)
      where t is not null and not exists(select from public.memories m where m.user_id=u and m.deleted_at is null and m.room_id is null
        and public.self_fact(m.content)=public.self_fact(g->>'said')));
  end if;

  -- What these imports brought, in the words of the save.
  if cardinality(k) > 0 then
    select array_agg(x.tag) filter (where not x.away),array_agg(x.tag) filter (where x.away) into had,back from (
      select m.undone_at is not null away,md5(case i.kind
        when 'memory' then (select 'memory '||public.self_fact(o.content) from public.memories o where o.user_id=u and o.id=i.ref)
        when 'word' then (select public.self_word_key(o.word,o.meaning)||E'\n'||o.meaning from public.self_words o where o.user_id=u and o.id=i.ref)
        else (select 'skill '||public.self_name(o.name)||(i.after::text) from public.connect_skills o where o.user_id=u and o.id=i.ref) end) tag
      from public.self_items i join public.self_imports m on m.id=i.import_id where i.import_id=any(k) and i.user_id=u) x;
  end if;

  return jsonb_build_object(
    'memories',(select coalesce(jsonb_agg(jsonb_build_object('key',md5(y.fact),'is',y.state,
        'seen',case when y.state='live' then 'live '||y.ref else y.state end,'saved',public.self_has(u,k,'memory',y.ref),
        'was',case when y.state='live' then null when md5('memory '||y.fact)=any(had) then 'replaced' when md5('memory '||y.fact)=any(back) then 'undone' end) order by y.n),'[]')
      from (select x.fact,x.n,m.id ref,case when m.id is not null then 'live' when x.fact = any(gone) then 'gone' else 'new' end state
        from (select public.self_fact(public.flow_proposal_text(i,'content',2000,true)) fact,n
          from jsonb_array_elements(coalesce(a->'memories','[]')) with ordinality r(i,n)) x
        left join lateral (select o.id from public.memories o where o.user_id=u and o.deleted_at is null and o.room_id is null
          and public.self_fact(o.content)=x.fact order by o.created_at,o.id limit 1) m on true) y),
    'words',(select coalesce(jsonb_agg(jsonb_build_object('key',md5(x.key),'line',md5(x.key||E'\n'||x.meaning),
        'same',coalesce(w.meaning=x.meaning,false),'seen',coalesce(w.id||' '||md5(w.meaning),'new'),
        'saved',coalesce(w.meaning=x.meaning,false) and public.self_has(u,k,'word',w.id),
        'was',case when w.meaning=x.meaning then null when md5(x.key||E'\n'||x.meaning)=any(had) then 'replaced' when md5(x.key||E'\n'||x.meaning)=any(back) then 'undone' end,
        'old',case when w.id is not null then jsonb_build_object('word',w.word,'meaning',w.meaning) end) order by x.n),'[]')
      from (select y.meaning,y.n,public.self_word_key(y.word,y.meaning) key
        from (select btrim(public.flow_proposal_text(i,'word',60)) word,btrim(public.flow_proposal_text(i,'meaning',1000,true)) meaning,n
          from jsonb_array_elements(coalesce(a->'words','[]')) with ordinality r(i,n)) y) x
      left join lateral (select * from public.self_words o where o.user_id=u and o.deleted_at is null
        and public.self_word_key(o.word,o.meaning)=x.key order by o.created_at,o.id limit 1) w on true),
    'skills',(select coalesce(jsonb_agg(jsonb_build_object('key',md5(x.key),'same',x.same,'old',x.name,
        'seen',coalesce(x.id||' '||md5(jsonb_build_array(x.name,x.old_description,x.old_body)::text),'new'),
        'saved',x.same and public.self_has(u,k,'skill',x.id),
        'was',case when x.same then null when x.tag=any(had) then 'replaced' when x.tag=any(back) then 'undone' end) order by x.n),'[]')
      from (select y.key,y.n,s.id,s.name,s.description old_description,s.body old_body,coalesce(s.description=y.description and s.body=y.body,false) same,
          md5('skill '||y.key||jsonb_build_object('description',y.description,'body',y.body)::text) tag
        from (select public.self_name(public.flow_proposal_text(i,'name',100,true)) key,public.flow_proposal_text(i,'description',1500,true) description,
            public.flow_proposal_text(i,'body',131072,true) body,n
          from jsonb_array_elements(coalesce(a->'skills','[]')) with ordinality r(i,n)) y
        left join public.connect_skills s on s.user_id=u and s.deleted_at is null and public.self_name(s.name)=y.key) x));
end $$;

-- flow_self 'settle': {id}, after an answer that did not come. From now on nothing can be saved under that id, so what
-- 'check' then says about it stays true. The next press of Save is an import of its own.
create function public.self_settle(u uuid, a jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  k uuid := (a->>'id')::uuid;
  stamp bigint := floor(extract(epoch from clock_timestamp())*1000);
begin
  if k is null or a - array['id'] <> '{}' then raise invalid_parameter_value; end if;
  perform pg_advisory_xact_lock(hashtextextended('self:'||u::text,0));
  -- When nothing arrived, this row only keeps the id shut. It is no import of the person.
  insert into public.self_imports(id,user_id,created_at,undone_at) values(k,u,stamp,stamp) on conflict(id) do nothing;
  update public.self_imports set settled_at=coalesce(settled_at,stamp) where id=k and user_id=u;
  if not found then raise no_data_found; end if;
  return '{}';
end $$;

-- flow_self 'live': {ids}, the imports of one list. What of them the person has now, each row once:
--   {memories, words, skills}  replaced: how many rows of them are not there any more, or say something else now
--   ids                        the ones of these imports that can be taken back
create function public.self_live(u uuid, a jsonb) returns jsonb
language plpgsql stable set search_path = pg_catalog, pg_temp as $$
declare k uuid[] := public.self_ids(a);
begin
  if a - array['ids'] <> '{}' then raise invalid_parameter_value; end if;
  return (with it as (
      select i.kind,i.ref,bool_or(case i.kind
          when 'memory' then exists(select from public.memories o where o.user_id=u and o.id=i.ref and o.deleted_at is null)
          when 'word' then exists(select from public.self_words o where o.user_id=u and o.id=i.ref and o.deleted_at is null)
          else exists(select from public.connect_skills o where o.user_id=u and o.id=i.ref and o.deleted_at is null
            and i.after=jsonb_build_object('description',o.description,'body',o.body)) end) live
      from public.self_items i join public.self_imports m on m.id=i.import_id
      where i.import_id=any(k) and i.user_id=u and m.undone_at is null group by i.kind,i.ref)
    select jsonb_build_object('memories',count(*) filter (where live and kind='memory'),'words',count(*) filter (where live and kind='word'),
      'skills',count(*) filter (where live and kind='skill'),'replaced',count(*) filter (where not live),
      'ids',(select coalesce(jsonb_agg(m.id),'[]') from public.self_imports m where m.user_id=u and m.id=any(k) and m.undone_at is null
        and exists(select from public.self_items i where i.import_id=m.id)))
    from it);
end $$;

-- One press of Save is one import, and a big one comes in several calls with the same id. The last call says so (last: true),
-- and closes the import in the same transaction. After that every call with this id is refused as stale. Before that the same
-- call again changes nothing: a line that this import brought is not brought a second time, also when it was changed,
-- removed or forgotten since.
-- flow_self 'import': {id, last, source, memories, words, skills, seen: {memories, words, skills}}. seen has the mark of each
-- line as 'check' gave it. A line that has another mark now is not saved, and the others are.
--   {id, memories, words, skills}  how many are in this import now
--   changed                        how many of this call were not saved, because something else is there now
--   yours                          how many of this call the person had already by themselves. No import takes those away
create function public.self_save(u uuid, a jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  stamp bigint := floor(extract(epoch from clock_timestamp())*1000);
  size constant integer := 4000;
  k uuid := (a->>'id')::uuid;
  it public.self_imports%rowtype;
  w public.self_words%rowtype;
  prev public.self_words%rowtype;
  s public.connect_skills%rowtype;
  item jsonb;
  mark text;
  said jsonb;
  now_is jsonb;
  made jsonb;
  was jsonb;
  changed integer := 0;
  yours integer := 0;
  fresh boolean;
begin
  if k is null or a - array['id','last','source','memories','words','skills','seen'] <> '{}'
    or coalesce(jsonb_typeof(a->'last'),'boolean') <> 'boolean'
    or coalesce(a->>'source','other') not in ('chatgpt','claude','grok','other')
    or exists(select from unnest(array['memories','words','skills']) f
      where coalesce(jsonb_typeof(a->f),'array') <> 'array' or jsonb_array_length(coalesce(a->f,'[]')) > 200)
    then raise invalid_parameter_value; end if;
  -- Every line comes with its mark. One without could take the place of something the person never saw.
  if exists(select from unnest(array['memories','words','skills']) f where jsonb_array_length(coalesce(a->f,'[]')) <>
      (select count(*) from jsonb_array_elements(case when jsonb_typeof(a->'seen'->f)='array' then a->'seen'->f else '[]' end) x where jsonb_typeof(x)='string'))
    then raise invalid_parameter_value; end if;
  -- One import at a time for one person, so a double press makes one.
  perform pg_advisory_xact_lock(hashtextextended('self:'||u::text,0));
  insert into public.self_imports(id,user_id,created_at) values(k,u,stamp) on conflict(id) do nothing;
  fresh := found;
  select * into it from public.self_imports where id=k and user_id=u;
  if not found then raise no_data_found; end if;
  if it.undone_at is not null or it.settled_at is not null then raise serialization_failure; end if;

  -- Nobody changes these rows between the look and the save: not "Remember", and no other screen.
  perform pg_advisory_xact_lock(hashtextextended('coach-memory:'||u::text,0));
  perform from public.memories m where m.user_id=u and m.deleted_at is null and m.room_id is null
    and public.self_fact(m.content) = any(array(select public.self_fact(x->>'content') from jsonb_array_elements(coalesce(a->'memories','[]')) x)) order by m.id for update;
  perform from public.self_words where user_id=u and deleted_at is null order by id for update;
  perform from public.connect_skills c where c.user_id=u and c.deleted_at is null
    and public.self_name(c.name) = any(array(select public.self_name(x->>'name') from jsonb_array_elements(coalesce(a->'skills','[]')) x)) order by c.id for update;
  now_is := public.self_check(u,(a - array['id','last','source','seen'])||jsonb_build_object('ids',jsonb_build_array(k)));

  for item,mark,said in select * from public.self_marked(a,now_is,'memories') loop
    continue when (said->>'saved')::boolean;
    if said->>'seen' <> mark or said->>'was' is not null then changed := changed+1; continue; end if;
    made := public.coach_ops(u,'remember',jsonb_build_object('content',item->'content'));
    if made ? 'error' then raise invalid_parameter_value; end if;
    if said->>'is' = 'live' then
      -- A fact that another import brought belongs to both. One that is the person's own stays theirs alone.
      insert into public.self_items(import_id,user_id,kind,ref)
        select k,u,'memory',i.ref from public.self_items i where i.kind='memory' and i.ref=(made#>>'{memory,id}')::uuid
          group by i.ref having not bool_or(i.mine)
        on conflict do nothing;
      if not found then yours := yours+1; end if;
      continue;
    end if;
    update public.memories set source=coalesce(a->>'source','other'),imported_at=it.created_at,
      valid_from=coalesce(public.flow_proposal_int(item,'validFrom'),valid_from)
      where user_id=u and id=(made#>>'{memory,id}')::uuid;
    insert into public.self_items(import_id,user_id,kind,ref) values(k,u,'memory',(made#>>'{memory,id}')::uuid) on conflict do nothing;
  end loop;

  for item,mark,said in select * from public.self_marked(a,now_is,'words') loop
    continue when (said->>'saved')::boolean;
    if said->>'seen' <> mark or said->>'was' is not null then changed := changed+1; continue; end if;
    w := null;
    w.id := gen_random_uuid();
    w.word := btrim(public.flow_proposal_text(item,'word',60));
    w.meaning := btrim(public.flow_proposal_text(item,'meaning',1000,true));
    prev := null;
    select * into prev from public.self_words where user_id=u and deleted_at is null
      and public.self_word_key(word,meaning)=public.self_word_key(w.word,w.meaning) order by created_at,id limit 1;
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

  for item,mark,said in select * from public.self_marked(a,now_is,'skills') loop
    continue when (said->>'saved')::boolean;
    if said->>'seen' <> mark or said->>'was' is not null then changed := changed+1; continue; end if;
    s := null;
    select * into s from public.connect_skills where user_id=u and public.self_name(name)=public.self_name(item->>'name') and deleted_at is null for update;
    was := case when s.id is not null then jsonb_build_object('description',s.description,'body',s.body) end;
    if s.id is null then
      if not public.connect_allowed(u) then raise insufficient_privilege; end if;
      -- Not through connect_library: that would write over a skill that the Skills screen saved in this very moment.
      insert into public.connect_skills(user_id,name,description,body) values(u,item->>'name',item->>'description',item->>'body')
        on conflict do nothing returning * into s;
      if not found then changed := changed+1; continue; end if;
    elsif was <> item-'name' then
      perform public.connect_library(u,'import',jsonb_build_object('items',jsonb_build_array(item)));
      select * into strict s from public.connect_skills where id=s.id;
    end if;
    insert into public.self_items(import_id,user_id,kind,ref,before,after)
      values(k,u,'skill',s.id,was,jsonb_build_object('description',s.description,'body',s.body));
  end loop;
  if (a->>'last')::boolean then
    -- With nothing saved it is no import of the person. Then the row only keeps the id shut, as in 'settle'.
    update public.self_imports set settled_at=stamp,undone_at=case when not exists(select from public.self_items where import_id=k) then stamp end
      where id=k and user_id=u;
  elsif fresh and not exists(select from public.self_items where import_id=k) then
    -- Nothing was saved so far. The row is from this very call, and nobody has seen it.
    delete from public.self_imports where id=k and user_id=u;
  end if;
  return jsonb_build_object('id',k,'changed',changed,'yours',yours,
    'memories',(select count(*) from public.self_items where import_id=k and kind='memory'),
    'skills',(select count(*) from public.self_items where import_id=k and kind='skill'),
    'words',(select count(*) from public.self_items where import_id=k and kind='word'));
end $$;

-- The words of the person with the same key, so the screen counts a new meaning in the place of the old one.
create or replace function public.self_words_json(u uuid) returns jsonb
language sql stable set search_path = pg_catalog, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'word',word,'meaning',meaning,'key',md5(public.self_word_key(word,meaning))) order by word is null,created_at,id),'[]')
    from public.self_words where user_id=u and deleted_at is null
$$;

-- coach_ops 'remember' now asks the same function, and flow_self hands four operations to the functions above. Only these places
-- change, in the functions as they stand, and the migration stops when one is not as expected. Grants and everything else stay.
do $do$
declare
  body text;
  old text :=
      $q$lower(regexp_replace(btrim(content),'\s+',' ','g')) = lower(regexp_replace(said,'\s+',' ','g'))$q$;
  new text :=
      $q$public.self_fact(content) = public.self_fact(said)$q$;
  first integer;
  part text;
begin
  body := pg_get_functiondef('public.coach_ops(uuid,text,jsonb)'::regprocedure);
  if (length(body)-length(replace(body,old,''))) <> length(old) then raise exception 'self-check: coach_ops is not as expected'; end if;
  execute replace(body,old,new);
  -- The whole old part "import" of flow_self goes: self_save does that now.
  body := pg_get_functiondef('public.flow_self(uuid,text,jsonb)'::regprocedure);
  first := strpos(body,E'  if op = \'import\' then\n');
  part := substr(body,first,strpos(body,E'  if op = \'undo\' then\n')-first);
  if first = 0 or md5(part) <> '53c734c7e3e847084a0b66cecaf66ab8' then raise exception 'self-check: flow_self is not as expected'; end if;
  execute replace(body,part,$q$  if op = 'check' then return public.self_check(u,a); end if;
  if op = 'settle' then return public.self_settle(u,a); end if;
  if op = 'live' then return public.self_live(u,a); end if;
  if op = 'import' then return public.self_save(u,a); end if;

$q$);
end $do$;

revoke execute on function
  public.self_fact(text),
  public.self_name(text),
  public.self_word_key(text,text),
  public.self_check(uuid,jsonb),
  public.self_ids(jsonb),
  public.self_has(uuid,uuid[],text,uuid),
  public.self_marked(jsonb,jsonb,text),
  public.self_settle(uuid,jsonb),
  public.self_live(uuid,jsonb),
  public.self_save(uuid,jsonb)
  from public, anon, authenticated;
