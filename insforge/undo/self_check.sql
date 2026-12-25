-- Undo for 20261225170700_self-check.sql. Run it before self_chain.sql. Puts the comparisons of the save back in their place. No data changes.
do $do$
declare
  change record;
  body text;
begin
  for change in select * from (values
    ('public.coach_ops(uuid,text,jsonb)',1,
      $q$lower(regexp_replace(btrim(content),'\s+',' ','g')) = lower(regexp_replace(said,'\s+',' ','g'))$q$,
      $q$public.self_fact(content) = public.self_fact(said)$q$),
    ('public.flow_self(uuid,text,jsonb)',1,
      $q$case when w.word is null then word is null and lower(meaning)=lower(w.meaning) else lower(word)=lower(w.word) end limit 1$q$,
      $q$public.self_word_key(word,meaning)=public.self_word_key(w.word,w.meaning) limit 1$q$),
    ('public.flow_self(uuid,text,jsonb)',2,
      $q$lower(name)=lower(item->>'name')$q$,
      $q$public.self_name(name)=public.self_name(item->>'name')$q$),
    ('public.flow_self(uuid,text,jsonb)',1,
      $q$  if op = 'import' then$q$,
      $q$  if op = 'check' then return public.self_check(u,a); end if;
  if op = 'import' then$q$)
  ) v(fn,times,old,new) loop
    body := pg_get_functiondef(change.fn::regprocedure);
    if (length(body)-length(replace(body,change.new,'')))/length(change.new) <> change.times then
      raise exception 'undo self-check: % is not as expected', change.fn;
    end if;
    execute replace(body,change.new,change.old);
  end loop;
end $do$;
create or replace function public.self_words_json(u uuid) returns jsonb
language sql stable set search_path = pg_catalog, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'word',word,'meaning',meaning) order by word is null,created_at,id),'[]')
    from public.self_words where user_id=u and deleted_at is null
$$;
drop function public.self_check(uuid,jsonb);
drop function public.self_word_key(text,text);
drop function public.self_name(text);
drop function public.self_fact(text);
