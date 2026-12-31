begin;
set local role project_admin;
do $$
declare
  zero uuid := '00000000-0000-0000-0000-000000000000';
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  early uuid := gen_random_uuid();
  first_time timestamptz;
  r jsonb;
begin
  insert into auth.users(id,email,email_verified) values
    (a,a||'@example.invalid',true),(b,b||'@example.invalid',true),(early,early||'@example.invalid',true);
  update public.account_gate set created_at=1 where user_id=early;

  -- Before a code: no account, a new one without the statement, and one from before.
  assert public.age_statement(zero,'known','{"email":"nobody@example.invalid"}')='{"known":false}', 'no account';
  assert public.age_statement(zero,'known',jsonb_build_object('email',a||'@example.invalid'))='{"known":false}', 'new';
  assert public.age_statement(zero,'known',jsonb_build_object('email',' '||upper(early||'@example.invalid')))='{"known":true}', 'from before';

  -- After a code: only a real true counts, and the first time stays.
  assert public.age_statement(zero,'arrive',jsonb_build_object('id',early))='{"settled":true}', 'early';
  assert public.age_statement(zero,'arrive',jsonb_build_object('id',a))='{"settled":false}', 'missing';
  assert public.age_statement(zero,'arrive',jsonb_build_object('id',a,'stated','true'))='{"settled":false}', 'text is no yes';
  assert public.age_statement(zero,'arrive',jsonb_build_object('id',a,'stated',false))='{"settled":false}', 'no';
  assert not exists(select from public.age_statements where user_id in (a,early)), 'saved without a yes';
  assert public.age_statement(zero,'arrive',jsonb_build_object('id',a,'stated',true))='{"settled":true}', 'stated';
  select confirmed_at into strict first_time from public.age_statements where user_id=a;
  assert first_time between now() and clock_timestamp(), 'time';
  perform pg_sleep(0.002);
  perform public.age_statement(zero,'arrive',jsonb_build_object('id',a,'stated',true));
  assert (select confirmed_at from public.age_statements where user_id=a)=first_time, 'time moved';
  assert public.age_statement(zero,'known',jsonb_build_object('email',a||'@example.invalid'))='{"known":true}', 'known now';

  -- The question: not for someone who waits, once for someone inside, one person at a time.
  assert public.age_statement(early,'age','{}')='{"error":"approval"}', 'waits';
  update public.account_gate set approval_status='approved' where user_id in (a,b,early);
  assert public.age_statement(zero,'known',jsonb_build_object('email',b||'@example.invalid'))='{"known":true}', 'let in by hand';
  assert public.age_statement(a,'age','{}')='{"ask":false}', 'stated is not asked';
  assert public.age_statement(b,'age','{}')='{"ask":true}' and public.age_statement(early,'age','{}')='{"ask":true}', 'ask';
  assert public.age_statement(b,'age_close','{}')='{"ask":false}', 'close';
  assert (select confirmed_at is null from public.age_statements where user_id=b), 'closing is no yes';
  assert public.age_statement(b,'age','{}')='{"ask":false}' and public.age_statement(early,'age','{}')='{"ask":true}', 'only b';
  assert public.age_statement(b,'age_confirm','{}')='{"ask":false}', 'later yes';
  assert (select confirmed_at is not null from public.age_statements where user_id=b), 'yes';
  assert public.age_statement(early,'age_confirm','{}')='{"ask":false}', 'confirm';
  assert public.age_statement(a,'age_close','{}')='{"ask":false}'
    and (select confirmed_at from public.age_statements where user_id=a)=first_time, 'close keeps a yes';
  assert public.age_statement(a,'known','{}')='{"error":"validation"}', 'server work';
  update public.account_gate set approval_status='revoked' where user_id=a;
  assert public.age_statement(a,'age','{}')='{"error":"approval"}', 'revoked';

  -- Nothing else is stored, and no browser reads it.
  select jsonb_agg(attname order by attname) into r from pg_attribute
    where attrelid='public.age_statements'::regclass and attnum>0 and not attisdropped;
  assert r='["confirmed_at","user_id"]', 'columns';
  assert not has_function_privilege('authenticated','public.age_statement(uuid,text,jsonb)','execute')
    and not has_function_privilege('anon','public.age_statement(uuid,text,jsonb)','execute')
    and not has_table_privilege('authenticated','public.age_statements','insert,update,select')
    and not has_table_privilege('anon','public.age_statements','insert,update,select'), 'client access';
end $$;
rollback;
