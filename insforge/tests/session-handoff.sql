begin;
do $$
declare
  person uuid := gen_random_uuid();
  tag text := repeat('a',64);
  sample text := repeat('s',80);
begin
  insert into auth.users(id,email) values(person,'reader@example.invalid');
  assert not has_table_privilege('authenticated','public.session_handoff','select');
  assert not has_table_privilege('anon','public.session_handoff','insert');
  assert not has_function_privilege('authenticated','public.session_retry(text,uuid,text)','execute');
  assert not has_function_privilege('anon','public.session_retry(text,uuid,text)','execute');
  perform public.session_retry(tag,person,sample);
  assert public.session_retry(tag,null,null)->>'sealed'=sample;
  assert public.session_retry(repeat('b',64),null,null)='{}'::jsonb;
  update public.session_handoff set until_at=clock_timestamp() where owner_id=person;
  assert public.session_retry(tag,null,null)='{}'::jsonb;
  perform public.session_retry(repeat('c',64),person,sample);
  assert (select count(*)=1 from public.session_handoff where owner_id=person);
  delete from auth.users where id=person;
  assert not exists(select from public.session_handoff where owner_id=person);
end $$;
rollback;
