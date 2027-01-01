begin;
do $$
declare
  person uuid:=gen_random_uuid();
  other uuid:=gen_random_uuid();
  saved jsonb;
  arg jsonb;
begin
  assert (select attnotnull from pg_attribute where attrelid='auth.users'::regclass and attname='email');
  insert into auth.users(id,email) values
    (person,person::text || '@example.invalid'),
    (other,other::text || '@example.invalid');
  saved:=public.part_answers(person,'save','{"user":"Where?","assistant":"Here [S1]","sources":[{"ref":"S1","kind":"file","name":"Map","id":"example"}]}');
  arg:=jsonb_build_object('id',saved->>'answerId','vote',-1,'reason','Shorter');
  assert public.part_answers(other,'vote',arg)='{"ok":false}'::jsonb;
  assert public.part_answers(other,'sources',arg)='{"ok":false}'::jsonb;
  assert public.part_answers(person,'sources',arg)->>'question'='Where?';
  assert public.part_answers(person,'vote',arg)='{"ok":true}'::jsonb;
  assert public.part_answers(person,'list',saved)#>>'{extras,0,vote}'='-1';
  perform public.part_answers(person,'vote',jsonb_build_object('id',saved->>'answerId','vote',0));
  assert (select answer_reason is null and answer_vote is null from public.messages where id=(arg->>'id')::uuid);
  assert not has_function_privilege('authenticated','public.part_answers(uuid,text,jsonb)','execute');
  delete from auth.users where id=person;
  assert not exists(select from public.messages where user_id=person);
end $$;
rollback;
