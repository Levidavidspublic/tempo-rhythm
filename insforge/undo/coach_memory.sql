-- Undo for 20261223140000_coach-memory.sql. Puts the three earlier functions back.
-- Keeps the data: the columns are renamed, never dropped. Corrected and forgotten facts stay hidden (deleted_at).
create or replace function public.flow_coach(u uuid, op text, a jsonb) returns jsonb
language plpgsql set search_path = pg_catalog, pg_temp as $$
begin
  if u is null then raise insufficient_privilege; end if;
  return jsonb_build_object('error','validation');
end $$;

create or replace function public.flow_proposal_memory(u uuid, op text, k uuid, p jsonb) returns uuid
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
   ), chats as (
     select 'chat' as kind, cv.id, cv.title as name, left(m.content,1500) as content,
            ts_rank(to_tsvector('simple'::regconfig,m.content),tq) as rank
     from public.messages m join public.conversations cv on cv.id=m.conversation_id
     where m.user_id=u and cv.user_id=u and m.deleted_at is null and cv.deleted_at is null
       and m.role in ('user','assistant') and m.content is not null
       and (cid is null or cv.id<>cid)
       and to_tsvector('simple'::regconfig,m.content) @@ tq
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

drop function public.coach_source(uuid,uuid);
drop function public.coach_tells(text,uuid,record);
drop function public.coach_guarded(uuid);
drop function public.coach_gone(uuid);
drop function public.coach_retired(uuid);
drop function public.coach_wording(text);
drop function public.coach_supersede(uuid,uuid,uuid);
drop function public.coach_memory_json(public.memories);
drop function public.coach_shared(text[],text[]);
drop function public.coach_words(text);
alter table public.memories
  drop constraint memories_source_message_id_fkey,
  drop constraint memories_superseded_check,
  drop constraint memories_superseded_by_fkey,
  drop constraint memories_user_id_id_key,
  drop constraint memories_agent_handle_check;
do $$
declare
  tag text := to_char(clock_timestamp(),'YYYYMMDDHH24MISSUS');
  col text;
begin
  foreach col in array array['superseded_by','valid_from','valid_to','agent_handle','room_id','source_message_id'] loop
    execute format('alter table public.memories rename column %I to %I',col,'_to_delete_'||col||'_'||tag);
  end loop;
end $$;
