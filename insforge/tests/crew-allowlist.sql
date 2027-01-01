\set ON_ERROR_STOP on
begin;
do $$
declare fn text;
begin
  foreach fn in array array['public.crew_base(uuid,text,text,jsonb)','public.crew_limit_base(uuid,uuid,uuid,uuid)'] loop
    if to_regprocedure(fn) is null or has_function_privilege('anon',fn,'execute')
      or has_function_privilege('authenticated',fn,'execute') then raise exception 'missing or exposed helper %',fn; end if;
  end loop;
end $$;
select set_config('test.a', :'owner_id', true), set_config('test.b', :'other_id', true) \gset
update auth.users set email_verified=true where id in (:'owner_id',:'other_id');
update public.account_gate set approval_status='approved',is_active=true where user_id in (:'owner_id',:'other_id');
set local role project_admin;
do $$
declare
  a uuid:=current_setting('test.a')::uuid;
  b uuid:=current_setting('test.b')::uuid;
  sender uuid; worker uuid; extra uuid; stranger uuid; job uuid;
  rev uuid; board jsonb; brief jsonb;
begin
  sender:=(public.crew(a,null,'register','{"name":"Seed","kind":"outside","delegate":true,"digest":"fixture-seed"}')->>'id')::uuid;
  worker:=(public.crew(a,null,'register','{"name":"Leaf","kind":"outside","delegate":false,"digest":"fixture-leaf"}')->>'id')::uuid;
  extra:=(public.crew(a,null,'register','{"name":"Fern","kind":"outside","delegate":false,"digest":"fixture-fern"}')->>'id')::uuid;
  stranger:=(public.crew(b,null,'register','{"name":"Leaf","kind":"outside","delegate":false,"digest":"fixture-other"}')->>'id')::uuid;
  brief:=jsonb_build_object('to',worker,'project','Garden','minutes',30,'goal','Count leaves','daily',true,'cents',0);
  job:=(public.crew(a,null,'offer',brief)->>'id')::uuid;
  if job is null or stranger is null then raise exception 'setup failed'; end if;
  perform public.crew_limit(a,sender,worker,null);
  select revision into rev from public.crew_agents where id=sender;
  if public.crew_member(a,sender,worker,rev,false)->>'status' is distinct from '409'
    or public.crew_member(a,sender,stranger,rev,true)->>'status' is distinct from '404'
    or public.crew_member(a,sender,extra,rev,true)->>'limited' is distinct from 'true'
    or public.crew_member(a,sender,extra,rev,false)->>'status' is distinct from '409'
    then raise exception 'recipient ownership, last pin or revision'; end if;
  if public.crew(null,'fixture-seed','offer',brief||jsonb_build_object('to',extra))->>'state' is distinct from 'review'
    then raise exception 'added recipient refused'; end if;
  board:=public.crew_journal(a,null,null,null,null);
  if board#>>'{permissions,0,action}' is distinct from 'allow'
    or public.crew_journal(a,null,null,null,(board#>>'{permissions,0,seq}')::bigint)#>>'{permissions,0,action}' is distinct from 'limit'
    or public.crew_journal(b,null,null,null,null)->'permissions' is distinct from '[]'::jsonb
    then raise exception 'journal pagination or scope'; end if;
end $$;
rollback;
