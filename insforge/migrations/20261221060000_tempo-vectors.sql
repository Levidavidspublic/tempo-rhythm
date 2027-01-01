-- Search and sources in answers (Tempo prototype P09). Additive only: new functions, and one new
-- nullable column only when pgvector exists. Undo: insforge/undo/tempo_vectors.sql
-- Needs 20261221040000_tempo-sources.sql (P07) and 20261221050000_tempo-source-links.sql (P08).
-- (The contract named this file 20261221050000; that time was already used by P08, so it moved on by one hour.)
-- source_context(u, q, a), service role only, scoped to the user id the server passes as u:
--   a = {conversation_id?, n?}
--   hits:   up to n (max 8) best keyword matches over the user's files and links (not archived)
--           and the user's past chats (not this chat), best first. Any word of q can match.
--   failed: up to 5 links of this chat that could not be read (plus links added in the last hour
--           before the chat existed).
--   vector: true when the pgvector column below exists.
-- source_vector_search(u, v, n): only created when pgvector is available (TRD §3.6).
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
revoke execute on function public.source_context(uuid,text,jsonb) from public,anon,authenticated;

-- Guarded pgvector (TRD §3.6): nothing here runs when the extension is not available.
do $do$
declare
 sch text;
begin
 if not exists(select 1 from pg_available_extensions where name='vector') then
   raise notice 'pgvector is not available: vector search stays off';
   return;
 end if;
 begin
   create extension if not exists vector;
 exception when others then
   raise notice 'pgvector could not be turned on: %', sqlerrm;
   return;
 end;
 select n.nspname into sch from pg_extension e join pg_namespace n on n.oid=e.extnamespace
   where e.extname='vector';
 execute format('alter table public.source_chunks add column if not exists embedding %I.vector(1024)', sch);
 execute format($f$create or replace function public.source_vector_search(u uuid,v text,n int default 8)
   returns jsonb language plpgsql stable set search_path=pg_catalog,%I,pg_temp as $b$
   begin
    if u is null then raise insufficient_privilege; end if;
    return jsonb_build_object('hits',coalesce((select jsonb_agg(jsonb_build_object('source_id',h.source_id,
      'name',h.name,'ord',h.ord,'content',h.content,'score',h.score) order by h.score desc,h.source_id,h.ord)
      from (select c.source_id,s.name,c.ord,c.content,1-(c.embedding <=> v::vector) as score
        from public.source_chunks c join public.sources s on s.id=c.source_id
        where c.user_id=u and s.user_id=u and s.archived_at is null and c.embedding is not null
        order by c.embedding <=> v::vector limit greatest(1,least(coalesce(n,8),20))) h),'[]'::jsonb));
   end $b$$f$, sch);
 execute 'revoke execute on function public.source_vector_search(uuid,text,int) from public,anon,authenticated';
end $do$;
