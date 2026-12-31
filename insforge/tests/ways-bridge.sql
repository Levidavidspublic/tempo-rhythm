\set ON_ERROR_STOP on
begin;
select set_config('test.a', :'owner_id', true), set_config('test.b', :'other_id', true) \gset
update auth.users set email_verified=true where id in (:'owner_id',:'other_id');
update public.account_gate set approval_status='approved',is_active=true where user_id in (:'owner_id',:'other_id');
set local role project_admin;
do $$
declare
 u uuid:=current_setting('test.a')::uuid;
 b uuid:=current_setting('test.b')::uuid;
 r jsonb;
 k uuid;
begin
 if has_table_privilege('authenticated','public.ways_pages','select') or
    has_table_privilege('anon','public.ways_receipts','insert') or
    has_function_privilege('authenticated','public.ways_link(uuid,text,text,jsonb)','execute') or
    has_function_privilege('authenticated','public.ways_remote(uuid,text,jsonb)','execute') then
  raise exception 'open';
 end if;
 r := public.ways_link(u,null,'register',jsonb_build_object(
  'program','Claude','digest','ways-bridge-fixture','expires',(clock_timestamp()+interval '1 day')::text,
  'rights',jsonb_build_array('read'),'pages',jsonb_build_array('read_pages')));
 if r->>'id' is null then raise exception 'register'; end if;
 k := (r->>'id')::uuid;
 r := public.ways_link(u,null,'list','{}');
 if not (r->'links'->0->'rights' ? 'read_pages') then raise exception 'pages'; end if;
 if public.ways_link(b,null,'list','{}')->'links' <> '[]'::jsonb then raise exception 'owner'; end if;
 r := public.ways_remote(u,'connect',jsonb_build_object(
  'protocol','mcp','address','https://example.invalid/mcp',
  'expires',(clock_timestamp()+interval '1 day')::text));
 if r->>'id' is null then raise exception 'connect'; end if;
 if public.ways_remote(b,'connections','{}')->'connections' <> '[]'::jsonb then raise exception 'remote-owner'; end if;
end $$;
reset role;
rollback;
