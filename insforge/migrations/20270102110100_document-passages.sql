-- PDF text lives only in source_chunks. A saved citation holds coordinates.
alter table public.sources
  drop constraint sources_kind_check,
  add constraint sources_kind_check check (kind in ('text','markdown','image','pdf')),
  add column reading jsonb,
  add constraint sources_reading_check check (
    (kind <> 'pdf' and reading is null) or
    (kind = 'pdf' and status='ready' and reading is not null and
     reading ?& array['read','total','skipped','partial','last'] and
     (reading->>'read')::int between 0 and (reading->>'total')::int and
     (reading->'last'->>'ord')::int = chunk_count-1));
alter table public.source_chunks add column page integer check (page between 1 and 2500);

-- Extend the current definitions in place, retaining privileges and the
-- saved-state/retired-memory edits. Refuse an unexpected migration base.
do $$
declare
  edit record;
  body text;
  store regprocedure := 'public.source_store(uuid,text,jsonb)'::regprocedure;
  ctx regprocedure := 'public.source_context(uuid,text,jsonb)'::regprocedure;
  vec regprocedure := to_regprocedure('public.source_vector_search(uuid,text,integer)');
begin
  for edit in select * from (values
    (store, $a$if op='add' then$a$, $b$-- PDF actions
 if op='passage' then
   return coalesce((select jsonb_build_object('text',c.content,'page',c.page,'ord',c.ord)
     from public.sources s join public.source_chunks c on s.id=c.source_id
     where s.id=(a->>'id')::uuid and s.user_id=u and c.user_id=u and s.kind='pdf'
       and c.id=(a->>'chunkId')::uuid and c.page=(a->>'page')::int and c.ord=(a->>'ord')::int
       and s.archived_at is null),'{}'::jsonb);
 elsif op='restore' then
   update public.sources set archived_at=null where user_id=u and kind='pdf'
     and id=(a->>'id')::uuid and archived_at is not null;
   return jsonb_build_object('ok',found);
 elsif op='remove' and a->'confirmed'='true'::jsonb then
   delete from public.sources where user_id=u and kind='pdf' and id=(a->>'id')::uuid;
   return jsonb_build_object('ok',found);
 end if;
 -- End PDF actions
 if op='add' then$b$),
    (store, 'chunk_count,created_at)', 'chunk_count,created_at,reading)'),
    (store, 'n,now_ms)', $b$n,now_ms,a->'reading')$b$),
    (store, $a$insert into public.source_chunks(source_id,user_id,ord,content)$a$, $b$-- PDF chunks
   if a->>'kind'='pdf' then
     insert into public.source_chunks(source_id,user_id,ord,content,page)
     select sid,u,x.ord-1,x.c->>'text',(x.c->>'page')::int
       from jsonb_array_elements(a->'chunks') with ordinality as x(c,ord)
       where (x.c->>'ord')::int=x.ord-1 and (x.c->>'page')::int between 1 and (a->'reading'->>'total')::int;
     if (select count(*) from public.source_chunks where source_id=sid)<>n then raise invalid_parameter_value; end if;
     return jsonb_build_object('id',sid,'chunks',n);
   end if;
   -- End PDF chunks
   insert into public.source_chunks(source_id,user_id,ord,content)$b$),
    (store, $a$'size',s.size_bytes$a$, $b$'reading',s.reading,'size',s.size_bytes$b$),
    (ctx, $a$select string_agg(w,$a$, $b$-- Physical page request
 if a->>'page' is not null then
   select coalesce(jsonb_agg(to_jsonb(h) order by h.priority desc,h.stamp desc,h.id,h.ord),'[]'::jsonb)
   into hits from (
     select 'file' as kind,s.id,s.name,c.content,c.page,c.ord,c.id as "chunkId",
       coalesce(s.conversation_id=cid,false) as priority,s.created_at as stamp
     from public.source_chunks c join public.sources s on c.source_id=s.id
     where s.user_id=u and c.user_id=u and s.archived_at is null and s.kind='pdf'
       and c.page=(a->>'page')::int
     order by priority desc,stamp desc,s.id,c.ord limit lim
   ) h;
   return jsonb_build_object('hits',hits,'failed','[]'::jsonb);
 end if;
 -- End physical page request
 select string_agg(w,$b$),
    (ctx, 's.name, c.content, ts_rank', 'c.id as chunk_id,c.page,c.ord,s.name, c.content, ts_rank'),
    (ctx, 'cv.id,'||chr(10)||'            case', 'cv.id,null::uuid,null::int,null::int,'||chr(10)||'            case'),
    (ctx, $a$'content',h.content,'rank'$a$, $b$'chunkId',h.chunk_id,'page',h.page,'ord',h.ord,'content',h.content,'rank'$b$),
    (vec, 's.name,c.ord,c.content', 's.name,c.id as chunk_id,c.page,c.ord,c.content'),
    (vec, $a$'ord',h.ord,'content'$a$, $b$'chunkId',h.chunk_id,'page',h.page,'ord',h.ord,'content'$b$)
  ) edits(fn,original,replacement) where fn is not null loop
    body := pg_get_functiondef(edit.fn);
    if length(body)-length(replace(body,edit.original,'')) <> length(edit.original) then
      raise exception 'Unexpected definition of % near %',edit.fn,edit.original;
    end if;
    execute replace(body,edit.original,edit.replacement);
  end loop;
end $$;
