begin;
set local role project_admin;
do $$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  proof jsonb;
begin
  insert into auth.users(id,email,email_verified) values
    (a,a::text||'@example.invalid',true),(b,b::text||'@example.invalid',true);
  if public.first_words(a,'accept','v1') is distinct from '{}' then raise exception 'pending'; end if;
  update public.account_gate set approval_status='approved' where user_id in (a,b);
  if public.first_words(a,'read','v1') is distinct from '{}' then raise exception 'no proof'; end if;
  proof := public.first_words(a,'accept','v1');
  if (proof->>'owner' = a::text and proof->>'version' = 'v1' and (proof->>'accepted')::bigint > 0) is not true
    then raise exception 'missing receipt'; end if;
  if public.first_words(a,'accept','v1') is distinct from proof or public.first_words(a,'read','v1') is distinct from proof
    then raise exception 'not stable'; end if;
  if public.first_words(b,'read','v1') is distinct from '{}' or public.first_words(a,'read','v2') is distinct from '{}'
    then raise exception 'wrong receipt'; end if;
  if public.first_words(a,'accept','v2')->>'version' is distinct from 'v2' then raise exception 'new version'; end if;
  update public.account_gate set approval_status='revoked' where user_id=a;
  if public.first_words(a,'read','v2') is distinct from '{}' then raise exception 'revoked'; end if;
  if has_function_privilege('authenticated','public.first_words(uuid,text,text)','execute')
    or has_function_privilege('anon','public.first_words(uuid,text,text)','execute')
    or has_table_privilege('authenticated','public.first_words','insert,update,select')
    then raise exception 'client access'; end if;
end $$;
rollback;
