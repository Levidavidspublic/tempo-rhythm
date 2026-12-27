begin; set local role project_admin;
do $$
declare
  person uuid := gen_random_uuid();
  sid uuid;
  hit jsonb;
  saved jsonb;
  doc jsonb := jsonb_build_object('name','Atlas.pdf','kind','pdf','size',900,'status','ready',
    'reading','{"total":12,"read":12,"skipped":[],"partial":false,"stop":null,"last":{"page":12,"ord":11}}'::jsonb,
    'chunks',(select jsonb_agg(jsonb_build_object('page',i,'ord',i-1,'text','Island passage '||i) order by i)
      from generate_series(1,12) i));
begin
  insert into auth.users(id,email) values(person,person||'@example.invalid');
  sid := (public.source_store(person,'add',doc)->>'id')::uuid;
  select public.source_context(person,'What is on page 9?', '{"page":9}')->'hits'->0 into hit;
  if hit->>'content' is distinct from 'Island passage 9' or hit->>'id' is distinct from sid::text
    or hit->>'ord' is distinct from '8' or hit->>'page' is distinct from '9' or hit->>'chunkId' is null
    then raise exception 'Missing physical passage'; end if;
  if public.source_context(person,'Island','{"page":13}')->'hits' is distinct from '[]'::jsonb
    then raise exception 'Unexpected page'; end if;
  if (public.source_context(person,'Island','{}')->'hits'->0->>'chunkId') is null
    then raise exception 'Keyword location missing'; end if;
  saved := hit - 'content' - 'rank';
  if public.source_store(person,'passage',saved)->>'text' is distinct from 'Island passage 9'
    then raise exception 'Wrong reopened text'; end if;
  if public.source_store(person,'list','{}')->'sources'->0->'reading' is distinct from doc->'reading'
    then raise exception 'Lost reading status'; end if;
  perform public.source_store(person,'archive',saved);
  if public.source_store(person,'passage',saved) ? 'text'
    or public.source_context(person,'Island','{"page":9}')->'hits' <> '[]'::jsonb
    then raise exception 'Archive still visible'; end if;
  perform public.source_store(person,'restore',saved);
  if public.source_store(person,'passage',saved)->>'text' is distinct from 'Island passage 9'
    then raise exception 'Restore lost passage'; end if;
  perform public.source_store(person,'remove',saved||'{"confirmed":true}'::jsonb);
  if exists(select from public.sources where id=sid) or exists(select from public.source_chunks where source_id=sid)
    then raise exception 'Confirmed removal left text'; end if;
  sid := (public.source_store(person,'add',doc)->>'id')::uuid;
  delete from auth.users where id=person;
  if exists(select from public.sources where id=sid) or exists(select from public.source_chunks where source_id=sid)
    then raise exception 'Owner cascade left text'; end if;
end $$;
rollback;
