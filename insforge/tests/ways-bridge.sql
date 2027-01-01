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
 d uuid;
 job text;
 kind text;
 message uuid:=gen_random_uuid();
 stamp bigint:=floor(extract(epoch from clock_timestamp())*1000);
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

 -- Another person can do nothing with this connection, and it stays as it was.
 d := (r->>'id')::uuid;
 foreach kind in array array['lookup','disconnect','ask','finish'] loop
  if public.ways_remote(b,kind,jsonb_build_object('id',d,'requestId',message,'words','Hello','answer','Hi'))
    is distinct from '{"status":404}'::jsonb then raise exception 'another person: %',kind; end if;
 end loop;
 if public.ways_remote(u,'lookup',jsonb_build_object('id',d))->>'address' is distinct from 'https://example.invalid/mcp' then
  raise exception 'own connection';
 end if;
 -- A connection that was stopped answers nothing any more, also to its owner.
 if public.ways_remote(u,'disconnect',jsonb_build_object('id',d)) is distinct from '{"disconnected":true}'::jsonb then
  raise exception 'disconnect';
 end if;
 foreach kind in array array['lookup','disconnect','ask','finish'] loop
  if public.ways_remote(u,kind,jsonb_build_object('id',d,'requestId',message,'words','Hello','answer','Hi'))
    is distinct from '{"status":404}'::jsonb then raise exception 'stopped connection: %',kind; end if;
 end loop;

 -- One page of each type for the owner, one for the other person. The agent reads plain pages and projects of its owner.
 delete from public.notes where user_id in (u,b);
 foreach kind in array array['plain','project','journal','brain-dump','daily','weekly','template'] loop
  insert into public.notes(user_id,title,body,page_type,created_at,updated_at) values(u,kind,kind,kind,stamp,stamp);
 end loop;
 insert into public.notes(user_id,title,body,page_type,created_at,updated_at) values(u,'untyped','untyped',null,stamp,stamp),
  (b,'other','other','plain',stamp,stamp);
 r := public.ways_link(null,'ways-bridge-fixture','read_pages','{}');
 if (select array_agg(p->>'title' order by p->>'title') from jsonb_array_elements(r->'pages') p)
   is distinct from array['plain','project','untyped'] then raise exception 'pages read: %',r; end if;
 -- Reading was allowed, writing was not. A link without any page right gets neither.
 if public.ways_link(null,'ways-bridge-fixture','add_page','{"title":"New","body":""}')
   is distinct from '{"status":403}'::jsonb then raise exception 'page right'; end if;
 perform public.ways_link(u,null,'register',jsonb_build_object('program','Codex','digest','ways-bridge-plain',
  'expires',(clock_timestamp()+interval '1 day')::text,'rights',jsonb_build_array('read','propose','change')));
 foreach kind in array array['read_pages','add_page'] loop
  if public.ways_link(null,'ways-bridge-plain',kind,'{"title":"New","body":""}')
    is distinct from '{"status":403}'::jsonb then raise exception 'no page right: %',kind; end if;
 end loop;
 if exists(select from public.notes where user_id=u and title='New') then raise exception 'page added'; end if;

 -- The same send again gives the same task. Other words under the same id are refused.
 r := public.ways_link(u,null,'send',jsonb_build_object('id',k,'requestId',message,'words','Check the river'));
 job := r->>'job';
 if job is null then raise exception 'send'; end if;
 r := public.ways_link(u,null,'send',jsonb_build_object('id',k,'requestId',message,'words','Check the river'));
 if r->>'job' is distinct from job then raise exception 'sent twice'; end if;
 if public.ways_link(u,null,'send',jsonb_build_object('id',k,'requestId',message,'words','Other words'))
   is distinct from '{"status":409}'::jsonb then raise exception 'changed words'; end if;
 if (select count(*) from public.agent_letters l where l.link=k and l.kind='send') <> 1 then raise exception 'sent twice'; end if;
end $$;
reset role;
rollback;
