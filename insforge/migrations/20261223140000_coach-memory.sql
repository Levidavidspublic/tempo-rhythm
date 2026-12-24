-- The coach's memory (docs/contracts/tempo-wave.md sections 4 and 6). Additive only.
-- Undo: insforge/undo/coach_memory.sql
-- A corrected fact keeps its history: the old row is hidden (deleted_at) and names the row that replaced it
-- (superseded_by). A forgotten fact is hidden too, and names nothing. Nothing is ever hard-deleted.
-- Neither may come back in an answer, so source_context also leaves out the message a hidden fact came from and
-- every message that holds its wording.
alter table public.memories
  add column superseded_by uuid,
  add column valid_from bigint,
  add column valid_to bigint,
  add column agent_handle text check (length(agent_handle) between 1 and 64),
  -- The room this fact belongs to. Null is the person's own memory, the only kind the coach reads.
  add column room_id uuid,
  -- The chat message this version of the fact came from. Null when it was typed on the Memory screen.
  add column source_message_id uuid references public.messages (id);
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

-- A text in the form that wordings are compared in. Only case and runs of white space do not count. Every other
-- character does: "sam_smith" and "samsmith", or a curly and a straight quote in a file name, are two facts.
create function public.coach_wording(t text) returns text
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select btrim(regexp_replace(lower(translate(coalesce(t,''),E'\u00A0\u202F','  ')),'[[:space:]]+',' ','g'))
$$;

-- Facts that no longer hold for u: every replaced or forgotten version is its own row, whatever its words are.
-- msg: the message it came from. That message is out for good, also when a live fact has the same wording.
-- said: its wording, and that wording without bold marks and the end mark of the sentence. Null when a live fact
-- says it again in the same words. msg_said: the wording of the message, null in the same case.
-- live: the wordings of live facts that hold it ("I am Will" in "I am Will from Brighton"), also inside Markdown or with
-- other quotes.
create function public.coach_retired(u uuid) returns table(said text[], live text[], msg uuid, msg_said text)
language sql stable set search_path = pg_catalog, pg_temp as $$
  with mine as materialized (
    select w said,coalesce(nullif(regexp_replace(translate(w,'*`',''),'[.!?…,;:[:space:]]+$',''),''),w) core,
      translate(w,E'’‘ʼ“”',E'\'\'\'""') soft,translate(w,E'’‘ʼ“”*_`\\',E'\'\'\'""') plain,deleted_at,source_message_id src
    from public.memories cross join lateral (select public.coach_wording(content) w) x where user_id=u and room_id is null
  )
  select case when not back.again then array[o.said,o.core] end,
    array(select l.said from mine l where l.deleted_at is null and (position(q in l.soft) > 0 or position(q in l.plain) > 0)
      order by length(l.said) desc),m.id,
    case when m.id is not null and not back.again then public.coach_wording(m.content) end
  from mine o cross join lateral (select exists(select from mine l where l.deleted_at is null and l.said=o.said) again) back
  cross join lateral (select translate(o.core,E'’‘ʼ“”',E'\'\'\'""') q) loose
  left join public.messages m on m.id=o.src and m.user_id=u
  where o.deleted_at is not null and (m.id is not null or not back.again)
$$;
-- Is this text the message a retired fact came from, or does it hold the fact's wording outside a live one?
-- t went through coach_wording. k is the id of its message. Without an id, the same text counts as the same message.
create function public.coach_tells(t text, k uuid, fact record) returns boolean
language plpgsql immutable set search_path = pg_catalog, pg_temp as $$
declare
  rest text;
  soft text;
  p text;
  q text;
  l text;
  m text;
  marks text;
  curly constant text := E'’‘ʼ“”';
  plain constant text := E'\'\'\'""';
begin
  -- The message itself comes first, before any rule about words.
  if k = fact.msg or (k is null and t = fact.msg_said) then return true; end if;
  if fact.said is null then return false; end if;
  foreach p in array fact.said loop
    rest := t;
    q := translate(p,curly,plain);
    -- As it is written, then without bold and code marks, then without italic marks. Only the text loses its marks:
    -- a mark inside the fact itself is a part of the fact.
    foreach marks in array array['',E'*`\\','_'] loop
      rest := translate(rest,marks,'');
      foreach l in array fact.live loop
        m := translate(l,curly,plain);
        if position(q in m) > 0 or position(q in translate(m,E'*_`\\','')) > 0 then rest := replace(rest,l,E'\x01'); end if;
      end loop;
      if position(p in rest) > 0 then return true; end if;
      -- A phone may write another kind of quote. When only the quotes tell old and new apart, the live fact has to be
      -- there exactly (it is taken out above). Any other form counts as the old one.
      soft := translate(rest,curly,plain);
      foreach l in array fact.live loop
        m := translate(l,curly,plain);
        if (m <> q or l = p) and (position(q in m) > 0 or position(q in translate(m,E'*_`\\','')) > 0) then soft := replace(soft,m,E'\x01'); end if;
      end loop;
      if position(q in soft) > 0 then return true; end if;
    end loop;
  end loop;
  return false;
end $$;
-- What our server code needs to keep retired facts away from the AI (apps/web/lib/ai/retired-guard.ts): the wording of
-- every replaced or forgotten fact and of its message, and the live facts. Nothing is compared here, because lower()
-- and [[:space:]] depend on the locale of the database.
create function public.coach_gone(u uuid) returns jsonb
language sql stable set search_path = pg_catalog, pg_temp as $$
  select jsonb_build_object(
    'gone',coalesce(jsonb_agg(jsonb_build_object('said',o.content,'source',m.content)) filter (where o.deleted_at is not null),'[]'),
    'live',coalesce(jsonb_agg(o.content) filter (where o.deleted_at is null),'[]'))
  from public.memories o left join public.messages m on m.id=o.source_message_id and m.user_id=u
  where o.user_id=u and o.room_id is null
$$;
-- How many facts are retired. Each reply with rows for the AI says it, so the server knows that it needs the wordings.
create function public.coach_guarded(u uuid) returns bigint
language sql stable set search_path = pg_catalog, pg_temp as $$
  select count(*) from public.memories where user_id=u and room_id is null and deleted_at is not null
$$;
-- The message a proposed fact came from: the person's last one in that chat when the proposal was made.
create function public.coach_source(u uuid, proposal uuid) returns uuid
language sql stable set search_path = pg_catalog, pg_temp as $$
  select m.id from public.flow_proposals p join public.messages m on m.user_id=u and m.conversation_id::text=p.from_id
  where p.user_id=u and p.id=proposal and p.kind='memory' and p.from_area='coach'
    and m.role='user' and m.created_at <= p.created_at
  order by m.created_at desc,m.id desc limit 1
$$;
-- Facts accepted before this migration. A saved fact has the id of its proposal.
update public.memories set source_message_id=public.coach_source(user_id,id)
  where id in (select saved_id from public.flow_proposals where kind='memory');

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
  insert into public.memories(id,user_id,content,sector,salience,decay_rate,last_accessed,access_count,valid_from,source_message_id,created_at,updated_at)
    values(k,u,btrim(p->>'content'),coalesce(p->>'sector','general'),1,0,stamp,0,stamp,public.coach_source(u,k),stamp,stamp);
  if old is not null then perform public.coach_supersede(u,old,k); end if;
  return k;
end $$;

-- Server only. u is the owner the server read from the session. A refusal is {error: FailureCode}.
--   retired:  {}                   {gone, live}: the wordings for the guard (coach_gone)
-- context, stuck, clean and source_context also answer guarded: how many facts are retired. Never which.
--   context:  {text}               {memories, tasks, notes, dial}: what may help to answer text, each with its id
--   remember: {content, replaces?} {memory}. The person's own words, saved at once. A correction hides the old one
--   stuck:    {taskId?, text?}     {task, dial}. task is null when none fits. The server asks the AI for the step
--   clean:    {turns: [{content, id?}]} {keep: [boolean]}, false for a turn that tells a retired fact
-- dial is how much the person lets the coach push, 0 to 10. clean, retired and dial are for our own server code: the route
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
    return jsonb_build_object('dial',dial,'guarded',public.coach_guarded(u),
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
    return jsonb_build_object('dial',dial,'guarded',public.coach_guarded(u),'task',case when t.id is not null then jsonb_build_object('id',t.id,'title',t.title,
      'description',left(t.description,2000),'checklist',t.checklist) end);
  end if;

  if op = 'retired' then return public.coach_gone(u); end if;
  if op = 'clean' then
    if jsonb_typeof(a->'turns') is distinct from 'array' or jsonb_array_length(a->'turns') > 50
      then raise invalid_parameter_value; end if;
    return jsonb_build_object('guarded',public.coach_guarded(u),'keep',coalesce((
      with gone as materialized (select * from public.coach_retired(u)),
        -- The saved message is whole, the turn may be cut short.
        turns as materialized (select n,(x->>'id')::uuid k,public.coach_wording(coalesce(kept.content,x->>'content')) w
          from jsonb_array_elements(a->'turns') with ordinality e(x,n)
          left join public.messages kept on kept.user_id=u and kept.id=(x->>'id')::uuid)
      select jsonb_agg(not exists(select from gone g where public.coach_tells(turns.w,turns.k,g)) order by turns.n)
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
     -- A chat is named after its first message, cut short. So the name goes when that message goes.
     select 'chat' as kind, cv.id,
            case when exists(select from gone g where public.coach_tells(public.coach_wording(cv.title),null,g)
                or public.coach_tells(public.coach_wording(f.content),f.id,g))
              then 'Past chat' else cv.title end as name, left(m.content,1500) as content,
            ts_rank(to_tsvector('simple'::regconfig,m.content),tq) as rank
     from public.messages m join public.conversations cv on cv.id=m.conversation_id
     left join lateral (select x.id,x.content from public.messages x
       where x.user_id=u and x.conversation_id=cv.id and x.role='user' order by x.created_at,x.id limit 1) f on true
     where m.user_id=u and cv.user_id=u and m.deleted_at is null and cv.deleted_at is null
       and m.role in ('user','assistant') and m.content is not null
       and (cid is null or cv.id<>cid)
       and to_tsvector('simple'::regconfig,m.content) @@ tq
       and not exists(select from gone g where public.coach_tells(public.coach_wording(m.content),m.id,g))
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
 return jsonb_build_object('hits',hits,'failed',failed,'guarded',public.coach_guarded(u),'vector',exists(
   select 1 from information_schema.columns
   where table_schema='public' and table_name='source_chunks' and column_name='embedding'));
end $$;

revoke execute on function
  public.coach_words(text),
  public.coach_shared(text[],text[]),
  public.coach_wording(text),
  public.coach_retired(uuid),
  public.coach_gone(uuid),
  public.coach_guarded(uuid),
  public.coach_tells(text,uuid,record),
  public.coach_source(uuid,uuid),
  public.coach_memory_json(public.memories),
  public.coach_supersede(uuid,uuid,uuid)
  from public, anon, authenticated;
