-- The list says what saving will do (goal 16, fix round 2 of fix/tempo-self-live). Undo: insforge/undo/self_check.sql
-- Which two texts are "the same" depends on the locale of the database, so no browser can know it. The three functions below
-- are the only place that says it. The save uses them (coach_ops 'remember', flow_self 'import'), and so does the new
-- operation 'check', which the list asks before the person sees it.

-- Two memories, two names, and two words or rules are the same when these give the same text. They have no "set search_path",
-- so Postgres puts them into the query as they are and still uses the indexes self_memory_text and connect_skills_names.
create function public.self_fact(t text) returns text
language sql immutable parallel safe as $$ select lower(regexp_replace(btrim(t),'\s+',' ','g')) $$;
create function public.self_name(t text) returns text
language sql immutable parallel safe as $$ select lower(t) $$;
-- A rule has no word, and its text is its name.
create function public.self_word_key(word text, meaning text) returns text
language sql immutable parallel safe as $$ select case when word is null then 'rule '||lower(meaning) else 'word '||lower(word) end $$;

-- flow_self 'check': {memories, words, skills}, the same input and the same limits as one call of 'import'. It only reads.
-- For each one, in the same order, a key: two with the same key are the same for the save.
--   memories: {key, is}         'live' when the person has it now, 'gone' when they corrected or forgot it, or 'new'
--   words:    {key, line, same, old}  line: two with the same one also mean the same. old is the word or rule that this one takes the place of. same: it says the same already
--   skills:   {key, same, old}  old is the name of the saved skill that this one takes the place of
create function public.self_check(u uuid, a jsonb) returns jsonb
language plpgsql stable set search_path = pg_catalog, pg_temp as $$
declare gone text[];
begin
  if a - array['memories','words','skills'] <> '{}'
    or exists(select from unnest(array['memories','words','skills']) f
      where coalesce(jsonb_typeof(a->f),'array') <> 'array' or jsonb_array_length(coalesce(a->f,'[]')) > 200)
    or exists(select from jsonb_array_elements(coalesce(a->'memories','[]')) x where x - array['content','validFrom'] <> '{}')
    or exists(select from jsonb_array_elements(coalesce(a->'words','[]')) x where x - array['word','meaning'] <> '{}')
    or exists(select from jsonb_array_elements(coalesce(a->'skills','[]')) x where x - array['name','description','body'] <> '{}')
    then raise invalid_parameter_value; end if;

  -- What is out, by the coach's own list: each fact that was corrected or forgotten, and the chat message it came from.
  -- A fact that is live again in the same words is not out.
  if jsonb_array_length(coalesce(a->'memories','[]')) > 0 then
    gone := array(select distinct public.self_fact(t) from jsonb_array_elements(public.coach_gone(u)->'gone') g
      cross join lateral (values (g->>'said'),(g->>'source')) v(t)
      where t is not null and not exists(select from public.memories m where m.user_id=u and m.deleted_at is null and m.room_id is null
        and public.self_fact(m.content)=public.self_fact(g->>'said')));
  end if;

  return jsonb_build_object(
    'memories',(select coalesce(jsonb_agg(jsonb_build_object('key',md5(x.fact),'is',case
        when exists(select from public.memories m where m.user_id=u and m.deleted_at is null and m.room_id is null
          and public.self_fact(m.content)=x.fact) then 'live'
        when x.fact = any(gone) then 'gone' else 'new' end) order by x.n),'[]')
      from (select public.self_fact(public.flow_proposal_text(i,'content',2000,true)) fact,n
        from jsonb_array_elements(coalesce(a->'memories','[]')) with ordinality r(i,n)) x),
    'words',(select coalesce(jsonb_agg(jsonb_build_object('key',md5(x.key),'line',md5(x.key||E'\n'||public.self_name(x.meaning)),
        'same',coalesce(public.self_name(w.meaning)=public.self_name(x.meaning),false),
        'old',case when w.id is not null then jsonb_build_object('word',w.word,'meaning',w.meaning) end) order by x.n),'[]')
      from (select y.meaning,y.n,public.self_word_key(y.word,y.meaning) key
        from (select btrim(public.flow_proposal_text(i,'word',60)) word,btrim(public.flow_proposal_text(i,'meaning',1000,true)) meaning,n
          from jsonb_array_elements(coalesce(a->'words','[]')) with ordinality r(i,n)) y) x
      left join lateral (select * from public.self_words o where o.user_id=u and o.deleted_at is null
        and public.self_word_key(o.word,o.meaning)=x.key limit 1) w on true),
    'skills',(select coalesce(jsonb_agg(jsonb_build_object('key',md5(x.key),
        'same',coalesce(s.description=x.description and s.body=x.body,false),'old',s.name) order by x.n),'[]')
      from (select public.self_name(public.flow_proposal_text(i,'name',100,true)) key,public.flow_proposal_text(i,'description',1500,true) description,
          public.flow_proposal_text(i,'body',131072,true) body,n
        from jsonb_array_elements(coalesce(a->'skills','[]')) with ordinality r(i,n)) x
      left join public.connect_skills s on s.user_id=u and s.deleted_at is null and public.self_name(s.name)=x.key));
end $$;

-- The words of the person with the same key, so the screen counts a new meaning in the place of the old one.
create or replace function public.self_words_json(u uuid) returns jsonb
language sql stable set search_path = pg_catalog, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'word',word,'meaning',meaning,'key',md5(public.self_word_key(word,meaning))) order by word is null,created_at,id),'[]')
    from public.self_words where user_id=u and deleted_at is null
$$;

-- The save now asks the same functions. Only these places change: each is replaced in the function as it stands, and the
-- migration stops when one is not there exactly as often as it should be. Grants and everything else stay.
do $do$
declare
  change record;
  body text;
begin
  for change in select * from (values
    ('public.coach_ops(uuid,text,jsonb)',1,
      $q$lower(regexp_replace(btrim(content),'\s+',' ','g')) = lower(regexp_replace(said,'\s+',' ','g'))$q$,
      $q$public.self_fact(content) = public.self_fact(said)$q$),
    ('public.flow_self(uuid,text,jsonb)',1,
      $q$case when w.word is null then word is null and lower(meaning)=lower(w.meaning) else lower(word)=lower(w.word) end limit 1$q$,
      $q$public.self_word_key(word,meaning)=public.self_word_key(w.word,w.meaning) limit 1$q$),
    ('public.flow_self(uuid,text,jsonb)',2,
      $q$lower(name)=lower(item->>'name')$q$,
      $q$public.self_name(name)=public.self_name(item->>'name')$q$),
    ('public.flow_self(uuid,text,jsonb)',1,
      $q$  if op = 'import' then$q$,
      $q$  if op = 'check' then return public.self_check(u,a); end if;
  if op = 'import' then$q$)
  ) v(fn,times,old,new) loop
    body := pg_get_functiondef(change.fn::regprocedure);
    if (length(body)-length(replace(body,change.old,'')))/length(change.old) <> change.times then
      raise exception 'self-check: % is not as expected', change.fn;
    end if;
    execute replace(body,change.old,change.new);
  end loop;
end $do$;

revoke execute on function
  public.self_fact(text),
  public.self_name(text),
  public.self_word_key(text,text),
  public.self_check(uuid,jsonb)
  from public, anon, authenticated;
