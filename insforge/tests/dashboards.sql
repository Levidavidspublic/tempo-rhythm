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
  x jsonb:='{"definition":{"name":"Mine","purpose":"Plan.","layout":"stack","blocks":[{"kind":"number","source":"open","settings":{"limit":5}}]}}';
  r jsonb;
  s jsonb;
begin
  if has_table_privilege('authenticated','public.saved_dashboards','select') or
    has_function_privilege('anon','public.flow_dashboards(uuid,text,jsonb)','execute') then raise exception 'open'; end if;
  s:=public.flow_dashboards(a,'suggest',x||'{"origin":"coach"}');
  if public.flow_dashboards(a,'list','{}')->'boards' is distinct from '[]'::jsonb then raise exception 'auto-save'; end if;
  x:=x||jsonb_build_object('proposal',s->'id');
  if public.flow_dashboards(b,'accept',x)->>'error' is distinct from 'missing' then raise exception 'cross accept'; end if;
  r:=public.flow_dashboards(a,'accept',x);
  if r->>'version' is distinct from '1' then raise exception 'accept %',r; end if;
  if public.flow_dashboards(b,'list','{}')->'boards' is distinct from '[]'::jsonb then raise exception 'cross read'; end if;
  if public.flow_dashboards(b,'save',r)->>'error' is distinct from 'stale' or
    public.flow_dashboards(b,'delete',r)->>'error' is distinct from 'stale' then raise exception 'cross write'; end if;
  s:=public.flow_dashboards(a,'save',jsonb_set(r,'{definition,name}','"Changed"'));
  if public.flow_dashboards(a,'delete',r)->>'error' is distinct from 'stale' then raise exception 'old version'; end if;
  r:=public.flow_dashboards(a,'undo',s);
  if r#>>'{definition,name}' is distinct from 'Mine' then raise exception 'undo'; end if;
  s:=public.flow_dashboards(a,'delete',r);
  if public.flow_dashboards(a,'list','{}')->'boards' is distinct from '[]'::jsonb then raise exception 'delete'; end if;
  if public.flow_dashboards(b,'restore',s)->>'error' is distinct from 'stale' then raise exception 'cross restore'; end if;
  if public.flow_dashboards(a,'restore',s)->>'version' is distinct from '5' then raise exception 'restore'; end if;
  if not exists (select from public.saved_dashboards where user_id=a and id=(r->>'id')::uuid
    and request_id is null and version=5) then raise exception 'non-request board lost'; end if;
  x:=x||jsonb_build_object('requestId',gen_random_uuid());
  r:=public.flow_dashboards(a,'save',x);
  if r->>'id' is null or public.flow_dashboards(a,'save',x) is distinct from r
    then raise exception 'duplicate creation on retry'; end if;
  if public.flow_dashboards(a,'save',jsonb_set(x,'{definition,name}','"Different"'))->>'error'
    is distinct from 'stale' then raise exception 'request reused with changed content'; end if;
  s:=public.flow_dashboards(b,'save',x);
  if s->>'id' is null or s->>'id'=r->>'id' then raise exception 'request scope'; end if;
  update public.account_gate set is_active=false where user_id=a;
  if public.flow_dashboards(a,'list','{}')->>'error' is distinct from 'approval' then raise exception 'inactive'; end if;
  raise notice 'B reads 0, cannot change, accept, delete or restore A. Undo, stale and inactive checks passed.';
end $$;
rollback;

begin;
select set_config('test.a', :'owner_id', true), set_config('test.b', :'other_id', true) \gset
update auth.users set email_verified=true where id in (:'owner_id',:'other_id');
update public.account_gate set approval_status='approved',is_active=true where user_id in (:'owner_id',:'other_id');
set local role project_admin;
do $$
declare
  a uuid:=current_setting('test.a')::uuid; b uuid:=current_setting('test.b')::uuid;
  room uuid; agent uuid; token_id uuid; h text:=repeat('b',64);
  x jsonb:='{"definition":{"name":"Layout","purpose":"Plan.","layout":"stack","blocks":[{"kind":"number","source":"open","settings":{"limit":5}}]}}';
  r jsonb; s jsonb; args jsonb;
begin
  insert into public.rooms(user_id,title) values(a,'Studio') returning id into room;
  insert into public.room_agents(user_id,room_id,handle,display_name,kind) values(a,room,'reed','Reed','mcp') returning id into agent;
  r:=public.flow_dashboards(a,'save',x);
  args:=jsonb_build_object('agent',agent,'board',r->>'id','hash',h,'prefix','tmcp_abc');
  if public.dashboard_message(h,'read','{}')->>'status' is distinct from '401' then raise exception 'default'; end if;
  if public.dashboard_access(b,'issue',args)->>'error' is distinct from 'missing' then raise exception 'cross grant'; end if;
  token_id:=(public.dashboard_access(a,'issue',args)#>>'{grants,0,id}')::uuid;
  if public.dashboard_message(h,'read','{}')->'definition' is distinct from x->'definition' then raise exception 'read'; end if;
  if public.dashboard_message(h,'save',x)->>'status' is distinct from '400' then raise exception 'save'; end if;
  args:=jsonb_set(x,'{definition,name}','"Suggestion"')||'{"messageId":"m","version":1}';
  s:=public.dashboard_message(h,'change',args);
  if s->>'id' is null or public.dashboard_message(h,'change',args) is distinct from s then raise exception 'retry'; end if;
  if public.dashboard_message(h,'read','{}')->'definition' is distinct from x->'definition' then raise exception 'silent change'; end if;
  if public.flow_dashboards(b,'list','{}')->'pending' is distinct from '[]'::jsonb then raise exception 'cross proposal'; end if;
  r:=public.flow_dashboards(a,'accept',args||jsonb_build_object('proposal',s->'id'));
  if public.flow_dashboards(a,'list','{}')#>>'{boards,0,undoable}' is distinct from 'true'
    then raise exception 'missing undo after reload'; end if;
  if r->>'version' is distinct from '2' then raise exception 'accept change'; end if;
  if public.flow_dashboards(a,'undo',r)->'definition' is distinct from x->'definition' then raise exception 'undo change'; end if;
  update public.rooms set archived_at=now() where id=room;
  if public.dashboard_message(h,'read','{}')->>'status' is distinct from '403' then raise exception 'room'; end if;
  update public.rooms set archived_at=null where id=room;
  for i in 1..20 loop s:=public.dashboard_message(h,'read','{}'); end loop;
  if s->>'status' is distinct from '429' then raise exception 'limit'; end if;
  perform public.dashboard_access(a,'revoke',jsonb_build_object('id',token_id));
  if public.dashboard_message(h,'read','{}')->>'status' is distinct from '401' then raise exception 'revoke'; end if;
  raise notice 'A2A disabled, scoped, idempotent, pending, approved, undone, room-gated, rate limited and revoked.';
end $$;
rollback;
