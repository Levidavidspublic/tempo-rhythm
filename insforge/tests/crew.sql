\set ON_ERROR_STOP on
begin;
select set_config('test.a', :'owner_id', true), set_config('test.b', :'other_id', true) \gset
update auth.users set email_verified=true where id in (:'owner_id',:'other_id');
update public.account_gate set approval_status='approved',is_active=true where user_id in (:'owner_id',:'other_id');
-- Fill the first batch with unverified owners, ahead of the real owner.
insert into auth.users(id,email,email_verified)
  select ('00000000-0000-0000-0000-'||lpad(i::text,12,'0'))::uuid,
    'blocked-'||i||'@example.invalid',false from generate_series(1,50) i;
insert into public.crew_people(uid) select id from auth.users where email like 'blocked-%@example.invalid';
insert into public.crew_projects(uid,brief,next_run)
  select id,'{}',now() from auth.users where email like 'blocked-%@example.invalid';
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
  if public.crew(b,null,'approve',jsonb_build_object('id',job))->>'status' is distinct from '404'
    or public.crew(null,'fixture-leaf','get',jsonb_build_object('id',job))->>'status' is distinct from '404'
    then raise exception 'unapproved job exposed'; end if;
  if public.crew(b,null,'revoke',jsonb_build_object('id',worker))->>'status' is distinct from '404'
    or exists(select from public.crew_events where uid=b and action='revoke')
    then raise exception 'foreign disconnect recorded'; end if;
  update public.crew_projects set next_run=now()-interval '1 minute' where uid=a;
  perform public.crew_tick();
  perform public.crew_tick();
  if (select count(*) from public.crew_tasks where uid=a and state='review')<>2
    or exists(select from public.crew_tasks where uid=b) then raise exception 'incorrect repeat'; end if;
  select id into rev from public.crew_projects where uid=a;
  perform public.crew(a,null,'offer',brief);
  perform public.crew(a,null,'offer',brief||'{"goal":"Count trees"}');
  if (select count(*) from public.crew_projects where uid=a)<>1
    or not exists(select from public.crew_projects where id=rev and next_run is not null and crew_projects.brief->>'goal'='Count trees')
    then raise exception 'duplicate project or stale repeat'; end if;
  perform public.crew(a,null,'offer',brief||'{"project":"Pond"}');
  perform public.crew(a,null,'offer',brief||'{"project":"Pond","daily":false,"goal":"One time"}');
  if public.crew(b,null,'stopRepeat',jsonb_build_object('id',rev))->>'status' is distinct from '404'
    or public.crew(a,null,'stopRepeat',jsonb_build_object('id',rev))->>'id' is distinct from rev::text
    then raise exception 'stop repeat ownership'; end if;
  if (select count(*) from public.crew_projects where uid=a and next_run is not null)<>1
    or not exists(select from public.crew_projects where uid=a and next_run is not null
      and crew_projects.brief->>'project'='Pond' and crew_projects.brief->>'goal'='Count leaves')
    or (select count(*) from public.crew_tasks where uid=a and state='review')<>6
    then raise exception 'other schedule or jobs changed'; end if;
  for i in 1..10 loop
    job:=(public.crew(null,'fixture-seed','offer',brief||jsonb_build_object('messageId',i))->>'id')::uuid;
    if job is null or public.crew(null,'fixture-seed','cancel',jsonb_build_object('id',job))->>'state' is distinct from 'canceled'
      then raise exception 'early throttle'; end if;
  end loop;
  if public.crew(null,'fixture-seed','offer',brief||'{"messageId":"overflow"}')->>'status' is distinct from '429'
    then raise exception 'unlimited agent writes'; end if;
  update public.crew_events set at=now()-interval '61 seconds' where actor=sender;
  if public.crew(null,'fixture-seed','offer',brief||'{"messageId":"later"}')->>'state' is distinct from 'review'
    then raise exception 'limit did not expire'; end if;
end $$;
rollback;
