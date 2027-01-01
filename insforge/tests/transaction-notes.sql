begin;
set local role project_admin;
do $$
declare
  u uuid := '00000000-0000-4000-8000-000000000001';
  client text;
  outer_source jsonb := '{"label":"outer"}';
begin
  assert (select relrowsecurity from pg_class where oid='public.transaction_notes'::regclass);
  assert not exists(select from pg_policy where polrelid='public.transaction_notes'::regclass);
  foreach client in array array['anon','authenticated'] loop
    assert not has_table_privilege(client,'public.transaction_notes','select,insert,update,delete,truncate,references,trigger');
    assert not has_function_privilege(client,'public.transaction_note(text)','execute');
    assert not has_function_privilege(client,'public.swap_transaction_note(text,jsonb)','execute');
  end loop;

  -- The source is already in scope when dispatch rejects the operation.
  begin
    perform public.answer_write(u,'chat_thread','invalid','{}','{"label":"failed"}');
    raise exception 'expected invalid operation';
  exception when invalid_parameter_value then null;
  end;
  assert not exists(select from public.transaction_notes);

  perform public.swap_transaction_note('answer_source',outer_source);
  perform public.answer_write(u,'chat_thread','save',
    '{"user":"Hi","assistant":"Nested","model":"test","intensity":"fast","answer_source":{"receipt":{"model":"inline"}}}',
    '{"label":"middle"}');
  assert (select answer_source#>>'{receipt,model}'='inline' from public.messages
    where user_id=u and content='Nested' and role='assistant');
  assert public.swap_transaction_note('answer_source',null)=outer_source;
  assert not exists(select from public.transaction_notes);
end $$;
rollback;
