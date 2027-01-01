\set ON_ERROR_STOP on
begin;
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
  if public.crew_limit(a,sender,stranger,null)->>'status' is distinct from '404'
    or public.crew_limit(a,sender,worker,null)->>'limited' is distinct from 'true'
    or public.crew_limit(a,sender,extra,null)->>'status' is distinct from '409'
    then raise exception 'pin ownership or stale pin'; end if;
  if public.crew(null,'fixture-seed','offer',brief||jsonb_build_object('to',extra))->>'status' is distinct from '403'
    then raise exception 'unlisted agent received offer'; end if;
  if public.crew_search(a,null,'Garden','review')->>'matches' is distinct from '1'
    or public.crew_search(b,null,'Garden',null)->>'matches' is distinct from '0'
    then raise exception 'project scope'; end if;
  perform public.crew(a,null,'revoke',jsonb_build_object('id',worker));
  rev:=(public.crew(a,null,'register','{"name":"Leaf","kind":"outside","delegate":false,"digest":"fixture-new"}')->>'id')::uuid;
  if rev is null or rev=worker or public.crew(null,'fixture-seed','offer',brief||jsonb_build_object('to',rev))->>'status' is distinct from '403'
    then raise exception 'replacement inherited grant'; end if;
end $$;
rollback;
