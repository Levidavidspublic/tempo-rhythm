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
  r jsonb;
  arg jsonb;
begin
  if has_table_privilege('authenticated','public.search_keeps','select') or
    has_function_privilege('authenticated','public.part_search(uuid,text,jsonb)','execute')
    then raise exception 'open'; end if;
  r:=public.part_search(a,'keep','{"words":"garden","filename":"guide.txt","file":"YWJj"}');
  arg:=jsonb_build_object('id',r->>'id','before','Later','shelf','Ideas');
  if public.part_search(b,'download',arg)->>'error' is distinct from 'missing'
    or public.part_search(b,'sort',arg)->>'error' is distinct from 'conflict'
    or public.part_search(b,'discard',arg)->>'error' is distinct from 'conflict'
    or public.part_search(b,'find','{"query":"garden"}')::text like '%guide.txt%'
    then raise exception 'foreign'; end if;
  if public.part_search(a,'download',arg)->>'file' is distinct from 'YWJj'
    or public.part_search(a,'sort',arg)#>>'{saved,0,shelf}' is distinct from 'Ideas'
    then raise exception 'save'; end if;
  perform public.part_search(a,'find','{"query":"flowers"}');
  if public.part_search(a,'clear','{}')->'terms' is distinct from '[]'::jsonb
    or public.part_search(b,'home','{}')->'terms' is distinct from '["garden"]'::jsonb
    then raise exception 'history'; end if;
  update public.account_gate set is_active=false where user_id=a;
  if public.part_search(a,'home','{}')->>'error' is distinct from 'approval' then raise exception 'inactive'; end if;
end $$;
reset role;
delete from auth.users where id in (:'owner_id',:'other_id');
do $$ begin
  if exists(select from public.search_keeps where user_id=current_setting('test.a')::uuid)
    or exists(select from public.search_recent where user_id=current_setting('test.b')::uuid)
    then raise exception 'cascade'; end if;
end $$;
rollback;
