begin;
do $$
declare
  x uuid := gen_random_uuid();
  y uuid := gen_random_uuid();
  a jsonb := '{"kind":"day","day":"2026-12-28","revision":0,"words":{"body":"Birds","coach":false}}';
begin
  insert into auth.users(id,email,email_verified) values(x,x||'@example.invalid',true),(y,y||'@example.invalid',true);
  update public.account_gate set approval_status='approved',is_active=true where user_id in (x,y);
  if has_table_privilege('authenticated','public.private_journal','select')
    or has_function_privilege('authenticated','public.flow_journal(uuid,text,jsonb)','execute')
    or has_function_privilege('anon','public.flow_journal(uuid,text,jsonb)','execute')
    then raise exception 'Direct access'; end if;
  set local role project_admin;
  if public.flow_journal(x,'write',a)->>'revision' is distinct from '1'
    then raise exception 'First save'; end if;
  if public.flow_journal(y,'read',a)->'entries' is distinct from '[]'::jsonb
    or public.flow_journal(x,'write',a)->>'error' is distinct from 'conflict'
    then raise exception 'Isolation or stale save'; end if;
  a:=a||'{"revision":1}';
  if public.flow_journal(x,'coach',a)->>'body' is not null or
     public.flow_journal(y,'write',a)->>'error' is distinct from 'conflict' then raise exception 'Private'; end if;
  perform public.flow_journal(x,'write',jsonb_set(a,'{words,coach}','true'));
  a:=a||'{"revision":2}';
  if public.flow_journal(x,'coach',a)->>'body' is distinct from 'Birds'
    or public.flow_journal(y,'coach',a)->>'body' is not null then raise exception 'Consent'; end if;
  perform public.flow_journal(x,'write',a);
  if public.flow_journal(x,'coach',a||'{"revision":3}')->>'body' is not null then raise exception 'Revocation'; end if;
  reset role;
  update public.account_gate set is_active=false where user_id=x;
  if public.flow_journal(x,'read',a)->>'error' is distinct from 'approval' then raise exception 'Inactive'; end if;
  delete from auth.users where id=x;
  if exists(select from public.private_journal where user_id=x) then raise exception 'Cascade'; end if;
end $$;
rollback;
