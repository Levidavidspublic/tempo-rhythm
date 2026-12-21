-- Link fetching (Tempo prototype P08). Additive only: one new table, one new function.
-- Undo: insforge/undo/tempo_source_links.sql
-- Needs 20261221040000_tempo-sources.sql (P07) first.
-- Every link someone adds is kept: a fetched page as `ready` (with its source and chunks, stored
-- through source_store in the same transaction), a refused or failed fetch as `failed` with a short
-- reason code. The page itself is never stored: only its text cut into chunks.
-- source_link_store(u, op, a), service role only, scoped to the user id the server passes as u:
--   add:  a = {url, status:'failed', error_code, conversation_id?}
--     or  a = {url, final_url, status:'ready', conversation_id?, source:{name, kind, mime, size, status:'ready', chunks[]}}
--         A conversation_id that is not this user's chat is dropped (stored as null).
--   list: a = {conversation_id?}  the user's links (not archived), newest first, up to 200.
-- There is no delete op.
create table if not exists public.source_links(
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  source_id uuid references public.sources(id),
  conversation_id uuid references public.conversations(id),
  url text not null check (length(url) between 1 and 2048),
  final_url text check (final_url is null or length(final_url) between 1 and 2048),
  status text not null check (status in ('ready','failed')),
  error_code text check (error_code is null or error_code ~ '^[a-z_]{1,40}$'),
  created_at bigint not null,
  archived_at bigint,
  check ((status='ready' and source_id is not null and error_code is null)
      or (status='failed' and source_id is null and error_code is not null))
);
create index if not exists source_links_user_created_idx on public.source_links(user_id, created_at desc);
create index if not exists source_links_source_idx on public.source_links(source_id);

alter table public.source_links enable row level security;
revoke all on table public.source_links from public, anon, authenticated;

create or replace function public.source_link_store(u uuid,op text,a jsonb) returns jsonb
language plpgsql set search_path=pg_catalog,pg_temp as $$
declare
 lid uuid;
 sid uuid;
 cid uuid;
 stored jsonb;
 now_ms bigint := floor(extract(epoch from clock_timestamp())*1000)::bigint;
begin
 if u is null then raise insufficient_privilege; end if;
 if op='add' then
   if a->>'conversation_id' is not null then
     select id into cid from public.conversations
       where user_id=u and id=(a->>'conversation_id')::uuid and deleted_at is null;
   end if;
   if a->>'status'='ready' then
     if jsonb_typeof(a->'source') is distinct from 'object'
        or a->'source'->>'status' is distinct from 'ready' then
       raise invalid_parameter_value;
     end if;
     stored := public.source_store(u,'add',(a->'source') || jsonb_build_object('conversation_id',cid));
     sid := (stored->>'id')::uuid;
   elsif a->>'status' is distinct from 'failed' or a ? 'source' or a ? 'final_url' then
     raise invalid_parameter_value;
   end if;
   insert into public.source_links(user_id,source_id,conversation_id,url,final_url,status,error_code,created_at)
   values(u,sid,cid,a->>'url',a->>'final_url',a->>'status',
     case when a->>'status'='failed' then a->>'error_code' end,now_ms)
   returning id into lid;
   return jsonb_build_object('id',lid,'source_id',sid,'chunks',coalesce((stored->>'chunks')::int,0));
 elsif op='list' then
   return jsonb_build_object('links',coalesce((select jsonb_agg(jsonb_build_object('id',l.id,'url',l.url,
     'final_url',l.final_url,'status',l.status,'error_code',l.error_code,'source_id',l.source_id,
     'conversation_id',l.conversation_id,'created_at',l.created_at) order by l.created_at desc,l.id)
     from (select * from public.source_links where user_id=u and archived_at is null
       and (a->>'conversation_id' is null or conversation_id=(a->>'conversation_id')::uuid)
       order by created_at desc,id limit 200) l),'[]'::jsonb));
 end if;
 raise invalid_parameter_value;
end $$;
revoke execute on function public.source_link_store(uuid,text,jsonb) from public,anon,authenticated;
