-- Never discard a person's passages on rollback.
do $$
declare
  edit record;
  body text;
  store regprocedure := 'public.source_store(uuid,text,jsonb)'::regprocedure;
  ctx regprocedure := 'public.source_context(uuid,text,jsonb)'::regprocedure;
  vec regprocedure := to_regprocedure('public.source_vector_search(uuid,text,integer)');
begin
  if exists(select from public.sources where kind='pdf') then
    raise exception 'PDF passages are still in use';
  end if;
  body := pg_get_functiondef(store);
  body := regexp_replace(body,'-- PDF actions.*?-- End PDF actions\s*','');
  execute regexp_replace(body,'-- PDF chunks.*?-- End PDF chunks\s*','');
  execute regexp_replace(pg_get_functiondef(ctx),'-- Physical page request.*?-- End physical page request\s*','');
  for edit in select * from (values
    (store, 'chunk_count,created_at,reading)', 'chunk_count,created_at)'),
    (store, $a$n,now_ms,a->'reading')$a$, 'n,now_ms)'),
    (store, $a$'reading',s.reading,'size',s.size_bytes$a$, $b$'size',s.size_bytes$b$),
    (ctx, 'c.id as chunk_id,c.page,c.ord,s.name, c.content, ts_rank', 's.name, c.content, ts_rank'),
    (ctx, 'cv.id,null::uuid,null::int,null::int,', 'cv.id,'),
    (ctx, $a$'chunkId',h.chunk_id,'page',h.page,'ord',h.ord,'content',h.content,'rank'$a$, $b$'content',h.content,'rank'$b$),
    (vec, 's.name,c.id as chunk_id,c.page,c.ord,c.content', 's.name,c.ord,c.content'),
    (vec, $a$'chunkId',h.chunk_id,'page',h.page,'ord',h.ord,'content'$a$, $b$'ord',h.ord,'content'$b$)
  ) edits(fn,original,replacement) where fn is not null loop
    body := pg_get_functiondef(edit.fn);
    if length(body)-length(replace(body,edit.original,'')) <> length(edit.original) then
      raise exception 'Unexpected definition of %',edit.fn;
    end if;
    execute replace(body,edit.original,edit.replacement);
  end loop;
end $$;
alter table public.source_chunks drop column page;
alter table public.sources drop column reading, drop constraint sources_kind_check,
  add constraint sources_kind_check check (kind in ('text','markdown','image'));
