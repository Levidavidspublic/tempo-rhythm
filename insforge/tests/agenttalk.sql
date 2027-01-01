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
begin
 if has_table_privilege('authenticated','public.part_agenttalk','select') or
    has_function_privilege('authenticated','public.part_agenttalk_state(uuid,bigint,jsonb)','execute') then
   raise exception 'open';
 end if;
 r:=public.part_agenttalk_state(u,0,'{"chats":[],"rooms":[]}');
 if r->>'revision' is distinct from '1' then raise exception 'insert'; end if;
 r:=public.part_agenttalk_state(b,null,null);
 if r->>'revision' is distinct from '0' or r->'body' is distinct from 'null'::jsonb then raise exception 'other sees'; end if;
 r:=public.part_agenttalk_state(u,1,'{"chats":[{"id":"c"}],"rooms":[]}');
 if r->>'revision' is distinct from '2' then raise exception 'update'; end if;
 r:=public.part_agenttalk_state(u,1,'{"chats":[],"rooms":[]}');
 if r->>'conflict' is distinct from 'true' then raise exception 'lost update'; end if;
 r:=public.part_agenttalk_state(u,null,null);
 if r->'body'->'chats'->0->>'id' is distinct from 'c' then raise exception 'kept'; end if;
end $$;
rollback;
