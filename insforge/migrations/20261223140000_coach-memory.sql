-- The coach's memory (docs/contracts/tempo-wave.md sections 4 and 6). Additive only.
-- Undo: insforge/undo/coach_memory.sql
-- A corrected fact keeps its history: the old row is hidden (deleted_at) and names the row that replaced it
-- (superseded_by). A forgotten fact is hidden too, and names nothing. Nothing is ever hard-deleted.
-- Neither may come back in an answer, so source_context also leaves out past messages that tell one.
alter table public.memories
  add column superseded_by uuid,
  add column valid_from bigint,
  add column valid_to bigint,
  add column agent_handle text check (length(agent_handle) between 1 and 64),
  -- The room this fact belongs to. Null is the person's own memory, the only kind the coach reads.
  add column room_id uuid;
alter table public.memories
  add constraint memories_user_id_id_key unique (user_id, id),
  add constraint memories_superseded_by_fkey foreign key (user_id, superseded_by) references public.memories (user_id, id),
  add constraint memories_superseded_check check (superseded_by is null or (superseded_by <> id and deleted_at is not null));

-- The words that carry meaning: stemmed, without "the", "my" and so on. "Tuesdays" and "Tuesday" are one word.
create function public.coach_words(t text) returns text[]
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select coalesce(array_agg(w),'{}') from unnest(tsvector_to_array(to_tsvector('pg_catalog.english'::regconfig,coalesce(t,'')))) w
    where length(w) > 1 or w ~ '[0-9]'
$$;
create function public.coach_shared(a text[], b text[]) returns integer
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select count(*)::integer from (select unnest(a) intersect select unnest(b)) x
$$;

-- The words of a text, and whether it says yes or no: "I eat meat" and "I don't eat meat" share every other word.
create function public.coach_said(t text) returns text[]
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select public.coach_words(t) || case when lower(coalesce(t,'')) ~
      '(^|[^a-z])(not|no|never|neither|nor|without|cannot|anymore|quit|stopped|used to|(do|does|did|is|are|was|were|ca|wo)nt|[a-z]+n[''’]t)($|[^a-z])|(^|\s)(לא|אין|בלי)($|\s)'
    then 'NO' else 'YES' end
$$;

-- Facts that no longer hold for u, each version of a corrected fact on its own row.
-- was: what this version said. gone: what the live end of its chain no longer says, or all of it when that was
-- forgotten too. added: what the live end says that this version did not. at: until when a text may tell it.
-- A fact that a live memory still tells in the same words is not retired. When a live one says just the opposite,
-- only the yes or no is gone.
create function public.coach_retired(u uuid) returns table(was text[], gone text[], added text[], at bigint)
language sql stable set search_path = pg_catalog, pg_temp as $$
  with recursive mine as materialized (
    select id,superseded_by,deleted_at,public.coach_said(content) w from public.memories where user_id=u and room_id is null
  ), chain(start,id) as (
    select id,superseded_by from mine where deleted_at is not null and superseded_by is not null
    union
    select c.start,m.superseded_by from chain c join mine m on m.id=c.id where m.superseded_by is not null
  ), ends as (
    select c.start,max(m.w) filter (where m.deleted_at is null) w,max(m.deleted_at) at from chain c join mine m on m.id=c.id group by c.start
  ), old as (
    select o.w was,array(select unnest(o.w) except select unnest(e.w)) gone,array(select unnest(e.w) except select unnest(o.w)) added,
      case when e.w is null then greatest(o.deleted_at,e.at) else o.deleted_at end at
    from mine o left join ends e on e.start=o.id where o.deleted_at is not null
  )
  select was,case when exists(select from mine where deleted_at is null and w @> array_remove(array_remove(was,'YES'),'NO')
        and array_remove(array_remove(w,'YES'),'NO') <@ was)
      then array(select unnest(was) intersect select unnest(array['YES','NO'])) else gone end,added,at
  from old where cardinality(was) > 1 and not exists(select from mine where deleted_at is null and w @> was and w <@ was)
$$;
-- Does a text, written before the fact was retired, tell that fact? It shares enough of the fact's words, or is
-- mostly made of them, and it says something that is gone. After a correction that only adds, nothing is gone:
-- then a text that knows none of the new words tells the old version.
create function public.coach_tells(words text[], written bigint, fact record) returns boolean
language plpgsql immutable set search_path = pg_catalog, pg_temp as $$
declare
  said text[] := array_remove(array_remove(words,'YES'),'NO');
  was text[] := array_remove(array_remove(fact.was,'YES'),'NO');
  shared integer := public.coach_shared(said,was);
begin
  if coalesce(written,0) > fact.at or shared = 0 then return false; end if;
  if cardinality(fact.gone) > 0 then
    if not words && fact.gone then return false; end if;
  elsif words && fact.added then return false;
  end if;
  return shared >= least(cardinality(was),greatest(2,ceil(0.4*cardinality(was))))
    or (shared >= 2 and shared*2 >= cardinality(said))
    or (cardinality(fact.gone) > 0 and said <@ fact.gone);
end $$;

create function public.coach_memory_json(m public.memories) returns jsonb
language sql stable set search_path = pg_catalog, pg_temp as $$
  select jsonb_build_object('id',m.id,'content',m.content,'sector',m.sector,'source',m.source,
    'validFrom',coalesce(m.valid_from,m.created_at),'validTo',m.valid_to,'supersededBy',m.superseded_by,
    'createdAt',m.created_at,'updatedAt',m.updated_at)
$$;

-- Hides memory old and points it at next, the live row that replaces it.
create function public.coach_supersede(u uuid, old uuid, next uuid) returns void
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare stamp bigint := floor(extract(epoch from clock_timestamp())*1000);
begin
  update public.memories set superseded_by=next,valid_to=stamp,deleted_at=stamp,updated_at=greatest(updated_at+1,stamp)
    where user_id=u and id=old and deleted_at is null and room_id is null;
  if not found then
    perform from public.memories where user_id=u and id=old and room_id is null;
    if not found then raise no_data_found; end if;
    raise serialization_failure;
  end if;
end $$;

-- The lead's function, with one more field: replaces, the id of the memory that this one corrects.
create or replace function public.flow_proposal_memory(u uuid, op text, k uuid, p jsonb) returns uuid
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  stamp bigint := floor(extract(epoch from clock_timestamp())*1000);
  old uuid := public.flow_proposal_text(p,'replaces',36)::uuid;
begin
  if op = 'undo' then
    update public.memories set valid_to=stamp,deleted_at=stamp,updated_at=greatest(updated_at+1,stamp)
      where user_id=u and id=k and deleted_at is null;
    -- The corrected fact comes back, unless the new one was changed or forgotten since then.
    if found then
      update public.memories set superseded_by=null,valid_to=null,deleted_at=null,updated_at=greatest(updated_at+1,stamp)
        where user_id=u and superseded_by=k;
    end if;
    return k;
  end if;
  if p - array['content','sector','replaces'] <> '{}'
    or public.flow_proposal_text(p,'content',2000,true) is null
    or coalesce(public.flow_proposal_text(p,'sector',10),'general') not in ('general','semantic','episodic','procedural','emotional')
    then raise invalid_parameter_value; end if;
  if op = 'check' then return k; end if;
  insert into public.memories(id,user_id,content,sector,salience,decay_rate,last_accessed,access_count,valid_from,created_at,updated_at)
    values(k,u,btrim(p->>'content'),coalesce(p->>'sector','general'),1,0,stamp,0,stamp,stamp,stamp);
  if old is not null then perform public.coach_supersede(u,old,k); end if;
  return k;
end $$;

-- Server only. u is the owner the server read from the session. A refusal is {error: FailureCode}.
--   context:  {text}               {memories, tasks, notes, dial}: what may help to answer text, each with its id
--   remember: {content, replaces?} {memory}. The person's own words, saved at once. A correction hides the old one
--   stuck:    {taskId?, text?}     {task, dial}. task is null when none fits. The server asks the AI for the step
--   clean:    {turns: [{content, at}]}  {keep: [boolean]}, false for a turn that tells a retired fact
-- dial is how much the person lets the coach push, 0 to 10. clean and dial are for our own server code: the route
-- lets neither through.
create or replace function public.flow_coach(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, pg_temp as $$
declare
  stamp bigint := floor(extract(epoch from clock_timestamp())*1000);
  said text;
  words text[];
  old public.memories%rowtype;
  m public.memories%rowtype;
  t public.tasks%rowtype;
  dial integer := coalesce((select s.dial from public.coach_settings s where s.user_id=u and s.deleted_at is null),5);
begin
  if u is null then raise insufficient_privilege; end if;
  if jsonb_typeof(a) is distinct from 'object' then raise invalid_parameter_value; end if;

  if op = 'context' then
    words := public.coach_words(public.flow_proposal_text(a,'text',8000,true));
    return jsonb_build_object('dial',dial,
      'memories',coalesce((select jsonb_agg(public.coach_memory_json(x.r) order by x.hits desc,x.changed desc,x.id) from (
        select r,r.id,r.updated_at changed,public.coach_shared(words,public.coach_words(r.content)) hits
        from public.memories r where r.user_id=u and r.deleted_at is null and r.room_id is null
          and coalesce(r.agent_handle,'coach')='coach'
        order by hits desc,r.updated_at desc,r.id limit 40) x),'[]'),
      'tasks',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'title',x.title,'status',x.status,'dueAt',x.due_at)
          order by x.hits desc,x.updated_at desc,x.id) from (
        select r.*,public.coach_shared(words,public.coach_words(r.title)) hits
        from public.tasks r where r.user_id=u and r.deleted_at is null and r.status in ('todo','in_progress')
          and words && public.coach_words(r.title)
        order by hits desc,r.updated_at desc,r.id limit 8) x),'[]'),
      'notes',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'title',x.title,'pageType',x.page_type,'date',x.date)
          order by x.hits desc,x.updated_at desc,x.id) from (
        select r.id,r.title,r.page_type,r.date,r.updated_at,
          public.coach_shared(words,public.coach_words(r.title||' '||left(r.body,4000))) hits
        from public.notes r where r.user_id=u and r.deleted_at is null
          and words && public.coach_words(r.title||' '||left(r.body,4000))
        order by hits desc,r.updated_at desc,r.id limit 8) x),'[]'));
  end if;

  if op = 'remember' then
    said := btrim(public.flow_proposal_text(a,'content',2000,true));
    if a - array['content','replaces'] <> '{}' then raise invalid_parameter_value; end if;
    -- One save at a time for one person, so a double tap makes one row.
    perform pg_advisory_xact_lock(hashtextextended('coach-memory:'||u::text,0));
    if public.flow_proposal_text(a,'replaces',36) is not null then
      select * into old from public.memories where user_id=u and id=(a->>'replaces')::uuid and room_id is null for update;
      if not found then raise no_data_found; end if;
      if old.deleted_at is not null then
        select * into m from public.memories where user_id=u and id=old.superseded_by and deleted_at is null and content=said;
        if not found then raise serialization_failure; end if;
        return jsonb_build_object('memory',public.coach_memory_json(m));
      end if;
      if old.content = said then return jsonb_build_object('memory',public.coach_memory_json(old)); end if;
    end if;
    select * into m from public.memories where user_id=u and deleted_at is null and room_id is null
      and id is distinct from old.id
      and lower(regexp_replace(btrim(content),'\s+',' ','g')) = lower(regexp_replace(said,'\s+',' ','g'))
      order by created_at,id limit 1;
    if not found then
      insert into public.memories(user_id,content,sector,salience,decay_rate,last_accessed,access_count,source,imported_at,
          agent_handle,valid_from,created_at,updated_at)
        values(u,said,coalesce(old.sector,'general'),coalesce(old.salience,1),coalesce(old.decay_rate,0),stamp,0,
          old.source,old.imported_at,old.agent_handle,stamp,stamp,stamp) returning * into m;
    end if;
    if old.id is not null then perform public.coach_supersede(u,old.id,m.id); end if;
    return jsonb_build_object('memory',public.coach_memory_json(m));
  end if;

  if op = 'stuck' then
    said := public.flow_proposal_text(a,'text',4000);
    if a - array['taskId','text'] <> '{}' then raise invalid_parameter_value; end if;
    if public.flow_proposal_text(a,'taskId',36) is not null then
      select * into t from public.tasks where user_id=u and id=(a->>'taskId')::uuid and deleted_at is null;
      if not found then raise no_data_found; end if;
    else
      words := array(select unnest(public.coach_words(said)) except select unnest(public.coach_words('stuck start begin help get')));
      select r.* into t from public.tasks r where r.user_id=u and r.deleted_at is null and r.status in ('todo','in_progress')
        and words && public.coach_words(r.title)
        order by public.coach_shared(words,public.coach_words(r.title))::real/cardinality(public.coach_words(r.title)) desc,
          r.updated_at desc,r.id limit 1;
    end if;
    return jsonb_build_object('dial',dial,'task',case when t.id is not null then jsonb_build_object('id',t.id,'title',t.title,
      'description',left(t.description,2000),'checklist',t.checklist) end);
  end if;

  if op = 'clean' then
    if jsonb_typeof(a->'turns') is distinct from 'array' or jsonb_array_length(a->'turns') > 50
      then raise invalid_parameter_value; end if;
    return jsonb_build_object('keep',coalesce((
      with gone as materialized (select * from public.coach_retired(u)),
        turns as materialized (select n,public.coach_said(x->>'content') w,(x->>'at')::bigint written
          from jsonb_array_elements(a->'turns') with ordinality e(x,n))
      select jsonb_agg(not exists(select from gone g where public.coach_tells(turns.w,turns.written,g)) order by turns.n)
        from turns),'[]'));
  end if;
  raise invalid_parameter_value;
exception
  when no_data_found then return jsonb_build_object('error','missing');
  when serialization_failure then return jsonb_build_object('error','stale');
  when invalid_parameter_value or check_violation or not_null_violation or invalid_text_representation
    or numeric_value_out_of_range then return jsonb_build_object('error','validation');
end $$;

-- As in 20261221060000_tempo-vectors.sql, but a past chat that tells a corrected or forgotten fact is left out.
create or replace function public.source_context(u uuid,q text,a jsonb) returns jsonb
language plpgsql stable set search_path=pg_catalog,pg_temp as $$
declare
 tq tsquery;
 terms text;
 cid uuid;
 lim int := greatest(1,least(coalesce((a->>'n')::int,8),8));
 hits jsonb := '[]'::jsonb;
 failed jsonb;
 cutoff bigint := floor(extract(epoch from clock_timestamp())*1000)::bigint - 3600000;
 stop text[] := array['the','and','for','you','your','what','does','did','about','with','this','that',
   'from','have','has','are','was','were','can','could','how','why','when','where','which','who',
   'will','would','should','into','out','not','but','all','any','our','its','his','her','they',
   'them','there','then','than','also','just','say','says','said','tell','me','my'];
begin
 if u is null then raise insufficient_privilege; end if;
 if a->>'conversation_id' is not null then
   select id into cid from public.conversations
     where user_id=u and id=(a->>'conversation_id')::uuid and deleted_at is null;
 end if;
 select string_agg(w,' | ') into terms from (
   select distinct w from (
     select regexp_replace(x,'[&|!():*<>''\\]','','g') as w
     from regexp_split_to_table(lower(left(coalesce(q,''),500)),'[[:space:][:punct:]]+') as x
   ) y where length(w) >= 3 and not (w = any(stop)) limit 12
 ) z;
 if terms is not null and terms <> '' then
   tq := to_tsquery('simple'::regconfig,terms);
   with src as (
     select case when exists(select 1 from public.source_links l where l.source_id=s.id and l.user_id=u)
              then 'link' else 'file' end as kind,
            s.id, s.name, c.content, ts_rank(c.tsv,tq) as rank
     from public.source_chunks c join public.sources s on s.id=c.source_id
     where c.user_id=u and s.user_id=u and s.archived_at is null and c.tsv @@ tq
     order by rank desc, c.source_id, c.ord limit lim
   ), gone as materialized (
     select * from public.coach_retired(u)
   ), chats as (
     -- A chat is named after its first message, so the name can tell a forgotten fact too.
     select 'chat' as kind, cv.id,
            case when exists(select from gone g where public.coach_tells(public.coach_said(cv.title),cv.created_at,g))
              then 'Past chat' else cv.title end as name, left(m.content,1500) as content,
            ts_rank(to_tsvector('simple'::regconfig,m.content),tq) as rank
     from public.messages m join public.conversations cv on cv.id=m.conversation_id
     where m.user_id=u and cv.user_id=u and m.deleted_at is null and cv.deleted_at is null
       and m.role in ('user','assistant') and m.content is not null
       and (cid is null or cv.id<>cid)
       and to_tsvector('simple'::regconfig,m.content) @@ tq
       and not exists(select from gone g where public.coach_tells(public.coach_said(m.content),m.created_at,g))
     order by rank desc, cv.id limit lim
   )
   select coalesce(jsonb_agg(jsonb_build_object('kind',h.kind,'id',h.id,'name',h.name,
     'content',h.content,'rank',h.rank) order by h.rank desc, h.kind desc, h.id),'[]'::jsonb) into hits
   from (select * from (select * from src union all select * from chats) b
     order by rank desc, kind desc, id limit lim) h;
 end if;
 select coalesce(jsonb_agg(jsonb_build_object('url',l.url,'error_code',l.error_code)
   order by l.created_at desc, l.id),'[]'::jsonb) into failed
 from (select * from public.source_links
   where user_id=u and archived_at is null and status='failed'
     and ((cid is not null and conversation_id=cid) or (conversation_id is null and created_at>=cutoff))
   order by created_at desc, id limit 5) l;
 return jsonb_build_object('hits',hits,'failed',failed,'vector',exists(
   select 1 from information_schema.columns
   where table_schema='public' and table_name='source_chunks' and column_name='embedding'));
end $$;

revoke execute on function
  public.coach_words(text),
  public.coach_shared(text[],text[]),
  public.coach_said(text),
  public.coach_retired(uuid),
  public.coach_tells(text[],bigint,record),
  public.coach_memory_json(public.memories),
  public.coach_supersede(uuid,uuid,uuid)
  from public, anon, authenticated;
