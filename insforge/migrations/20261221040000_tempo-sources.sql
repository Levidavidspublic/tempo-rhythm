-- Uploads (Tempo prototype P07). Additive only: two new tables, two new functions.
-- Undo: insforge/undo/tempo_sources.sql
-- The raw file is never stored: only its name, type, size, status and its text cut into chunks.
-- Both functions are service role only. Every op is scoped to the user id the server passes as u.
-- source_store(u, op, a):
--   add:     a = {name, kind, mime, size, status, conversation_id?, chunks[]}  stores one source and its chunks.
--            A conversation_id that is not this user's chat is dropped (stored as null).
--   list:    a = {conversation_id?}  the user's sources (not archived), newest first, up to 200.
--   archive: a = {id}  sets archived_at. Nothing is ever deleted here.
-- source_search(u, q, n): the user's best-matching chunks (not archived sources), up to 20, best first.
create table if not exists public.sources(
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  conversation_id uuid references public.conversations(id),
  name text not null check (length(name) between 1 and 200),
  kind text not null check (kind in ('text','markdown','image')),
  mime text check (mime is null or length(mime) <= 120),
  size_bytes integer not null check (size_bytes between 1 and 10485760),
  status text not null check (status in ('ready','not_read')),
  chunk_count integer not null default 0 check (chunk_count between 0 and 2000),
  created_at bigint not null,
  archived_at bigint
);
create index if not exists sources_user_created_idx on public.sources(user_id, created_at desc);
create index if not exists sources_conversation_idx on public.sources(conversation_id);

create table if not exists public.source_chunks(
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references public.sources(id),
  user_id uuid not null,
  ord integer not null check (ord >= 0),
  content text not null check (length(content) between 1 and 4000),
  tsv tsvector generated always as (to_tsvector('simple'::regconfig, content)) stored,
  unique(source_id, ord)
);
create index if not exists source_chunks_tsv_idx on public.source_chunks using gin(tsv);
create index if not exists source_chunks_user_idx on public.source_chunks(user_id);

alter table public.sources enable row level security;
alter table public.source_chunks enable row level security;
revoke all on table public.sources from public, anon, authenticated;
revoke all on table public.source_chunks from public, anon, authenticated;

create or replace function public.source_store(u uuid,op text,a jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare
 sid uuid;
 cid uuid;
 n int;
 now_ms bigint := floor(extract(epoch from clock_timestamp())*1000)::bigint;
begin
 if u is null then raise insufficient_privilege; end if;
 if op='add' then
   if jsonb_typeof(a->'chunks') is distinct from 'array' then raise invalid_parameter_value; end if;
   n := jsonb_array_length(a->'chunks');
   if n > 2000 or (a->>'status'='ready' and n=0) or (a->>'status'='not_read' and n>0) then
     raise invalid_parameter_value;
   end if;
   if a->>'conversation_id' is not null then
     select id into cid from public.conversations
       where user_id=u and id=(a->>'conversation_id')::uuid and deleted_at is null;
   end if;
   insert into public.sources(user_id,conversation_id,name,kind,mime,size_bytes,status,chunk_count,created_at)
   values(u,cid,a->>'name',a->>'kind',a->>'mime',(a->>'size')::int,a->>'status',n,now_ms)
   returning id into sid;
   insert into public.source_chunks(source_id,user_id,ord,content)
   select sid,u,(x.ord-1)::int,x.c from jsonb_array_elements_text(a->'chunks') with ordinality as x(c,ord);
   return jsonb_build_object('id',sid,'chunks',n);
 elsif op='list' then
   return jsonb_build_object('sources',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,
     'kind',s.kind,'status',s.status,'chunks',s.chunk_count,'size',s.size_bytes,'created_at',s.created_at,
     'conversation_id',s.conversation_id) order by s.created_at desc,s.id)
     from (select * from public.sources where user_id=u and archived_at is null
       and (a->>'conversation_id' is null or conversation_id=(a->>'conversation_id')::uuid)
       order by created_at desc,id limit 200) s),'[]'::jsonb));
 elsif op='archive' then
   update public.sources set archived_at=now_ms where user_id=u and id=(a->>'id')::uuid and archived_at is null;
   return jsonb_build_object('ok',found);
 end if;
 raise invalid_parameter_value;
end $$;
revoke execute on function public.source_store(uuid,text,jsonb) from public,anon,authenticated;

create or replace function public.source_search(u uuid,q text,n int default 8) returns jsonb
language plpgsql stable set search_path=pg_catalog,pg_temp as $$
declare
 tq tsquery;
begin
 if u is null then raise insufficient_privilege; end if;
 if q is null or btrim(q)='' then return jsonb_build_object('hits','[]'::jsonb); end if;
 tq := websearch_to_tsquery('simple'::regconfig,left(q,500));
 return jsonb_build_object('hits',coalesce((select jsonb_agg(jsonb_build_object('source_id',h.source_id,
   'name',h.name,'ord',h.ord,'content',h.content,'rank',h.rank) order by h.rank desc,h.source_id,h.ord)
   from (select c.source_id,s.name,c.ord,c.content,ts_rank(c.tsv,tq) as rank
     from public.source_chunks c join public.sources s on s.id=c.source_id
     where c.user_id=u and s.user_id=u and s.archived_at is null and c.tsv @@ tq
     order by rank desc,c.source_id,c.ord limit greatest(1,least(coalesce(n,8),20))) h),'[]'::jsonb));
end $$;
revoke execute on function public.source_search(uuid,text,int) from public,anon,authenticated;
