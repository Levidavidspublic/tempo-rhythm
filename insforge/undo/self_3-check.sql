-- Undo for 20261225170700_self-check.sql. Run it before self_2-chain.sql. Puts the save of 20261225170500_self-import.sql back in its place.
-- No data changes, only the times at which imports were closed (self_imports.settled_at) go. Applied again, the migration
-- closes every import that is there.
do $do$
declare
  body text;
  old text :=
      $q$public.self_fact(content) = public.self_fact(said)$q$;
  new text :=
      $q$lower(regexp_replace(btrim(content),'\s+',' ','g')) = lower(regexp_replace(said,'\s+',' ','g'))$q$;

begin
  body := pg_get_functiondef('public.coach_ops(uuid,text,jsonb)'::regprocedure);
  if (length(body)-length(replace(body,old,''))) <> length(old) then raise exception 'undo self-check: coach_ops is not as expected'; end if;
  execute replace(body,old,new);
  body := pg_get_functiondef('public.flow_self(uuid,text,jsonb)'::regprocedure);
  if strpos(body,$q$  if op = 'check' then return public.self_check(u,a); end if;
  if op = 'settle' then return public.self_settle(u,a); end if;
  if op = 'live' then return public.self_live(u,a); end if;
  if op = 'import' then return public.self_save(u,a); end if;

$q$) = 0 then raise exception 'undo self-check: flow_self is not as expected'; end if;
  execute replace(body,$q$  if op = 'check' then return public.self_check(u,a); end if;
  if op = 'settle' then return public.self_settle(u,a); end if;
  if op = 'live' then return public.self_live(u,a); end if;
  if op = 'import' then return public.self_save(u,a); end if;

$q$,$q$  if op = 'import' then
    if k is null or a - array['id','source','memories','words','skills'] <> '{}'
      or coalesce(a->>'source','other') not in ('chatgpt','claude','grok','other')
      or exists(select from unnest(array['memories','words','skills']) f
        where coalesce(jsonb_typeof(a->f),'array') <> 'array' or jsonb_array_length(coalesce(a->f,'[]')) > 200)
      then raise invalid_parameter_value; end if;
    -- One import at a time for one person, so a double press makes one.
    perform pg_advisory_xact_lock(hashtextextended('self:'||u::text,0));
    insert into public.self_imports(id,user_id,created_at) values(k,u,stamp) on conflict(id) do nothing;
    select * into it from public.self_imports where id=k and user_id=u;
    if not found then raise no_data_found; end if;
    if it.undone_at is not null then raise serialization_failure; end if;

    known := array(select id from public.memories where user_id=u and deleted_at is null and room_id is null);
    for item in select value from jsonb_array_elements(coalesce(a->'memories','[]')) loop
      if item - array['content','validFrom'] <> '{}' then raise invalid_parameter_value; end if;
      made := public.coach_ops(u,'remember',jsonb_build_object('content',item->'content'));
      if made ? 'error' then raise invalid_parameter_value; end if;
      if (made#>>'{memory,id}')::uuid = any(known) then
        -- A fact that another import brought belongs to both. One that is the person's own stays theirs alone.
        insert into public.self_items(import_id,user_id,kind,ref)
          select k,u,'memory',i.ref from public.self_items i where i.kind='memory' and i.ref=(made#>>'{memory,id}')::uuid
            group by i.ref having not bool_or(i.mine)
          on conflict do nothing;
        continue;
      end if;
      known := known || (made#>>'{memory,id}')::uuid;
      update public.memories set source=coalesce(a->>'source','other'),imported_at=it.created_at,
        valid_from=coalesce(public.flow_proposal_int(item,'validFrom'),valid_from)
        where user_id=u and id=(made#>>'{memory,id}')::uuid;
      insert into public.self_items(import_id,user_id,kind,ref) values(k,u,'memory',(made#>>'{memory,id}')::uuid);
    end loop;

    for item in select value from jsonb_array_elements(coalesce(a->'words','[]')) loop
      if item - array['word','meaning'] <> '{}' then raise invalid_parameter_value; end if;
      w := null;
      w.id := gen_random_uuid();
      w.word := btrim(public.flow_proposal_text(item,'word',60));
      w.meaning := btrim(public.flow_proposal_text(item,'meaning',1000,true));
      prev := null;
      select * into prev from public.self_words where user_id=u and deleted_at is null
        and case when w.word is null then word is null and lower(meaning)=lower(w.meaning) else lower(word)=lower(w.word) end limit 1;
      if prev.id is not null and prev.meaning = w.meaning then
        insert into public.self_items(import_id,user_id,kind,ref) values(k,u,'word',prev.id) on conflict do nothing;
        continue;
      end if;
      update public.self_words set deleted_at=stamp where id=prev.id;
      insert into public.self_words(id,user_id,word,meaning,created_at) values(w.id,u,w.word,w.meaning,stamp);
      update public.self_words set superseded_by=w.id where id=prev.id;
      insert into public.self_items(import_id,user_id,kind,ref) values(k,u,'word',w.id);
      stamp := stamp+1; -- keeps the order of the list
    end loop;
    -- The exception takes back this whole call.
    if public.self_words_size(u) > size then raise exception using errcode = 'TF001'; end if;

    for item in select value from jsonb_array_elements(coalesce(a->'skills','[]')) loop
      if item - array['name','description','body'] <> '{}' then raise invalid_parameter_value; end if;
      s := null;
      select * into s from public.connect_skills where user_id=u and lower(name)=lower(item->>'name') and deleted_at is null for update;
      was := case when s.id is not null then jsonb_build_object('description',s.description,'body',s.body) end;
      if was is distinct from item-'name' then
        perform public.connect_library(u,'import',jsonb_build_object('items',jsonb_build_array(item)));
      end if;
      select * into strict s from public.connect_skills where user_id=u and lower(name)=lower(item->>'name') and deleted_at is null;
      insert into public.self_items(import_id,user_id,kind,ref,before,after)
        values(k,u,'skill',s.id,was,jsonb_build_object('description',s.description,'body',s.body))
        on conflict(import_id,kind,ref) do update set after=excluded.after;
    end loop;
    return jsonb_build_object('id',k,
      'memories',(select count(*) from public.self_items where import_id=k and kind='memory'),
      'skills',(select count(*) from public.self_items where import_id=k and kind='skill'),
      'words',(select count(*) from public.self_items where import_id=k and kind='word'));
  end if;

$q$);
end $do$;
create or replace function public.self_words_json(u uuid) returns jsonb
language sql stable set search_path = pg_catalog, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'word',word,'meaning',meaning) order by word is null,created_at,id),'[]')
    from public.self_words where user_id=u and deleted_at is null
$$;
drop function public.self_save(uuid,jsonb);
drop function public.self_settle(uuid,jsonb);
drop function public.self_live(uuid,jsonb);
drop function public.self_check(uuid,jsonb);
drop function public.self_marked(jsonb,jsonb,text);
drop function public.self_has(uuid,uuid[],text,uuid);
drop function public.self_ids(jsonb);
drop function public.self_word_key(text,text);
drop function public.self_name(text);
drop function public.self_fact(text);
alter table public.self_imports drop column settled_at;
