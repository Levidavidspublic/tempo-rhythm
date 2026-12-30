begin;
insert into auth.users(id,email,email_verified) values
  ('c0ffee00-0000-4000-8000-000000000411','dawn@example.invalid',true),
  ('c0ffee00-0000-4000-8000-000000000412','sun@example.invalid',true);
update public.account_gate set approval_status='approved',is_active=true
  where user_id in ('c0ffee00-0000-4000-8000-000000000411','c0ffee00-0000-4000-8000-000000000412');
set local role project_admin;
do $$
declare
  u uuid:='c0ffee00-0000-4000-8000-000000000411';
  other uuid:='c0ffee00-0000-4000-8000-000000000412';
  a jsonb:='{"revision":0,"talk":{"id":"one","members":[1,2,3],"turns":6,"cents":25,"count":0,"used":0}}';
begin
  if has_function_privilege('anon','public.morning_table(uuid,jsonb)','execute')
    or has_function_privilege('authenticated','public.morning_table(uuid,jsonb)','execute')
    or has_table_privilege('authenticated','public.morning_tables','select') then raise exception 'access'; end if;
  if public.morning_table(u,a)->>'revision' is distinct from '1' then raise exception 'start'; end if;
  if public.morning_table(u,a)->>'conflict' is distinct from 'true' then raise exception 'duplicate'; end if;
  a:=a||'{"revision":1}';
  if public.morning_table(other,a)->>'conflict' is distinct from 'true' then raise exception 'owner'; end if;
  if public.morning_table(u,a)->>'revision' is distinct from '2' then raise exception 'save'; end if;
  if public.morning_table(u,a)->>'conflict' is distinct from 'true' then raise exception 'revision'; end if;
  if public.morning_table(u,'{"day":"2001-01-01"}')->>'missing' is distinct from 'true' then raise exception 'date'; end if;
end $$;
rollback;
